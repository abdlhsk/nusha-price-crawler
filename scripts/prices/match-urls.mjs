#!/usr/bin/env node
// Sitemap'ten alınan ürün URL'lerini (sayfa çekmeden) slug'dan perfumes tablosuyla eşleştirir.
// Girdi: out/sitemap-urls-<storeId>.json (crawl.mjs --count-only). Çıktı: out/matched-urls-<storeId>.json
// Kullanım: node scripts/prices/match-urls.mjs   (ağ isteği yok; yalnızca yerel dosyalar)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CACHE_DIR, OUT_DIR, buildSlugIndex, matchSlug } from "./lib.mjs";
import { STORES } from "./stores.mjs";

const pf = join(CACHE_DIR, "perfumes.json");
if (!existsSync(pf)) { console.error("perfumes.json önbelleği yok; önce crawl.mjs çalıştırın."); process.exit(1); }
const index = buildSlugIndex(JSON.parse(readFileSync(pf, "utf8")).rows);
const slugOf = (u) => decodeURIComponent(new URL(u).pathname.split("/").filter(Boolean).pop() ?? "");
const summary = [];
for (const s of STORES) {
  const f = join(OUT_DIR, `sitemap-urls-${s.id}.json`);
  if (!existsSync(f)) { console.log(`${s.name}: sitemap listesi yok, atlandı`); continue; }
  const { urls, complete } = JSON.parse(readFileSync(f, "utf8"));
  const matched = [], rejected = [];
  const seen = new Set();
  for (const url of urls) {
    if (seen.has(url)) continue; seen.add(url);
    const m = matchSlug(index, slugOf(url));
    (m.perfume_id ? matched : rejected).push({ url, slug: slugOf(url), ...m });
  }
  const ids = new Set(matched.map((m) => m.perfume_id));
  writeFileSync(join(OUT_DIR, `matched-urls-${s.id}.json`), JSON.stringify({ store: s.name, complete, total: seen.size, matched, rejected: rejected.slice(0, 500) }, null, 1));
  const reasons = {};
  for (const r of rejected) { const k = (r.reason ?? "?").replace(/:.*|\(.*/g, "").trim(); reasons[k] = (reasons[k] ?? 0) + 1; }
  summary.push({ store: s.name, delay: s.minDelaySec, complete, total: seen.size, matched: matched.length, perfumes: ids.size, reasons });
  console.log(`${s.name}: sitemap ${seen.size}${complete ? "" : " (eksik)"}, eşleşen URL ${matched.length} (${ids.size} farklı parfüm); reddedilen nedenler:`, reasons);
}
writeFileSync(join(OUT_DIR, "match-summary.json"), JSON.stringify(summary, null, 1));
