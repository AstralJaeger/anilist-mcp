import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type AniList from "@yuna0x0/anilist-node";
import type { ConfigSchema } from "../utils/schemas.js";
import { registerFavourite } from "./favourites.js";

export function registerPeopleTools(
  server: McpServer,
  anilist: AniList,
  config: z.infer<typeof ConfigSchema>,
) {
  // anilist.people.character()
  server.tool(
    "get_character",
    "Get information about a character by their AniList ID or name",
    {
      id: z
        .union([z.number(), z.string()])
        .describe("The AniList ID of the character"),
    },
    {
      title: "Get Character Info",
      readOnlyHint: true,
      openWorldHint: true,
    },
    async ({ id }) => {
      try {
        const character = await anilist.people.character(id);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(character),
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

  registerFavourite(server, config.anilistToken, "character");

  registerFavourite(server, config.anilistToken, "staff");


  // anilist.people.staff()
  server.tool(
    "get_staff",
    "Get information about staff member by their AniList ID or name",
    {
      id: z
        .union([z.number(), z.string()])
        .describe("The AniList ID or name of the staff member"),
    },
    {
      title: "Get Staff Member Info",
      readOnlyHint: true,
      openWorldHint: true,
    },
    async ({ id }) => {
      try {
        const staff = await anilist.people.staff(id);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(staff),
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
