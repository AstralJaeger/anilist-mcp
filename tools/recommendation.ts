import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type AniList from "@yuna0x0/anilist-node";

export function registerRecommendationTools(
  server: McpServer,
  anilist: AniList,
) {
  // anilist.recommendation.getList()
  server.tool(
    "get_recommendations_for_media",
    "Get AniList recommendations for a specific media",
    {
      mediaID: z.number().int().positive().describe("Media ID from search_anime, search_manga or get_my_list"),
      page: z
        .number().int().positive()
        .optional()
        .default(1)
        .describe("Target a specific page number for recommendations"),
      perPage: z
        .number().int().positive()
        .max(25).default(10)
        .describe("Limit the page amount (max 25 per AniList limits)"),
    },
    {
      title: "Get AniList Recommendations for Media",
      readOnlyHint: true,
      openWorldHint: true,
    },
    async ({ mediaID, page, perPage }) => {
      try {
        const recommendationList = await anilist.recommendation.getList(
          mediaID,
          page,
          perPage,
        );
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(recommendationList),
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
