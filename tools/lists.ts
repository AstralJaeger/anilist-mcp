import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type AniList from "@yuna0x0/anilist-node";
import type { ConfigSchema } from "../utils/schemas.js";
import { requireAuth } from "../utils/auth.js";
import { EntryStatusSchema, MediaTypeSchema, UpdateEntryOptionsSchema } from "../utils/schemas.js";

async function requestListData(
  anilistToken: string,
  query: string,
  variables: Record<string, unknown> = {},
) {
  const response = await fetch("https://graphql.anilist.co", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${anilistToken}`,
    },
    body: JSON.stringify({ query, variables }),
  });
  const body = await response.json();
  if (!response.ok || body.errors) {
    const message =
      body.errors?.map((error: { message: string }) => error.message).join("; ")
      || response.statusText;
    throw new Error(message);
  }
  return body.data;
}

interface ListEntry {
  id: number;
  mediaId: number;
  status: string;
  progress: number;
  progressVolumes: number;
  score: number;
  updatedAt: number;
  media: {
    title: { english: string | null; romaji: string | null; native: string | null };
    episodes: number | null;
    chapters: number | null;
    volumes: number | null;
  };
}

const myListQuery = `
query MyList($userId: Int!, $type: MediaType!, $status: MediaListStatus, $chunk: Int!) {
  MediaListCollection(userId: $userId, type: $type, status: $status, chunk: $chunk) {
    hasNextChunk
    lists {
      entries {
        id mediaId status progress progressVolumes score updatedAt
        media { title { english romaji native } episodes chapters volumes }
      }
    }
  }
}`;

async function saveMediaListEntry(
  anilistToken: string,
  variables: Record<string, unknown>,
) {
  const query = `
mutation SaveMediaListEntry(
  $id: Int
  $mediaId: Int
  $status: MediaListStatus
  $score: Float
  $scoreRaw: Int
  $progress: Int
  $progressVolumes: Int
  $repeat: Int
  $priority: Int
  $private: Boolean
  $notes: String
  $hiddenFromStatusLists: Boolean
  $customLists: [String]
  $advancedScores: [Float]
  $startedAt: FuzzyDateInput
  $completedAt: FuzzyDateInput
) {
  SaveMediaListEntry(
    id: $id
    mediaId: $mediaId
    status: $status
    score: $score
    scoreRaw: $scoreRaw
    progress: $progress
    progressVolumes: $progressVolumes
    repeat: $repeat
    priority: $priority
    private: $private
    notes: $notes
    hiddenFromStatusLists: $hiddenFromStatusLists
    customLists: $customLists
    advancedScores: $advancedScores
    startedAt: $startedAt
    completedAt: $completedAt
  ) {
    id
    mediaId
    status
    score
    progress
    progressVolumes
    repeat
    priority
    private
    hiddenFromStatusLists
    customLists
    startedAt { year month day }
    completedAt { year month day }
    notes
    advancedScores
  }
}`;

  const data = await requestListData(anilistToken, query, variables);
  return data.SaveMediaListEntry;
}

export function registerListsTools(
  server: McpServer,
  anilist: AniList,
  config: z.infer<typeof ConfigSchema>,
) {
  server.tool(
    "get_my_list",
    "[Requires Login] Find entries on your own anime or manga list by status and title. Returns progress, media IDs and list entry IDs for updates.",
    {
      type: MediaTypeSchema.describe("ANIME or MANGA"),
      status: EntryStatusSchema.optional().describe("Use CURRENT for watching or reading, PLANNING for the backlog"),
      title: z.string().trim().min(1).optional().describe("Partial English, romaji or native title"),
      page: z.number().int().min(1).default(1),
      perPage: z.number().int().min(1).max(50).default(25),
    },
    { title: "Get My List", readOnlyHint: true, openWorldHint: true },
    async ({ type, status, title, page, perPage }) => {
      const auth = requireAuth(config.anilistToken);
      if (!auth.isAuthorized) return auth.errorResponse;

      try {
        const token = config.anilistToken!;
        const { Viewer } = await requestListData(token, "query { Viewer { id } }");
        if (!Number.isSafeInteger(Viewer?.id)) throw new Error("Unable to identify the signed-in AniList user");

        const entries = new Map<number, ListEntry>();
        const search = title?.toLowerCase();
        let chunk = 1;
        // A single entry can appear in both a status list and several custom lists.
        while (true) {
          const { MediaListCollection } = await requestListData(token, myListQuery, {
            userId: Viewer.id, type, status, chunk,
          });
          for (const list of MediaListCollection.lists) {
            for (const entry of list.entries as ListEntry[]) {
              if (search && !Object.values(entry.media.title).some(value => value?.toLowerCase().includes(search))) {
                continue;
              }
              entries.set(entry.id, entry);
            }
          }
          if (!MediaListCollection.hasNextChunk) break;
          chunk++;
        }
        const offset = (page - 1) * perPage;
        const results = [...entries.values()]
          .sort((a, b) => b.updatedAt - a.updatedAt || b.id - a.id)
          .slice(offset, offset + perPage)
          .map(({ id, media, ...entry }) => ({ entryId: id, ...entry, ...media }));
        const result = { type, page, perPage, total: entries.size, hasNextPage: offset + perPage < entries.size, entries: results };
        return { content: [{ type: "text", text: JSON.stringify(result) }] };
      } catch (error) {
        return { content: [{ type: "text", text: String(error) }], isError: true };
      }
    },
  );

  // anilist.lists.addEntry()
  server.tool(
    "add_list_entry",
    "[Requires Login] Add an entry to the authorized user's list",
    {
      id: z.number().describe("The AniList ID of the media entry to add"),
      options: UpdateEntryOptionsSchema,
    },
    {
      title: "Add List Entry",
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: true,
    },
    async ({ id, options }) => {
      try {
        const auth = requireAuth(config.anilistToken);
        if (!auth.isAuthorized) {
          return auth.errorResponse;
        }

        const result = await saveMediaListEntry(config.anilistToken!, {
          ...options,
          mediaId: id,
        });
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2),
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

  // anilist.lists.anime()
  server.tool(
    "get_user_anime_list",
    "Get a user's anime list",
    {
      user: z.union([z.number(), z.string()]).describe("Username or user ID"),
    },
    {
      title: "Get User Anime List",
      readOnlyHint: true,
      openWorldHint: true,
    },
    async ({ user }) => {
      try {
        const list = await anilist.lists.anime(user);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(list, null, 2),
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

  // anilist.lists.manga()
  server.tool(
    "get_user_manga_list",
    "Get a user's manga list",
    {
      user: z.union([z.number(), z.string()]).describe("Username or user ID"),
    },
    {
      title: "Get User Manga List",
      readOnlyHint: true,
      openWorldHint: true,
    },
    async ({ user }) => {
      try {
        const list = await anilist.lists.manga(user);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(list, null, 2),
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

  // anilist.lists.removeEntry()
  server.tool(
    "remove_list_entry",
    "[Requires Login] Remove an entry from the authorized user's list",
    {
      id: z.number().describe("The AniList list ID of the entry to remove"),
    },
    {
      title: "Remove List Entry",
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: true,
    },
    async ({ id }) => {
      try {
        const auth = requireAuth(config.anilistToken);
        if (!auth.isAuthorized) {
          return auth.errorResponse;
        }

        const result = await anilist.lists.removeEntry(id);
        return {
          content: [
            {
              type: "text",
              text: result
                ? `Successfully removed list entry with ID ${id}.`
                : `Failed to remove list entry with ID ${id}.`,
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

  // anilist.lists.updateEntry()
  server.tool(
    "update_list_entry",
    "[Requires Login] Update an entry on the authorized user's list",
    {
      id: z.number().describe("The AniList list ID of the entry to edit"),
      options: UpdateEntryOptionsSchema,
    },
    {
      title: "Update List Entry",
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: true,
    },
    async ({ id, options }) => {
      try {
        const auth = requireAuth(config.anilistToken);
        if (!auth.isAuthorized) {
          return auth.errorResponse;
        }

        const result = await saveMediaListEntry(config.anilistToken!, {
          ...options,
          id,
        });
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2),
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
