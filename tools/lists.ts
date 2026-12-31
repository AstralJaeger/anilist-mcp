import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ConfigSchema } from "../utils/schemas.js";
import { requireAuth } from "../utils/auth.js";
import { EntryStatusSchema, MediaTypeSchema, UpdateEntryOptionsSchema } from "../utils/schemas.js";
import { optionalUser, requestAniList, resolveUser } from "../utils/anilist.js";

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
query MyList($userId: Int, $userName: String, $type: MediaType!, $status: MediaListStatus, $chunk: Int!) {
  MediaListCollection(userId: $userId, userName: $userName, type: $type, status: $status, chunk: $chunk) {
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

  const data = await requestAniList(anilistToken, query, variables);
  return data.SaveMediaListEntry;
}

export function registerListsTools(
  server: McpServer,
  config: z.infer<typeof ConfigSchema>,
) {
  const filters = {
    status: EntryStatusSchema.optional().describe("CURRENT for watching or reading, PLANNING for the backlog."),
    title: z.string().trim().min(1).optional().describe("Partial English, romaji or native title."),
    page: z.number().int().min(1).default(1),
    perPage: z.number().int().min(1).max(50).default(25),
  };
  const hints = { readOnlyHint: true, openWorldHint: true };

  async function getList(
    type: z.infer<typeof MediaTypeSchema>,
    { status, title, page, perPage }: z.infer<z.ZodObject<typeof filters>>,
    user?: string | number,
  ) {
    try {
      const account = await resolveUser(config, user);
      const entries = new Map<number, ListEntry>();
      const search = title?.toLowerCase();
      let chunk = 1;
      // Entries can appear in both a status list and several custom lists.
      while (true) {
        const { MediaListCollection } = await requestAniList(config.anilistToken, myListQuery, {
          ...(typeof account === "number" ? { userId: account } : { userName: account }),
          type, status, chunk,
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
      const result = {
        type, page, perPage, total: entries.size, hasNextPage: offset + perPage < entries.size,
        entries: results,
      };
      return { content: [{ type: "text" as const, text: JSON.stringify(result) }] };
    } catch (error) {
      return { content: [{ type: "text" as const, text: String(error) }], isError: true };
    }
  }

  server.tool(
    "get_my_list",
    "[Requires Login] Find entries on your own anime or manga list by status and title. Returns progress, media IDs and list entry IDs for updates.",
    { type: MediaTypeSchema, ...filters },
    { title: "Get My List", ...hints },
    ({ type, ...options }) => getList(type, options),
  );

  for (const type of ["ANIME", "MANGA"] as const) {
    server.tool(
      `get_user_${type.toLowerCase()}_list`,
      `Read a user's ${type.toLowerCase()} list. Omit user for your own list. Use get_my_list for personal tracking.`,
      { user: optionalUser, ...filters },
      { title: `Get User ${type} List`, ...hints },
      ({ user, ...options }) => getList(type, options, user),
    );
  }

  // anilist.lists.addEntry()
  server.tool(
    "add_list_entry",
    "[Requires Login] Add a title by media ID. For an existing entry, use update_list_entry with its entryId.",
    {
      id: z.number().int().positive().describe("Media ID from search_anime, search_manga or get_my_list. Use the ID of the title."),
      options: UpdateEntryOptionsSchema.describe("Supply only the fields to change, e.g. progress: 8 or status: COMPLETED."),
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

        if (!Object.keys(options).some(key => key !== "id" && key !== "mediaId")) {
          return { content: [{ type: "text", text: "Supply at least one field to save, such as status or progress." }], isError: true };
        }
        const result = await saveMediaListEntry(config.anilistToken!, {
          ...options,
          id: undefined,
          mediaId: id,
        });
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result),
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
      id: z.number().int().positive().describe("List entry ID from get_my_list (entryId)."),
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

        const data = await requestAniList(config.anilistToken, `
          mutation ($id: Int!) { DeleteMediaListEntry(id: $id) { deleted } }
        `, { id });
        const result = data.DeleteMediaListEntry?.deleted;
        if (!result) {
          return { content: [{ type: "text", text: "AniList did not remove the entry. Check its entryId in get_my_list." }], isError: true };
        }
        return {
          content: [
            {
              type: "text",
              text: `Successfully removed list entry with ID ${id}.`,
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
    "[Requires Login] Change only the supplied fields on your list entry. Use entryId from get_my_list or search results.",
    {
      id: z.number().int().positive().describe("List entry ID from get_my_list (entryId)."),
      options: UpdateEntryOptionsSchema.describe("Supply only the fields to change, e.g. progress: 8 or status: COMPLETED."),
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

        if (!Object.keys(options).some(key => key !== "id" && key !== "mediaId")) {
          return { content: [{ type: "text", text: "Supply at least one field to save, such as status or progress." }], isError: true };
        }
        const result = await saveMediaListEntry(config.anilistToken!, {
          ...options,
          mediaId: undefined,
          id,
        });
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result),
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
