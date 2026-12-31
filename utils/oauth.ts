import { randomBytes, createHash } from "node:crypto";
import { Redis } from "@upstash/redis";
import { EncryptJWT, jwtDecrypt } from "jose";
import type { Express } from "express";
import { mcpAuthRouter } from "@modelcontextprotocol/sdk/server/auth/router.js";
import { InvalidGrantError, InvalidTokenError, InvalidRequestError } from "@modelcontextprotocol/sdk/server/auth/errors.js";
import type { OAuthServerProvider } from "@modelcontextprotocol/sdk/server/auth/provider.js";

const random = () => randomBytes(32).toString("base64url");
const digest = (value: string) => createHash("sha256").update(value).digest("hex");

interface Login {
  redirectUri: string;
  state?: string;
  codeChallenge: string;
  browser: string;
}

interface Grant {
  credential: string;
  expires: number;
  login: Login;
}

export function installOAuth(app: Express) {
  const issuer = new URL(process.env.MCP_ORIGIN!);
  const resource = new URL("/mcp", issuer);
  const callback = new URL("/oauth/anilist/callback", issuer).href;
  const redis = Redis.fromEnv();
  const key = Buffer.from(process.env.MCP_ENCRYPTION_KEY!, "base64");
  const client = {
    client_id: "chatgpt",
    client_secret: process.env.MCP_CLIENT_SECRET!,
    redirect_uris: process.env.CHATGPT_REDIRECT_URI ? [process.env.CHATGPT_REDIRECT_URI] : [],
    token_endpoint_auth_method: "client_secret_post",
  };
  if (issuer.protocol !== "https:" || issuer.href !== issuer.origin + "/" ||
      key.length !== 32 || !client.client_secret ||
      !process.env.ANILIST_CLIENT_ID || !process.env.ANILIST_CLIENT_SECRET) {
    throw new Error("Missing OAuth configuration");
  }

  async function issue(grant: Grant) {
    const remaining = grant.expires - Math.floor(Date.now() / 1000);
    if (remaining <= 0) throw new InvalidGrantError("Reconnect AniList");
    const access = random();
    const refresh = random();
    const expires = Math.min(3600, remaining);
    await redis.multi()
      .set("access:" + digest(access), grant, { ex: expires })
      .set("refresh:" + digest(refresh), grant, { ex: remaining })
      .exec();
    return { access_token: access, refresh_token: refresh, expires_in: expires, token_type: "Bearer" };
  }

  const provider: OAuthServerProvider = {
    clientsStore: { getClient: id => id === client.client_id ? client : undefined },
    async authorize(_, params, res) {
      if (params.scopes?.length) throw new InvalidRequestError("Unsupported scope");
      if (params.resource && params.resource.href !== resource.href) throw new InvalidRequestError("Invalid resource");
      const state = random();
      const browser = random();
      await redis.set("login:" + state, {
        redirectUri: params.redirectUri, state: params.state,
        codeChallenge: params.codeChallenge, browser: digest(browser),
      }, { ex: 600 });
      res.cookie("__Host-anilist", browser, { secure: true, httpOnly: true, sameSite: "lax", path: "/", maxAge: 600000 });
      const url = new URL("https://anilist.co/api/v2/oauth/authorize");
      url.search = new URLSearchParams({
        client_id: process.env.ANILIST_CLIENT_ID!, redirect_uri: callback, response_type: "code", state,
      }).toString();
      res.redirect(url.href);
    },
    async challengeForAuthorizationCode(_, code) {
      const grant = await redis.get<Grant>("code:" + digest(code));
      if (!grant) throw new InvalidGrantError("Invalid code");
      return grant.login.codeChallenge;
    },
    async exchangeAuthorizationCode(_, code, __, redirect, target) {
      const grant = await redis.getdel<Grant>("code:" + digest(code));
      if (!grant || redirect !== grant.login.redirectUri || (target && target.href !== resource.href)) {
        throw new InvalidGrantError("Invalid authorization");
      }
      return issue(grant);
    },
    async exchangeRefreshToken(_, token, scopes, target) {
      if (scopes?.length || (target && target.href !== resource.href)) throw new InvalidGrantError("Invalid request");
      const grant = await redis.getdel<Grant>("refresh:" + digest(token));
      if (!grant) throw new InvalidGrantError("Reconnect AniList");
      return issue(grant);
    },
    async verifyAccessToken(token) {
      const grant = await redis.get<Grant>("access:" + digest(token));
      if (!grant) throw new InvalidTokenError("Invalid token");
      const { payload } = await jwtDecrypt(grant.credential, key, { audience: resource.href });
      return { token, clientId: client.client_id, scopes: [], resource, extra: { anilistToken: payload.token, viewerId: Number(payload.sub) } };
    },
    async revokeToken(_, request) {
      await redis.del("access:" + digest(request.token), "refresh:" + digest(request.token));
    },
  };

  app.get("/oauth/anilist/callback", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const { state, code } = req.query;
    const browser = req.headers.cookie?.match(/(?:^|; )__Host-anilist=([\w-]+)/)?.[1];
    if (typeof state !== "string" || typeof code !== "string" || !browser) {
      res.sendStatus(400);
      return;
    }
    const login = await redis.getdel<Login>("login:" + state);
    if (!login || login.browser !== digest(browser)) {
      res.sendStatus(400);
      return;
    }
    const response = await fetch("https://anilist.co/api/v2/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        grant_type: "authorization_code", client_id: process.env.ANILIST_CLIENT_ID,
        client_secret: process.env.ANILIST_CLIENT_SECRET, redirect_uri: callback, code,
      }),
    });
    const data = await response.json();
    if (!response.ok || typeof data.access_token !== "string" || !Number.isSafeInteger(data.expires_in) || data.expires_in <= 0) {
      res.sendStatus(502);
      return;
    }
    const viewer = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.access_token}` },
      body: JSON.stringify({ query: "query { Viewer { id } }" }),
    });
    const profile = await viewer.json();
    if (!viewer.ok || !Number.isSafeInteger(profile.data?.Viewer?.id)) {
      res.sendStatus(502);
      return;
    }
    const expires = Math.floor(Date.now() / 1000) + data.expires_in;
    const credential = await new EncryptJWT({ token: data.access_token, sub: String(profile.data.Viewer.id) })
      .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
      .setAudience(resource.href).setExpirationTime(expires).encrypt(key);
    const grantCode = random();
    await redis.set("code:" + digest(grantCode), { credential, expires, login }, { ex: 120 });
    const redirect = new URL(login.redirectUri);
    redirect.searchParams.set("code", grantCode);
    if (login.state) redirect.searchParams.set("state", login.state);
    res.redirect(redirect.href);
  });
  app.use(mcpAuthRouter({ provider, issuerUrl: issuer, resourceServerUrl: resource }));
  return provider;
}
