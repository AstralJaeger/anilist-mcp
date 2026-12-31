import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type AniList from "@yuna0x0/anilist-node";
import type { ConfigSchema } from "../utils/schemas.js";
import { registerFavourite } from "./favourites.js";
import { filterMedia, type FilteredMediaEntry } from "../utils/mediaFilter.js";

export function registerMediaTools(
  server: McpServer,
  anilist: AniList,
  config: z.infer<typeof ConfigSchema>,
) {
  // anilist.media.anime()
  server.tool(
    "get_anime",
    "Get detailed information about anime by AniList ID(s)",
    {
      ids: z
        .union([z.number().int().positive(), z.array(z.number().int().positive()).min(1).max(10)])
        .describe("An AniList media ID or up to 10 IDs for the anime"),
      fullData: z
        .boolean()
        .optional()
        .default(false)
        .describe(
          "Set to true to get full unfiltered data (may be very large). Default is false to return only essential fields.",
        ),
    },
    {
      title: "Get Anime Details",
      readOnlyHint: true,
      openWorldHint: true,
    },
    async ({ ids, fullData }) => {
      try {
        const idArray = Array.isArray(ids) ? ids : [ids];
        const results = await Promise.all(
          idArray.map((id) => anilist.media.anime(id)),
        );

        // Filter results unless fullData is explicitly requested
        const filteredResults = fullData ? results : filterMedia(results);

        // Return single object if single ID was provided, array if multiple
        const res = Array.isArray(ids)
          ? filteredResults
          : (filteredResults as FilteredMediaEntry[])[0];

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(res),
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

  registerFavourite(server, config.anilistToken, "anime");

  registerFavourite(server, config.anilistToken, "manga");

  // anilist.media.manga()
  server.tool(
    "get_manga",
    "Get detailed information about manga by AniList ID(s)",
    {
      ids: z
        .union([z.number().int().positive(), z.array(z.number().int().positive()).min(1).max(10)])
        .describe("An AniList media ID or up to 10 IDs for the manga"),
      fullData: z
        .boolean()
        .optional()
        .default(false)
        .describe(
          "Set to true to get full unfiltered data (may be very large). Default is false to return only essential fields.",
        ),
    },
    {
      title: "Get Manga Details",
      readOnlyHint: true,
      openWorldHint: true,
    },
    async ({ ids, fullData }) => {
      try {
        const idArray = Array.isArray(ids) ? ids : [ids];
        const results = await Promise.all(
          idArray.map((id) => anilist.media.manga(id)),
        );

        // Filter results unless fullData is explicitly requested
        const filteredResults = fullData ? results : filterMedia(results);

        // Return single object if single ID was provided, array if multiple
        const res = Array.isArray(ids)
          ? filteredResults
          : (filteredResults as FilteredMediaEntry[])[0];

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(res),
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
