import { z } from "zod";
import type { ConfigSchema } from "./schemas.js";

export async function requestAniList(
  anilistToken: string | undefined,
  query: string,
  variables: Record<string, unknown> = {},
) {
  const response = await fetch("https://graphql.anilist.co", {
    method: "POST",
    signal: AbortSignal.timeout(15000),
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(anilistToken && { Authorization: `Bearer ${anilistToken}` }),
    },
    body: JSON.stringify({ query, variables }),
  });
  if (response.status === 401) throw new Error("AniList authorization expired. Reconnect your account.");
  if (response.status === 429) throw new Error("AniList rate limit reached. Retry later.");
  const body = await response.json();
  if (!response.ok || body.errors) {
    const message =
      body.errors?.map((error: { message: string }) => error.message).join("; ")
      || response.statusText;
    throw new Error(message);
  }
  return body.data;
}

export async function resolveUser(
  config: z.infer<typeof ConfigSchema>,
  user?: string | number,
) {
  if (user !== undefined) return user;
  if (config.viewerId) return config.viewerId;
  if (!config.anilistToken) throw new Error("Sign in to AniList or supply a username or user ID.");
  const { Viewer } = await requestAniList(config.anilistToken, "query { Viewer { id } }");
  if (!Number.isSafeInteger(Viewer?.id) || Viewer.id < 1) {
    throw new Error("Unable to identify the signed-in AniList user. Reconnect your account.");
  }
  return Viewer.id;
}

export const optionalUser = z.union([z.number().int().positive(), z.string().trim().min(1)])
  .optional().describe("Omit for the signed-in account. For another person, supply their AniList username or user ID.");
