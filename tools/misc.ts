import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type AniList from "@yuna0x0/anilist-node";
import type { ConfigSchema } from "../utils/schemas.js";
import { registerFavourite } from "./favourites.js";

export function registerMiscTools(
  server: McpServer,
  anilist: AniList,
  config: z.infer<typeof ConfigSchema>,
) {
  registerFavourite(server, config.anilistToken, "studio");

  // anilist.genres()
  server.tool(
    "get_genres",
    "Get all available genres on AniList",
    {},
    {
      title: "Get Genres",
      readOnlyHint: true,
      openWorldHint: true,
    },
    async () => {
      try {
        const genres = await anilist.genres();
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(genres, null, 2),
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

  // anilist.mediaTags()
  server.tool(
    "get_media_tags",
    "Get all available media tags on AniList",
    {},
    {
      title: "Get Media Tags",
      readOnlyHint: true,
      openWorldHint: true,
    },
    async () => {
      try {
        const tags = await anilist.mediaTags();
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(tags, null, 2),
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

  // anilist.studio()
  server.tool(
    "get_studio",
    "Get information about a studio by its AniList ID or name",
    {
      studio: z
        .union([z.string(), z.number()])
        .describe("The studio ID or name"),
    },
    {
      title: "Get Studio Information",
      readOnlyHint: true,
      openWorldHint: true,
    },
    async ({ studio }) => {
      try {
        const studioInfo = await anilist.studio(studio);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(studioInfo),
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
