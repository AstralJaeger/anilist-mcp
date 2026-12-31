import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type AniList from "@yuna0x0/anilist-node";
import type { ConfigSchema } from "../utils/schemas.js";
import { optionalUser, requestAniList, resolveUser } from "../utils/anilist.js";
import { requireAuth } from "../utils/auth.js";

export function registerUserTools(
  server: McpServer,
  anilist: AniList,
  config: z.infer<typeof ConfigSchema>,
) {
  // anilist.user.getAuthorized()
  server.tool(
    "get_authorized_user",
    "[Requires Login] Identify the signed-in AniList account by ID, username and profile URL",
    {},
    {
      title: "Get Authorized User",
      readOnlyHint: true,
      openWorldHint: true,
    },
    async () => {
      try {
        const auth = requireAuth(config.anilistToken);
        if (!auth.isAuthorized) {
          return auth.errorResponse;
        }

        const { Viewer: profile } = await requestAniList(config.anilistToken, "query { Viewer { id name siteUrl } }");
        if (!profile) throw new Error("Reconnect your AniList account.");
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(profile),
            },
          ],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error: ${error.message}` }],
          isError: true,
        };
      }
    },
  );

  // anilist.user.profile()
  server.tool(
    "get_user_profile",
    "Get the signed-in AniList profile by default, or specify another user.",
    {
      user: optionalUser,
      fullData: z.boolean().default(false).describe("Include the full profile and favourites."),
    },
    {
      title: "Get User Profile",
      readOnlyHint: true,
      openWorldHint: true,
    },
    async ({ user, fullData }) => {
      try {
        const account = await resolveUser(config, user);
        const profile = fullData
          ? await anilist.user.profile(account)
          : (await requestAniList(config.anilistToken, `
            query ($id: Int, $name: String) {
              User(id: $id, name: $name) { id name siteUrl about avatar { medium } }
            }`, typeof account === "number" ? { id: account } : { name: account })).User;
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(profile),
            },
          ],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error: ${error.message}` }],
          isError: true,
        };
      }
    },
  );

  // anilist.user.stats()
  server.tool(
    "get_user_stats",
    "Get anime and manga totals, scores and progress for the signed-in account, or specify another user.",
    {
      user: optionalUser,
      fullData: z.boolean().default(false).describe("Include detailed breakdowns by genre, staff and format."),
    },
    {
      title: "Get User Stats",
      readOnlyHint: true,
      openWorldHint: true,
    },
    async ({ user, fullData }) => {
      try {
        const account = await resolveUser(config, user);
        const stats = fullData
          ? await anilist.user.stats(account)
          : (await requestAniList(config.anilistToken, `
            query ($id: Int, $name: String) {
              User(id: $id, name: $name) {
                id name
                statistics {
                  anime { count meanScore minutesWatched episodesWatched }
                  manga { count meanScore chaptersRead volumesRead }
                }
              }
            }`, typeof account === "number" ? { id: account } : { name: account })).User;
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(stats),
            },
          ],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error: ${error.message}` }],
          isError: true,
        };
      }
    },
  );
}
