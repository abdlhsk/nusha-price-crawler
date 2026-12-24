# nusha-price-crawler

Nightly price and stock crawler for a few Turkish decant shops. It runs in GitHub Actions every night at 00:00 UTC.

- Reads each shop's `robots.txt` first, follows its rules and `Crawl-delay`, sends one request at a time and stops a shop on HTTP 403/429.
- Sends its own User-Agent (see `scripts/prices/lib.mjs`).
- Each night it fetches one slice of the matched product pages (oldest first) and writes to the database every 25 pages.
- The perfume list is read from the database at run time. The matched-URL list and crawl state live only in the Actions cache.

## Secrets

Set these in the repository's Actions secrets:

- `NEXT_PUBLIC_SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

Without them the job stops before it touches the database.

## Manual run

Actions → prices → Run workflow. `dry_run` is on by default: it only plans the slice and sends no requests to shops.

No runtime dependencies; Node 20+.
