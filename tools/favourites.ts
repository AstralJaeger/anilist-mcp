import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { requireAuth } from "../utils/auth.js";
import { requestAniList } from "../utils/anilist.js";

const targets = {
  anime: "Media(id: $id, type: ANIME)",
  manga: "Media(id: $id, type: MANGA)",
  character: "Character(id: $id)",
  staff: "Staff(id: $id)",
  studio: "Studio(id: $id)",
};

export function registerFavourite(
  server: McpServer,
  token: string | undefined,
  kind: keyof typeof targets,
) {
  const lookup = `query ($id: Int!) { target: ${targets[kind]} { isFavourite } }`;
  const toggle = `mutation ($id: Int!) { ToggleFavourite(${kind}Id: $id) { __typename } }`;
  server.tool(
    `favourite_${kind}`,
    `[Requires Login] Set the signed-in user's favourite status for a ${kind}. Pass favourite: true to add or false to remove. Omit only for an explicit toggle.`,
    {
      id: z.number().int().positive().describe(`AniList ${kind} ID from search_${kind}`),
      favourite: z.boolean().optional().describe("Desired final state. Omit to toggle."),
    },
    { title: `Change ${kind} favourite`, readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    async ({ id, favourite }) => {
      const auth = requireAuth(token);
      if (!auth.isAuthorized) return auth.errorResponse;
      try {
        const read = async () => {
          const { target } = await requestAniList(token, lookup, { id });
          if (typeof target?.isFavourite !== "boolean") throw new Error("Unable to verify favourite status.");
          return target.isFavourite;
        };
        const before = await read();
        const desired = favourite ?? !before;
        const changed = before !== desired;
        if (changed) {
          await requestAniList(token, toggle, { id });
          if (await read() !== desired) throw new Error("Favourite state differs from the requested state. Check it before retrying.");
        }
        return { content: [{ type: "text", text: JSON.stringify({ kind, id, favourite: desired, changed }) }] };
      } catch (error) {
        return { content: [{ type: "text", text: String(error) }], isError: true };
      }
    },
  );
}
