import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type AniList from "@yuna0x0/anilist-node";
import { MediaFilterTypesSchema, type ConfigSchema } from "../utils/schemas.js";
import { requestAniList } from "../utils/anilist.js";

const pagination = {
  page: z.number().int().positive().default(1).describe("Page number, starting at 1."),
  amount: z.number().int().min(1).max(25).default(5).describe("Results per page, up to 25."),
};

const filterTypes: Record<string, string> = {
  startDate: "FuzzyDateInt", endDate: "FuzzyDateInt", season: "MediaSeason",
  format: "MediaFormat", status: "MediaStatus", isAdult: "Boolean", onList: "Boolean",
  genre: "String", tag: "String", tagCategory: "String", licensedBy: "String",
  countryOfOrigin: "CountryCode", source: "MediaSource", sort: "[MediaSort]",
  startDate_like: "String", endDate_like: "String",
};

function filterType(key: string) {
  const base = key.replace(/_(?:not_in|in|not|greater|lesser)$/, "");
  const type = filterTypes[key] ?? filterTypes[base] ?? "Int";
  return key.endsWith("_in") ? `[${type}]` : type;
}

function registerMediaSearch(server: McpServer, token: string | undefined, kind: "anime" | "manga") {
  const type = kind === "anime" ? "ANIME" : "MANGA";
  server.tool(
    `search_${kind}`,
    `Find ${kind} by title or browse by filters. Returns media IDs, format, release year and the signed-in user's list status. Use the media ID for details or adding to a list.`,
    {
      term: z.string().trim().min(1).optional().describe("Title or keyword. Omit for filter-only discovery."),
      filter: MediaFilterTypesSchema.optional().describe("Use genre, seasonYear, format, status or onList. The tool selects the media type and default sort."),
      ...pagination,
    },
    { title: `Search ${kind}`, readOnlyHint: true, openWorldHint: true },
    async ({ term, filter, page, amount }) => {
      try {
        const { type: requestedType, search, ...filters } = filter ?? {};
        if (requestedType && requestedType !== type) {
          throw new Error(`Use search_${requestedType.toLowerCase()} for ${requestedType}.`);
        }
        if (filters.onList !== undefined && !token) throw new Error("Sign in to AniList to filter by your list.");
        const keyword = term ?? search;
        const sort = filters.sort?.length ? filters.sort : [keyword ? "SEARCH_MATCH" : "POPULARITY_DESC"];
        const keys = Object.keys(filters).filter(key => key !== "sort" && Object.hasOwn(MediaFilterTypesSchema.shape, key));
        const declarations = ["$page: Int!", "$amount: Int!", "$search: String", "$sort: [MediaSort]"];
        const argumentsList = [`type: ${type}`, "search: $search", "sort: $sort"];
        for (const key of keys) {
          declarations.push(`$${key}: ${filterType(key)}`);
          argumentsList.push(`${key}: $${key}`);
        }
        const query = `query (${declarations.join(", ")}) {
          Page(page: $page, perPage: $amount) {
            pageInfo { currentPage hasNextPage }
            media(${argumentsList.join(", ")}) {
              id title { romaji english native } format status startDate { year }
              ${token ? "isFavourite mediaListEntry { entryId: id status progress }" : ""}
            }
          }
        }`;
        const { Page } = await requestAniList(token, query, { ...filters, page, amount, search: keyword, sort });
        return { content: [{ type: "text", text: JSON.stringify(Page) }] };
      } catch (error) {
        return { content: [{ type: "text", text: String(error) }], isError: true };
      }
    },
  );
}

export function registerSearchTools(server: McpServer, anilist: AniList, config: z.infer<typeof ConfigSchema>) {
  registerMediaSearch(server, config.anilistToken, "anime");
  registerMediaSearch(server, config.anilistToken, "manga");

  // anilist.searchEntry.character()
  server.tool(
    "search_character",
    "Search for characters based on a query term",
    {
      term: z.string().trim().min(1).describe("Search term for finding characters"),
      ...pagination,
    },
    {
      title: "AniList Character Search",
      readOnlyHint: true,
      openWorldHint: true,
    },
    async ({ term, page, amount }) => {
      try {
        const results = await anilist.searchEntry.character(term, page, amount);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(results),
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

  // anilist.searchEntry.staff()
  server.tool(
    "search_staff",
    "Search for staff members based on a query term",
    {
      term: z.string().trim().min(1).describe("Search term for finding staff members"),
      ...pagination,
    },
    {
      title: "AniList Staff Search",
      readOnlyHint: true,
      openWorldHint: true,
    },
    async ({ term, page, amount }) => {
      try {
        const results = await anilist.searchEntry.staff(term, page, amount);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(results),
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

  // anilist.searchEntry.studio()
  server.tool(
    "search_studio",
    "Search for studios based on a query term",
    {
      term: z.string().trim().min(1).describe("Search term for finding studios"),
      ...pagination,
    },
    {
      title: "AniList Studio Search",
      readOnlyHint: true,
      openWorldHint: true,
    },
    async ({ term, page, amount }) => {
      try {
        const results = await anilist.searchEntry.studio(term, page, amount);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(results),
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

  // anilist.searchEntry.user()
  server.tool(
    "search_user",
    "Search for users on AniList",
    {
      term: z.string().trim().min(1).describe("Search term for finding users"),
      ...pagination,
    },
    {
      title: "AniList User Search",
      readOnlyHint: true,
      openWorldHint: true,
    },
    async ({ term, page, amount }) => {
      try {
        const results = await anilist.searchEntry.user(term, page, amount);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(results),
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
