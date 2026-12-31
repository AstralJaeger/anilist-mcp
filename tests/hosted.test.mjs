import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { after, test } from "node:test";
import { Redis } from "@upstash/redis";

const origin = "https://mcp.example.test";
const redirect = "https://chatgpt.com/connector/oauth/test";
Object.assign(process.env, {
  VERCEL: "1",
  MCP_ORIGIN: origin,
  ANILIST_CLIENT_ID: "test",
  ANILIST_CLIENT_SECRET: "test",
  MCP_CLIENT_SECRET: "test",
  MCP_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  CHATGPT_REDIRECT_URI: redirect,
  ANILIST_TOKEN: "shared-token",
});

const records = new Map();
const favouritesByAccount = new Set();
let viewerRequests = 0;
const redis = {
  get: key => records.get(key),
  set: (key, value) => records.set(key, value),
  getdel(key) {
    const value = records.get(key);
    records.delete(key);
    return value;
  },
  del: (...keys) => keys.forEach(key => records.delete(key)),
  multi() {
    return {
      set(key, value) {
        records.set(key, value);
        return this;
      },
      exec: async () => [],
    };
  },
};
Redis.fromEnv = () => redis;
// anilist-node uses CommonJS node-fetch, separately from the OAuth routes.
const require = createRequire(import.meta.url);
const fetchModule = createRequire(require.resolve("@yuna0x0/anilist-node")).resolve("node-fetch");
require(fetchModule);
require.cache[fetchModule].exports = (...args) => globalThis.fetch(...args);
const { default: app } = await import("../dist/index.js");
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const base = "http://127.0.0.1:" + server.address().port;
const request = fetch;
after(() => {
  globalThis.fetch = request;
  server.close();
});

globalThis.fetch = async (url, options) => {
  if (String(url) === "https://anilist.co/api/v2/oauth/token") {
    const { code } = JSON.parse(options.body);
    return Response.json({ access_token: code, expires_in: 3600 });
  }
  assert.equal(String(url), "https://graphql.anilist.co");
  const token = new Headers(options.headers).get("authorization");
  assert.match(token, /^Bearer user-[12]$/);
  const { query, variables } = JSON.parse(options.body);
  if (query.includes("Viewer")) viewerRequests++;
  if (query.includes("target: Media")) {
    return Response.json({ data: { target: { isFavourite: favouritesByAccount.has(token) } } });
  }
  if (query.includes("ToggleFavourite")) {
    if (favouritesByAccount.has(token)) favouritesByAccount.delete(token);
    else favouritesByAccount.add(token);
    return Response.json({ data: { ToggleFavourite: { __typename: "Favourites" } } });
  }
  if (query.includes("media(type:")) {
    assert.match(query, /mediaListEntry \{ entryId: id status progress \}/);
    assert.equal(query.match(/type: ANIME/g)?.length, 1);
    assert.ok(!query.includes("Sci-Fi"));
    assert.equal(variables.genre, "Sci-Fi");
    assert.equal(variables.search, "Example");
    assert.deepEqual(variables.sort, ["SEARCH_MATCH"]);
    return Response.json({ data: { Page: { media: [{ id: 42, mediaListEntry: { entryId: 101, progress: 5 } }] } } });
  }
  if (query.includes("statistics {")) {
    return Response.json({ data: { User: { id: variables.id, name: variables.name, statistics: { anime: { count: 3 } } } } });
  }
  if (query.includes("query MyList")) {
    const userId = Number(token.at(-1));
    assert.equal(variables.userId, userId);
    assert.equal(variables.type, userId === 1 ? "ANIME" : "MANGA");
    assert.equal(variables.status, userId === 1 ? "CURRENT" : undefined);
    const entry = {
      id: userId * 100 + variables.chunk, mediaId: 42, updatedAt: variables.chunk,
      progress: userId, status: "CURRENT",
      media: { title: { english: "Example", romaji: "Rei", native: null }, episodes: 12 },
    };
    return Response.json({ data: { MediaListCollection: {
      hasNextChunk: variables.chunk === 1,
      lists: [{ entries: [entry] }, { entries: [entry] }],
    } } });
  }
  if (query.includes("mutation SaveMediaListEntry")) {
    assert.equal(token, "Bearer user-1");
    return Response.json({ data: { SaveMediaListEntry: variables } });
  }
  const favourites = Object.fromEntries(
    ["anime", "manga", "characters", "staff", "studios"].map(type => [type, { nodes: [] }]),
  );
  if (/User\s*\(/.test(query)) {
    return Response.json({ data: { User: { id: variables.id, name: variables.name, favourites } } });
  }
  return Response.json({ data: { Viewer: { id: Number(token.at(-1)), name: token.slice(7), favourites } } });
};

function mcp(token, method = "tools/list", params = {}) {
  return request(base + "/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "Anilist-Token": "shared-token",
      ...(token && { Authorization: "Bearer " + token }),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
}

test("discovery advertises S256 and anonymous requests require OAuth", async () => {
  const metadata = await (await request(base + "/.well-known/oauth-authorization-server")).json();
  assert.ok(metadata.code_challenge_methods_supported.includes("S256"));
  const resource = await (await request(base + "/.well-known/oauth-protected-resource/mcp")).json();
  assert.equal(resource.resource, origin + "/mcp");
  assert.deepEqual(resource.authorization_servers, [metadata.issuer]);
  const response = await mcp();
  assert.equal(response.status, 401);
  assert.match(response.headers.get("www-authenticate"), /oauth-protected-resource\/mcp/);
  assert.equal((await mcp("invalid")).status, 401);
});

const form = (path, params) => request(base + path, {
  method: "POST",
  body: new URLSearchParams({ client_id: "chatgpt", client_secret: "test", ...params }),
});

async function login(account) {
  const verifier = randomBytes(32).toString("base64url");
  const params = new URLSearchParams({
    client_id: "chatgpt", response_type: "code", redirect_uri: redirect, state: "client-state",
    code_challenge_method: "S256", code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  });
  const start = await request(base + "/authorize?" + params, { redirect: "manual" });
  assert.equal(start.status, 302);
  const anilist = new URL(start.headers.get("location"));
  assert.equal(anilist.origin, "https://anilist.co");
  const callback = base + "/oauth/anilist/callback?" + new URLSearchParams({
    state: anilist.searchParams.get("state"), code: account,
  });
  const headers = { cookie: start.headers.get("set-cookie").split(";")[0] };
  const complete = await request(callback, { headers, redirect: "manual" });
  assert.equal(complete.status, 302);
  assert.equal((await request(callback, { headers, redirect: "manual" })).status, 400);
  const result = new URL(complete.headers.get("location"));
  assert.equal(result.searchParams.get("state"), "client-state");
  const exchange = { grant_type: "authorization_code", code: result.searchParams.get("code"), redirect_uri: redirect };
  assert.equal((await form("/token", { ...exchange, code_verifier: randomBytes(32).toString("base64url") })).status, 400);
  const response = await form("/token", { ...exchange, code_verifier: verifier });
  assert.equal(response.status, 200);
  assert.equal((await form("/token", { ...exchange, code_verifier: verifier })).status, 400);
  return response.json();
}

test("two accounts stay isolated through PKCE, refresh and revocation", async () => {
  const first = await login("user-1");
  const second = await login("user-2");
  assert.equal(JSON.stringify([...records]).includes("user-1"), false);
  for (const [session, name] of [[first, "user-1"], [second, "user-2"]]) {
    const response = await mcp(session.access_token, "tools/call", { name: "get_authorized_user", arguments: {} });
    assert.equal(response.status, 200);
    const body = await response.text();
    const result = JSON.parse(body.replace(/^event: message\s+data: /, "")).result;
    assert.equal(JSON.parse(result.content[0].text).name, name);
  }
  const refresh = { grant_type: "refresh_token", refresh_token: first.refresh_token };
  const rotated = await (await form("/token", refresh)).json();
  assert.equal((await form("/token", refresh)).status, 400);
  assert.equal((await mcp(rotated.access_token)).status, 200);
  await form("/revoke", { token: rotated.access_token });
  assert.equal((await mcp(rotated.access_token)).status, 401);
  assert.equal((await mcp(second.access_token)).status, 200);
});

test("the exposed tools match the manifest and my list uses only the signed-in account", async () => {
  const first = await login("user-1");
  const second = await login("user-2");
  const manifest = JSON.parse(await readFile(new URL("../manifest.json", import.meta.url), "utf8"));
  const tools = await (await mcp(first.access_token)).text();
  const names = JSON.parse(tools.replace(/^event: message\s+data: /, "")).result.tools.map(tool => tool.name);
  assert.equal(names.length, 28);
  assert.deepEqual(names.sort(), manifest.tools.map(tool => tool.name).sort());
  assert.ok(!names.includes("get_todays_birthday_characters"));
  assert.ok(!names.includes("delete_thread"));

  async function getList(session, args) {
    const response = await mcp(session.access_token, "tools/call", { name: "get_my_list", arguments: args });
    const body = await response.text();
    const result = JSON.parse(body.replace(/^event: message\s+data: /, "")).result;
    assert.ok(!result.isError, result.content[0].text);
    return JSON.parse(result.content[0].text);
  }
  const args = { type: "ANIME", status: "CURRENT", title: " REI ", perPage: 1 };
  const page = await getList(first, args);
  assert.equal(page.total, 2);
  assert.equal(page.hasNextPage, true);
  assert.equal(page.entries[0].entryId, 102);
  assert.equal(page.entries[0].mediaId, 42);
  assert.equal(page.entries[0].progress, 1);
  const next = await getList(first, { ...args, page: 2 });
  assert.equal(next.entries[0].entryId, 101);
  assert.equal(next.hasNextPage, false);
  const manga = await getList(second, { type: "MANGA" });
  assert.equal(manga.entries[0].entryId, 202);
  assert.equal(manga.perPage, 25);
  assert.equal((await getList(second, { type: "MANGA", title: "missing" })).total, 0);
});

test("profile, stats and lists default to the verified viewer and allow explicit targets", async () => {
  const first = await login("user-1");
  const second = await login("user-2");
  const before = viewerRequests;
  for (const [session, name, args, expected] of [
    [first, "get_user_anime_list", { status: "CURRENT" }, { total: 2 }],
    [second, "get_user_manga_list", {}, { total: 2 }],
    [first, "get_user_profile", {}, { id: 1 }],
    [second, "get_user_stats", {}, { id: 2 }],
    [second, "get_user_profile", { user: 42 }, { id: 42 }],
    [first, "get_user_stats", { user: "someone" }, { name: "someone" }],
    [first, "search_anime", { term: "Example", filter: { type: "ANIME", genre: "Sci-Fi" } }, { media: [{ id: 42, mediaListEntry: { entryId: 101, progress: 5 } }] }],
  ]) {
    const response = await mcp(session.access_token, "tools/call", { name, arguments: args });
    const body = await response.text();
    const result = JSON.parse(body.replace(/^event: message\s+data: /, "")).result;
    assert.ok(!result.isError, result.content[0].text);
    const data = JSON.parse(result.content[0].text);
    for (const [key, value] of Object.entries(expected)) assert.deepEqual(data[key], value);
  }
  assert.equal(viewerRequests, before);
});

test("repeating a desired favourite state does not toggle the account back", async () => {
  const session = await login("user-1");
  for (const [favourite, changed] of [[true, true], [true, false], [false, true], [false, false]]) {
    const response = await mcp(session.access_token, "tools/call", {
      name: "favourite_anime", arguments: { id: 42, favourite },
    });
    const body = await response.text();
    const result = JSON.parse(body.replace(/^event: message\s+data: /, "")).result;
    assert.deepEqual(JSON.parse(result.content[0].text), { kind: "anime", id: 42, favourite, changed });
  }
});

test("partial list mutations preserve nested variables and top-level IDs", async () => {
  const session = await login("user-1");
  const date = { year: 2026, month: 1, day: 2 };
  const nested = { startedAt: date, customLists: ["Favorites"], advancedScores: [8, 9] };
  for (const [name, options, expected] of [
    ["add_list_entry", { status: "PLANNING" }, { mediaId: 42, status: "PLANNING" }],
    ["add_list_entry", { ...nested, mediaId: 99 }, { ...nested, mediaId: 42 }],
    ["update_list_entry", { ...nested, id: 99 }, { ...nested, id: 42 }],
  ]) {
    const params = { name, arguments: { id: 42, options } };
    assert.equal((await mcp(null, "tools/call", params)).status, 401);
    const response = await mcp(session.access_token, "tools/call", params);
    assert.equal(response.status, 200);
    const body = await response.text();
    const result = JSON.parse(body.replace(/^event: message\s+data: /, "")).result;
    assert.ok(!result.isError, result.content[0].text);
    assert.deepEqual(JSON.parse(result.content[0].text), expected);
  }
});
