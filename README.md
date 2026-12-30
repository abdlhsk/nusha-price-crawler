# nusha-price-crawler

Nightly price and stock crawler for a few Turkish perfume shops. It runs in GitHub Actions every night at 00:00 UTC.

- Reads each shop's `robots.txt` first, follows its rules and `Crawl-delay`, sends one request at a time and stops a shop on HTTP 403/429.
- Sends its own User-Agent (see `scripts/prices/lib.mjs`).
- Each night it fetches one slice of the matched product pages (oldest first) and writes to the database every 25 pages.
- The perfume list is read from the database at run time. The matched-URL list and crawl state live only in the Actions cache.

## Department stores (Beymen, Boyner, Cosmoland)

`big-prices.yml` runs separately every night at 00:30 UTC. `scripts/prices/big-crawl.mjs` reads only the perfume category's list pages (one request every 6 to 10 seconds, robots.txt first, stops on HTTP 401/403/429), so no product page is fetched. It keeps name, size, price, stock and link; no photos, descriptions or reviews. When a shop shows an unconditional "sepette" (in-basket) price, that price is stored and the title ends with ` · sepette`.

`node scripts/prices/add-store.mjs <key>` adds the shop's row once, by hand.

## European stores (Primor ES, PT, DE, FR, IT; Perfumes & Companhia PT; parfumdreams DE; allbeauty GB)

`eu-prices.yml` runs separately every night at 01:30 UTC. `scripts/prices/eu-crawl.mjs` reads each shop's own sitemap once a week, matches product addresses to our perfume list, and reads a quarter of the matched product pages each night (one request every 6 to 10 seconds, robots.txt first, stops on HTTP 401/403/429, at most 3 hours per shop). It keeps name, size, price, stock and link. allbeauty is read from its public collection list instead, in full every night. Shops that refuse automated reading (or forbid it in their terms) are not crawled; they are listed at the top of `scripts/prices/eu-stores.mjs`.

`node scripts/prices/eu-crawl.mjs <key> --dry` reads a small sample and writes nothing.

## Turkish coded brands (Loris, Frederic Patric)

`kodlu.yml` runs separately every night at 02:00 UTC. `scripts/kodlu/kodlu.mjs` reads the brands' own shops: Loris' public collection lists and Frederic Patric's perfume list pages (one request every 10 seconds, robots.txt first, stops on any HTTP error). Products are matched by code; Frederic Patric reuses a code for a women's and a men's perfume, so the gender must match too. Trial sizes, sets and multi-packs are skipped. Nothing is written when far fewer perfumes match than expected or most products look sold out. MAD, Muscent and Bargello are not read: their terms do not allow it without permission.

`node scripts/kodlu/kodlu.mjs <key> --add-store` adds the shop's row once, by hand.

## Secrets

Set these in the repository's Actions secrets:

- `NEXT_PUBLIC_SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

Without them the job stops before it touches the database.

## Manual run

Actions → prices → Run workflow. `dry_run` is on by default: it only plans the slice and sends no requests to shops.

No runtime dependencies; Node 20+.

## Which shop carries which brand

`brands.yml` runs weekly (Sunday 04:00 UTC). `scripts/brands/turkey-brands.mjs` never contacts Trendyol, Hepsiburada, Amazon or Sephora, which refuse bots. It records the brands seen in our own offers, then asks the Brave Search API whether a perfume page of the brand exists on each of those shops (at most 200 searches a week). Without the `BRAVE_API_KEY` secret the search step is skipped.
