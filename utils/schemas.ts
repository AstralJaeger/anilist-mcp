import { z } from "zod";

export const ConfigSchema = z.object({
  viewerId: z.number().int().positive().optional(),
  anilistToken: z
    .string()
    .optional()
    .describe("AniList API token for authenticated requests"),
});

export const MediaTypeSchema = z.enum(["ANIME", "MANGA"]);

export const MediaFormatSchema = z.enum([
  "TV",
  "TV_SHORT",
  "MOVIE",
  "SPECIAL",
  "OVA",
  "ONA",
  "MUSIC",
  "MANGA",
  "NOVEL",
  "ONE_SHOT",
]);

export const MediaStatusSchema = z.enum([
  "FINISHED",
  "RELEASING",
  "NOT_YET_RELEASED",
  "CANCELLED",
  "HIATUS",
]);

export const MediaSeasonSchema = z.enum(["WINTER", "SPRING", "SUMMER", "FALL"]);

export const MediaSourceSchema = z.enum([
  "ORIGINAL",
  "MANGA",
  "LIGHT_NOVEL",
  "VISUAL_NOVEL",
  "VIDEO_GAME",
  "OTHER",
  "NOVEL",
  "DOUJINSHI",
  "ANIME",
]);

export const MediaSortSchema = z.enum([
  "ID",
  "ID_DESC",
  "TITLE_ROMAJI",
  "TITLE_ROMAJI_DESC",
  "TITLE_ENGLISH",
  "TITLE_ENGLISH_DESC",
  "TITLE_NATIVE",
  "TITLE_NATIVE_DESC",
  "TYPE",
  "TYPE_DESC",
  "FORMAT",
  "FORMAT_DESC",
  "START_DATE",
  "START_DATE_DESC",
  "END_DATE",
  "END_DATE_DESC",
  "SCORE",
  "SCORE_DESC",
  "POPULARITY",
  "POPULARITY_DESC",
  "TRENDING",
  "TRENDING_DESC",
  "EPISODES",
  "EPISODES_DESC",
  "DURATION",
  "DURATION_DESC",
  "STATUS",
  "STATUS_DESC",
  "CHAPTERS",
  "CHAPTERS_DESC",
  "VOLUMES",
  "VOLUMES_DESC",
  "UPDATED_AT",
  "UPDATED_AT_DESC",
  "SEARCH_MATCH",
  "FAVOURITES",
  "FAVOURITES_DESC",
]);

export const EntryStatusSchema = z.enum([
  "CURRENT",
  "PLANNING",
  "COMPLETED",
  "DROPPED",
  "PAUSED",
  "REPEATING",
]);

const FuzzyDateSchema = z.number().int().describe("Date as YYYYMMDD, e.g. 20240101.");

export const UpdateEntryOptionsSchema = z
  .object({
    id: z.number().optional().describe("Legacy field. The top-level ID takes priority."),
    mediaId: z.number().optional().describe("Legacy field. The top-level ID takes priority."),
    status: EntryStatusSchema.optional().describe(
      "The status of the media on the list",
    ),
    score: z.number().optional().describe("Score in your AniList scoring format. Use scoreRaw for a 0–100 score."),
    scoreRaw: z
      .number().int().min(0).max(100)
      .optional()
      .describe("The raw score in 100 point format"),
    progress: z
      .number().int().nonnegative()
      .optional()
      .describe("Absolute number of episodes watched or chapters read. Use 8 after finishing episode 8."),
    progressVolumes: z
      .number().int().nonnegative()
      .optional()
      .describe("The amount of volumes read (manga only)"),
    repeat: z
      .number().int().nonnegative()
      .optional()
      .describe("Amount of times the media has been repeated"),
    priority: z.number().optional().describe("Priority level of the media"),
    private: z
      .boolean()
      .optional()
      .describe("Whether the entry should be private"),
    notes: z.string().optional().describe("Text notes about the media"),
    hiddenFromStatusLists: z
      .boolean()
      .optional()
      .describe("Whether the entry should be hidden from non-custom lists"),
    customLists: z
      .array(z.string())
      .optional()
      .describe("Array of custom list names for the media"),
    advancedScores: z
      .array(z.number())
      .optional()
      .describe("Advanced scores in the order configured on AniList"),
    startedAt: z
      .object({
        year: z.number(),
        month: z.number(),
        day: z.number(),
      })
      .optional()
      .describe("When the user started the media"),
    completedAt: z
      .object({
        year: z.number(),
        month: z.number(),
        day: z.number(),
      })
      .optional()
      .describe("When the user completed the media"),
  })
  .describe("Values to save with the entry");

export const MediaFilterTypesSchema = z.object({
  id: z.number().optional().describe("The AniList ID"),
  idMal: z.number().optional().describe("The MyAnimeList ID"),
  startDate: FuzzyDateSchema.optional().describe("The start date of the media"),
  endDate: FuzzyDateSchema.optional().describe("The end date of the media"),
  season: MediaSeasonSchema.optional().describe("The season the media aired"),
  seasonYear: z.number().optional().describe("The year of the season"),
  type: MediaTypeSchema.optional().describe("Optional legacy field. The search tool already selects the type."),
  format: MediaFormatSchema.optional().describe("The format of the media"),
  status: MediaStatusSchema.optional().describe(
    "The current status of the media",
  ),
  episodes: z
    .number()
    .optional()
    .describe("The number of episodes in the media"),
  duration: z
    .number()
    .optional()
    .describe("The duration of episodes in minutes"),
  chapters: z
    .number()
    .optional()
    .describe("The number of chapters in the media"),
  volumes: z.number().optional().describe("The number of volumes in the media"),
  isAdult: z
    .boolean()
    .optional()
    .describe("If the media is intended for adult audiences"),
  genre: z.string().optional().describe("Filter by a specific genre"),
  tag: z.string().optional().describe("Filter by a specific tag"),
  minimumTagRank: z
    .number()
    .optional()
    .describe("The minimum tag rank to filter by"),
  tagCategory: z.string().optional().describe("Filter by tag category"),
  onList: z
    .boolean()
    .optional()
    .describe(
      "[Requires Login] Filter by if the media is on the authenticated user's list",
    ),
  licensedBy: z
    .string()
    .optional()
    .describe("Filter by media licensed by a specific company"),
  averageScore: z
    .number()
    .optional()
    .describe("Filter by the media's average score"),
  popularity: z
    .number()
    .optional()
    .describe("Filter by the media's popularity"),
  source: MediaSourceSchema.optional().describe(
    "Filter by the media's source type",
  ),
  countryOfOrigin: z
    .string().length(2).toUpperCase()
    .optional()
    .describe(
      "Filter by the country where the media was created (ISO 3166-1 alpha-2 country code)",
    ),
  search: z.string().trim().min(1).optional().describe("Legacy title filter. Prefer term."),
  id_not: z
    .number()
    .optional()
    .describe("Filter by media ID not equal to value"),
  id_in: z.array(z.number()).optional().describe("Filter by media ID in array"),
  id_not_in: z
    .array(z.number())
    .optional()
    .describe("Filter by media ID not in array"),
  idMal_not: z
    .number()
    .optional()
    .describe("Filter by MyAnimeList ID not equal to value"),
  idMal_in: z
    .array(z.number())
    .optional()
    .describe("Filter by MyAnimeList ID in array"),
  idMal_not_in: z
    .array(z.number())
    .optional()
    .describe("Filter by MyAnimeList ID not in array"),
  startDate_greater: z
    .number()
    .optional()
    .describe("Filter by start date greater than value (FuzzyDateInt format)"),
  startDate_lesser: z
    .number()
    .optional()
    .describe("Filter by start date less than value (FuzzyDateInt format)"),
  startDate_like: z
    .string()
    .optional()
    .describe("Filter by start date that matches pattern"),
  endDate_greater: z
    .number()
    .optional()
    .describe("Filter by end date greater than value (FuzzyDateInt format)"),
  endDate_lesser: z
    .number()
    .optional()
    .describe("Filter by end date less than value (FuzzyDateInt format)"),
  endDate_like: z
    .string()
    .optional()
    .describe("Filter by end date that matches pattern"),
  format_in: z
    .array(MediaFormatSchema)
    .optional()
    .describe("Filter by media format in array"),
  format_not: MediaFormatSchema.optional().describe(
    "Filter by media format not equal to value",
  ),
  format_not_in: z
    .array(MediaFormatSchema)
    .optional()
    .describe("Filter by media format not in array"),
  status_in: z
    .array(MediaStatusSchema)
    .optional()
    .describe("Filter by media status in array"),
  status_not: MediaStatusSchema.optional().describe(
    "Filter by media status not equal to value",
  ),
  status_not_in: z
    .array(MediaStatusSchema)
    .optional()
    .describe("Filter by media status not in array"),
  episodes_greater: z
    .number()
    .optional()
    .describe("Filter by episode count greater than value"),
  episodes_lesser: z
    .number()
    .optional()
    .describe("Filter by episode count less than value"),
  duration_greater: z
    .number()
    .optional()
    .describe("Filter by episode duration greater than value"),
  duration_lesser: z
    .number()
    .optional()
    .describe("Filter by episode duration less than value"),
  chapters_greater: z
    .number()
    .optional()
    .describe("Filter by chapter count greater than value"),
  chapters_lesser: z
    .number()
    .optional()
    .describe("Filter by chapter count less than value"),
  volumes_greater: z
    .number()
    .optional()
    .describe("Filter by volume count greater than value"),
  volumes_lesser: z
    .number()
    .optional()
    .describe("Filter by volume count less than value"),
  genre_in: z
    .array(z.string())
    .optional()
    .describe("Filter by genres in array"),
  genre_not_in: z
    .array(z.string())
    .optional()
    .describe("Filter by genres not in array"),
  tag_in: z.array(z.string()).optional().describe("Filter by tags in array"),
  tag_not_in: z
    .array(z.string())
    .optional()
    .describe("Filter by tags not in array"),
  tagCategory_in: z
    .array(z.string())
    .optional()
    .describe("Filter by tag categories in array"),
  tagCategory_not_in: z
    .array(z.string())
    .optional()
    .describe("Filter by tag categories not in array"),
  licensedBy_in: z
    .array(z.string())
    .optional()
    .describe("Filter by media licensed by companies in array"),
  averageScore_not: z
    .number()
    .optional()
    .describe("Filter by average score not equal to value"),
  averageScore_greater: z
    .number()
    .optional()
    .describe("Filter by average score greater than value"),
  averageScore_lesser: z
    .number()
    .optional()
    .describe("Filter by average score less than value"),
  popularity_not: z
    .number()
    .optional()
    .describe("Filter by popularity not equal to value"),
  popularity_greater: z
    .number()
    .optional()
    .describe("Filter by popularity greater than value"),
  popularity_lesser: z
    .number()
    .optional()
    .describe("Filter by popularity less than value"),
  source_in: z
    .array(MediaSourceSchema)
    .optional()
    .describe("Filter by source types in array"),
  sort: z
    .array(MediaSortSchema)
    .optional()
    .describe("Sort the results by the provided sort options"),
});
