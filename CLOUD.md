# ChatGPT on Vercel

Import the fork as an Express project with Node.js 22. Use the stable production HTTPS origin. Attach an Upstash Redis database and set these production variables together.

| Variable | Value |
| --- | --- |
| MCP_ORIGIN | Production origin, e.g. https://example.vercel.app |
| UPSTASH_REDIS_REST_URL | Upstash REST URL |
| UPSTASH_REDIS_REST_TOKEN | Upstash REST token |
| ANILIST_CLIENT_ID | AniList application ID |
| ANILIST_CLIENT_SECRET | AniList application secret |
| MCP_ENCRYPTION_KEY | Random 32-byte key encoded as base64 |
| MCP_CLIENT_SECRET | Independent random client secret |
| CHATGPT_REDIRECT_URI | Exact OAuth callback displayed by ChatGPT |

Generate each secret independently with `openssl rand -base64 32`. Register the AniList application at https://anilist.co/settings/developer with the production origin followed by `/oauth/anilist/callback`.

In ChatGPT developer settings, configure the MCP URL as the production origin followed by `/mcp`. Select OAuth with a predefined client, ID `chatgpt`, the value of `MCP_CLIENT_SECRET` and client secret POST authentication. Leave scopes empty. Redeploy after setting the callback and credentials.

Verify that `/.well-known/oauth-authorization-server` advertises S256 and that an anonymous POST to `/mcp` returns 401. Connect and approve AniList access, then run `get_authorized_user` to verify the account. The connection grants access to all tools including list edits. Reconnect after AniList expiry. Without MCP_ORIGIN the Vercel deployment serves public tools only.
