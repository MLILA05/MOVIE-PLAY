# Movie Play

Worldwide movie and TV discovery with free, authorized embedded playback. Original Black & Gold desktop/mobile interface based on the approved concept. Kiswahili default, English toggle, optional email/password account, local guest watchlist and synchronized account watchlist.

## Run locally

1. Node.js 20+; `npm install`.
2. Copy `.env.example` to `.env.local`. Set `TMDB_READ_TOKEN` (TMDB v4 API read access token) and MongoDB connection. Never commit credentials.
3. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD_HASH` (bcrypt hash of a strong unique password). Generate the hash locally with `node -e 'require("bcryptjs").hash(process.argv[1],12).then(console.log)' 'your-unique-password'` and put it into the environment using your hosting dashboard; avoid shell history in production.
4. `npm run dev`, then open http://localhost:3000. Run `npm test` and `npm run build` before release.

## Deploy to Vercel

Import MLILA05/MOVIE-PLAY, select Next.js, and configure the environment variables above as server-side variables. Redeploy. MongoDB must allow connections from your hosting environment. No R2 or FFmpeg required for embeds. Use a hosting plan compatible with the site's actual use.

## Streaming source setup

Sign in with the configured administrator and open **Admin dashboard**. Add a specific TMDB movie ID or TV ID + season + episode, provider name, HTTPS embed URL, rights evidence and priority. Confirm that you have distribution/embedding permission in the relevant regions. YouTube and Internet Archive official embed endpoints are supported; an explicitly approved additional provider can be configured by exact hostname via `APPROVED_EMBED_HOSTS`. Never add unauthorized streams or bypass restrictions. Playback remains subject to the provider's geographic and embed policies. Sources are per title/episode, not generated from TMDB IDs. The website honestly shows unavailable when none are configured.

TMDB supplies metadata, not full movies. Obtain the appropriate TMDB license and approved branding before public or commercial operation. The initial implementation includes no preloaded full-film sources, claims of worldwide rights, or download feature.

## Scope

Responsive catalogue, trending/popular, title search, filters, detail/episode pages, source selection, account login/register, watchlist, requests/reports, admin source management. Playback history/position integration, email verification/reset, featured banners, SEO title-specific pages, analytics and production end-to-end security verification remain future work. Browser embed playback depends on provider policies. API keys stay on the server. Use additional perimeter rate limiting and monitoring in production.

## Reelplexi trial
Set REELPLEXI_API_KEY server-side. After confirming distribution rights for the enabled catalogue and audience, set REELPLEXI_RIGHTS_CONFIRMED=true. The resolver matches exact title and release year, rejects ambiguous matches, and requests temporary embed tokens. TV token parameters require live verification. The fixed official API origin prevents sending secrets to arbitrary hosts. No downloads or third-party English embed endpoints are enabled.

### Available-to-watch catalogue
The home and browse controls offer a Reelplexi catalogue alongside TMDB discovery. Reelplexi titles use an `rp:` ID namespace to avoid confusing provider IDs with TMDB IDs. Playback uses the official short-lived embed grant; no master API key or direct stream URL is returned. The provider catalogue and grants require the rights flag and an active website API key. Confirm the production origin is allowed in the provider dashboard. A TMDB title may still be unavailable if its exact provider match cannot be found.
