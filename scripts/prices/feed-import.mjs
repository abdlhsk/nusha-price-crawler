#!/usr/bin/env node
// Ortaklık ağının ürün listesini okur, parfümlerimizle eşleştirir, store_offers'a yazar.
//   node scripts/prices/feed-import.mjs noon-sa --dry [--samples 5]   # veritabanına yazmaz, yalnızca sayar
//   node scripts/prices/feed-import.mjs noon-sa --write-db
// Loglara liste adresi yazılmaz. Üç gün üst üste gelmeyen fiyat sitede kendiliğinden gizlenir.
import { UA, buildSlugIndex } from "./lib.mjs";
import { dropPriceOutliers } from "./big-match.mjs";
import { matchEuName } from "./eu-match.mjs";
import { cheapestPerSize, feedName, feedRecords, feedRow } from "./feed-parse.mjs";
import { FEED_STORES } from "./feed-stores.mjs";

const args = process.argv.slice(2), store = FEED_STORES.find((s) => s.key === args[0]);
const WRITE = args.includes("--write-db"), DRY = args.includes("--dry"), SAMPLES = Number(args[args.indexOf("--samples") + 1]) || 0;
if (!store || WRITE === DRY) { console.error("Kullanım: feed-import.mjs <mağaza> (--write-db | --dry [--samples N])"); process.exit(1); }
const feed = process.env[store.env], base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!feed) { console.log(`${store.key}: ${store.env} tanımlı değil, atlandı.`); process.exit(0); }
if (!base || !key) { console.error("NEXT_PUBLIC_SUPABASE_URL ve SUPABASE_SERVICE_ROLE_KEY gerekir."); process.exit(1); }
async function db(method, path, body, prefer) {
  if (method !== "GET" && !WRITE) throw new Error("Denemede yazma yapılmaz.");
  const res = await fetch(`${base}/rest/v1/${path}`, { method, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(prefer ? { Prefer: prefer } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (!res.ok) throw new Error(`${method} ${path.split("?")[0]} başarısız: HTTP ${res.status}`);
  return res;
}

let storeId = null;
if (WRITE) {
  const found = await (await db("GET", `stores?select=id,store_countries!inner(country_code,active)&name=ilike.${encodeURIComponent(store.name)}&store_countries.country_code=eq.${store.country}&store_countries.active=is.true`)).json();
  if (found.length !== 1) { console.log(`${store.name} ${store.country}: stores tablosunda ${found.length} satır, yazılmadı.`); process.exit(1); }
  storeId = found[0].id;
}
const perfumes = [];
for (let off = 0; ; off += 1000) {
  const page = await (await db("GET", `perfumes?select=id,search_text,gender,brands(name)&order=id&limit=1000&offset=${off}`)).json();
  perfumes.push(...page);
  if (page.length < 1000) break;
}
const index = buildSlugIndex(perfumes), nameOf = new Map(perfumes.map((p) => [p.id, p.search_text]));

const res = await fetch(feed, { headers: { "User-Agent": UA }, redirect: "follow", signal: AbortSignal.timeout(50 * 60_000) }).catch(() => null);
if (!res?.ok) { console.error(`${store.key}: liste alınamadı (HTTP ${res?.status ?? "yanıt yok"}).`); process.exit(1); }
const gz = /gzip/.test(res.headers.get("content-type") ?? "") || /\.gz(\?|$)/.test(new URL(res.url).pathname);
const text = (gz ? res.body.pipeThrough(new DecompressionStream("gzip")) : res.body).pipeThrough(new TextDecoderStream());

let seen = 0, unusable = 0;
const seenName = new Map(), rows = [];
for await (const rec of feedRecords(text)) {
  seen++;
  const row = feedRow(rec, store.currency);
  if (!row) { unusable++; continue; }
  const name = feedName(row.title_raw);
  if (!seenName.has(name)) seenName.set(name, matchEuName(index, {}, name));
  const m = seenName.get(name);
  if (m.perfume_id) rows.push({ ...row, perfume_id: m.perfume_id, match_method: m.match_method, match_score: m.match_score });
}
const keep = cheapestPerSize(dropPriceOutliers(rows)), now = new Date().toISOString();
if (WRITE) for (let i = 0; i < keep.length; i += 200) {
  const part = [...new Map(keep.slice(i, i + 200).map((r) => [r.external_id, { ...r, store_id: storeId, country_code: store.country, last_seen_at: now, price_updated_at: now }])).values()];
  await db("POST", "store_offers?on_conflict=store_id,external_id", part, "resolution=merge-duplicates,return=minimal");
}
console.log(`${store.name} ${store.country}: listede ${seen} ürün (kullanılamayan ${unusable}), eşleşen ${rows.length} satır, ${WRITE ? "yazılan" : "yazılacak"} ${keep.length} satır, ${new Set(keep.map((r) => r.perfume_id)).size} parfüm`);
for (const r of keep.slice(0, DRY ? SAMPLES : 0)) console.log(`  ${r.title_raw} | ${r.size_ml} ml | ${r.price} ${r.currency} → ${nameOf.get(r.perfume_id)}`);
if (seen > 100 && unusable > seen * 0.9) { console.error("Listenin çoğu okunamadı: alan adları ya da para birimi beklenenden farklı."); process.exit(1); }
