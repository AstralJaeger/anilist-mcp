# AniList MCP Server

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FAstralJaeger%2Fanilist-mcp&project-name=anilist-mcp)

[Self-host on Vercel](#self-host-on-vercel) · [Local development](#local-development) · [Available tools](#available-tools)

A Model Context Protocol (MCP) server that interfaces with the AniList API, allowing LLM clients to access and interact with anime, manga, character, staff, and user data from AniList.

## Features

- Search for anime, manga, characters, staff, and studios
- Get detailed information about specific anime, manga, characters, and staff members
- Access user profiles and lists
- Support for advanced filtering options
- Retrieve genres and media tags
- **Dual transport support**: Both HTTP and STDIO transports
- **Account linking**: Sign in with AniList through OAuth on Vercel

## Requirements

- Node.js 22 and pnpm for local development

## Local Installation (STDIO Transport)

Follow [Local Development](#local-development), run `pnpm build`, and replace the example path below with the absolute path to your checkout.

1. Add this server to your `mcp.json` / `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "anilist": {
      "command": "node",
      "args": ["/path/to/anilist-mcp/dist/index.js"],
      "env": {
        "ANILIST_TOKEN": "your_api_token"
      }
    }
  }
}
```

You may remove the `env` object entirely, if you are not planning to use the AniList Token for operations that require login.

2. Restart your MCP client (e.g., Claude Desktop)
3. Use the tools to interact with AniList

## Self-host on Vercel

Use your own Vercel project, AniList application and Upstash Redis database. Each user signs in to AniList through the browser. The server stores encrypted AniList credentials in Redis and issues separate tokens to ChatGPT.

### 1. Deploy the server

Click **Deploy with Vercel** above, or import this repository into Vercel. Select the Express preset and Node.js 22. Deploy once to get a stable production domain. Use that domain throughout, including for the OAuth callbacks. The first deployment serves public tools only.

### 2. Register the AniList application

In [AniList developer settings](https://anilist.co/settings/developer), create a client named **Watchlist Assistant for AniList**. Set its redirect URL to your production origin followed by `/oauth/anilist/callback`. For example, use `https://example.vercel.app/oauth/anilist/callback`. Save the client ID and secret.

### 3. Configure production variables

Connect an Upstash Redis database to the project. In Vercel, open **Settings → Environment Variables** and set these values for Production. Add them together before redeploying.

| Variable | Value |
| --- | --- |
| `MCP_ORIGIN` | Your production origin, e.g. `https://example.vercel.app` |
| `UPSTASH_REDIS_REST_URL` | Redis REST URL from Upstash |
| `UPSTASH_REDIS_REST_TOKEN` | Redis REST token with read and write access |
| `ANILIST_CLIENT_ID` | AniList application ID |
| `ANILIST_CLIENT_SECRET` | AniList application secret |
| `MCP_ENCRYPTION_KEY` | Base64-encoded random 32-byte key, stored only on Vercel |
| `MCP_CLIENT_SECRET` | Separate random secret shared with ChatGPT |

Run `openssl rand -base64 32` twice, once for each generated secret. Keep the entire output including any trailing `=`. Redeploy to enable OAuth discovery.

### 4. Connect ChatGPT

1. In [ChatGPT Plugins](https://chatgpt.com/plugins), choose **+ → Add custom MCP server**. Use your production origin followed by `/mcp`, e.g. `https://example.vercel.app/mcp`.
2. Select OAuth with a predefined client. Enter `chatgpt` as the client ID and paste the exact `MCP_CLIENT_SECRET` value. Choose client secret POST if prompted and leave scopes blank.
3. Create the plugin. Copy the exact production redirect URI from its management page into the Vercel production variable `CHATGPT_REDIRECT_URI`. The server accepts one registered ChatGPT callback.
4. Redeploy again, then connect and approve access in AniList. The connection grants access to all tools, including list edits. Reconnect when the AniList credential expires.

### 5. Verify the connection

Open `/.well-known/oauth-authorization-server` on your domain and check that the JSON advertises `S256`. An anonymous request to the MCP endpoint should return HTTP 401 with a `WWW-Authenticate` header.

```bash
curl -i https://example.vercel.app/mcp \
  -H 'Accept: application/json, text/event-stream' \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

In a new ChatGPT conversation, select the plugin and ask which AniList account you are signed in as. The `get_authorized_user` tool should return your profile. If login fails, check both callback URLs and confirm you redeployed after changing the variables.

## Server Deployment (HTTP Transport)

### Local HTTP server
Follow the [Local Development](#local-development) instructions to set up the project locally, then run:
```bash
pnpm run start:http
```
This will start the server on port 8081 by default. You can change the port by setting the `PORT` environment variable.

## Configuration

These options apply to local and standalone servers. For Vercel, follow the [OAuth setup](#self-host-on-vercel).

### Environment Variables (STDIO Transport and HTTP Transport server where host provides the config)

When using the STDIO transport or hosting the HTTP transport server, you can pass configuration via environment variables:
- `ANILIST_TOKEN`: (Optional) AniList API Token (Only needed for operations that require login)

> [!CAUTION]
> If you are hosting the HTTP transport server with token pre-configured, you should protect your endpoint and implement authentication before allowing users to access it. Otherwise, anyone can access your MCP server while using your AniList token.

### HTTP Headers (HTTP Transport where user provides the config)

When using the HTTP transport, user can pass configuration via HTTP headers:
- `Anilist-Token`: (Optional) AniList API Token (Only needed for operations that require login)

If the user provides the token in the header, while the server also has `ANILIST_TOKEN` set, the header value will take precedence.

### Get an AniList API Token (Optional)

To get an API token, follow these steps:

1. Go to [AniList settings](https://anilist.co/settings/developer).
2. Click on "Create New Client".
3. Use this URL as your client's "Redirect URL":
```
https://anilist.co/api/v2/oauth/pin
```

4. Click "Save"
5. Then go to https://anilist.co/api/v2/oauth/authorize?client_id={clientID}&response_type=token, replace the `{clientID}` with the client ID you get. It will ask you to log in and then provide you with the token to use.
6. Copy the generated token and use it in your `.env` file or environment variables.

## Available Tools

For profile, statistics and list requests, omit `user` to use the signed-in AniList account. Supply a username or user ID only for someone else. The server uses the linked account automatically for searches, list edits and favourites.

Search results include the media ID and, when available, your `mediaListEntry.entryId` and progress. Use the media ID for adding a title and the entry ID for updating or removing it. List tools return paginated entries, most recently updated first.

For favourites, pass `favourite: true` to add or `favourite: false` to remove. Omitting the flag toggles the current state.


### Misc Tools
- **get_genres**: Get all available genres on AniList
- **get_media_tags**: Get all available media tags on AniList
- **get_studio**: Get information about a studio by its AniList ID or name
- **favourite_studio**: [Requires Login] Favourite or unfavourite a studio by its ID

### List Tools
- **get_my_list**: [Requires Login] Find entries on your own anime or manga list by status and title. Returns the list entry ID for updates and the media ID for lookups.
- **get_user_anime_list**: Get a paginated anime list. Omit user for your own list
- **get_user_manga_list**: Get a paginated manga list. Omit user for your own list
- **add_list_entry**: [Requires Login] Add a title to your list using its media ID
- **remove_list_entry**: [Requires Login] Remove a list entry using the entry ID
- **update_list_entry**: [Requires Login] Update your list using the entry ID

### Media Tools
- **get_anime**: Get detailed information about an anime by its AniList ID
- **get_manga**: Get detailed information about a manga by its AniList ID
- **favourite_anime**: [Requires Login] Favourite or unfavourite an anime by its ID
- **favourite_manga**: [Requires Login] Favourite or unfavourite a manga by its ID

### People Tools
- **get_character**: Get information about a character by their AniList ID
- **get_staff**: Get information about staff member by their AniList ID
- **favourite_character**: [Requires Login] Favourite or unfavourite a character by its ID
- **favourite_staff**: [Requires Login] Favourite or unfavourite a staff member by their ID

### Recommendation Tools
- **get_recommendations_for_media**: Get AniList recommendations for a specific media

### Search Tools
- **search_anime**: Search by title or filters and see your list status and progress
- **search_manga**: Search by title or filters and see your list status and progress
- **search_character**: Search for characters based on a query term
- **search_staff**: Search for staff members based on a query term
- **search_studio**: Search for studios based on a query term
- **search_user**: Search for users on AniList

### User Tools
- **get_user_profile**: Get your profile or specify another user
- **get_user_stats**: Get your statistics or specify another user
- **get_authorized_user**: [Requires Login] Identify your signed-in AniList account

## Example Usage

### Check my progress

> What anime am I currently watching, and which episode am I on?

Use `get_my_list` with `{"type":"ANIME","status":"CURRENT"}`. Add a `title` to search across English, romaji and native titles. The tool returns 25 entries per page by default. Use `page` and `perPage` to browse more results.

### Basic Anime Search

```
Can you search for anime similar to "Bocchi the Rock!"?
```

### Get Character Info

```
Can you tell me about the character Hitori Gotou? Use the AniList tools to find information.
```

### Compare Studio Works

```
What anime has Studio Ghibli produced? Can you list their most popular works?
```

## Local Development

This project uses [pnpm](https://pnpm.io) as its package manager.

Clone the repository and install dependencies:

```bash
git clone https://github.com/AstralJaeger/anilist-mcp.git
cd anilist-mcp
pnpm install
```

### Configuration (Optional)

1. Create a `.env` file by copying the example:
```bash
cp env.example .env
```

2. Edit the `.env` file and add your AniList API token:
```
ANILIST_TOKEN=your_api_token
```

## Debugging with MCP Inspector

You can use the MCP Inspector to test and debug the AniList MCP server:

```bash
pnpm run inspector
```

Then open your browser to the provided URL (usually http://localhost:6274) to access the MCP Inspector interface. From there, you can:

1. Connect to your running AniList MCP server
2. Browse available tools
3. Run tools with custom parameters
4. View the responses

This is particularly useful for testing your setup before connecting it to MCP clients like Claude Desktop.

## Docker

Pull from GitHub Container Registry:
```bash
docker pull ghcr.io/astraljaeger/anilist-mcp
```

Docker build (Local Development):
```bash
docker build -t ghcr.io/astraljaeger/anilist-mcp .
```

Docker multi-platform build (Local Development):
```bash
docker buildx build --platform linux/amd64,linux/arm64 -t ghcr.io/astraljaeger/anilist-mcp .
```

## MCP Bundles (MCPB)

To create an MCP Bundle for this server, run:
```bash
pnpm run pack:mcpb
```

## Security Notice

Keep secrets in your hosting provider’s environment settings or a local `.env` file. On Vercel, use OAuth for private tools.

## License

This fork builds on [yuna0x0/anilist-mcp](https://github.com/yuna0x0/anilist-mcp).


This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
