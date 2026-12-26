#!/usr/bin/env node
// Büyük mağaza taraması: parfüm kategorisinin bütün liste sayfaları, her gece baştan sona (mağaza başına ~20–30 dk).
//   node scripts/prices/big-crawl.mjs beymen --write-db     # eşleşenleri store_offers'a yazar
//   node scripts/prices/big-crawl.mjs beymen --dump f.json  # veritabanına dokunmaz, okunanları dosyaya yazar
//   ... --max-pages 2                                       # küçük deneme
// Kurallar: önce robots.txt; aynı anda tek istek; 403/429'da durur. Yalnızca ad, ml, fiyat, stok ve bağlantı alınır.
import { writeFileSync } from "node:fs";
import { Fetcher, UA, buildSlugIndex, parseRobots, resolveExtraits } from "./lib.mjs";
import { BIG_STORES } from "./big-stores.mjs";
import { dropPriceOutliers, matchBigStoreUrl } from "./big-match.mjs";

/** store_offers'ta ayrı bir alan yok: sepet fiyatı ürün adının sonundaki bu işaretle taşınır (site: src/lib/offers.ts BASKET_MARK). */
export const BASKET_MARK = " · sepette";
const MAX_MISSED = 20, MISSED_DAYS = 3; // listede görülmeyip kendi sayfasından okunan ürünler (mağaza başına, gecede)
const GONE_AFTER_HOURS = 30; // gece taraması 24 saatte bir: iki tur üst üste görülmeyen ürün
const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : null; };
const store = BIG_STORES.find((s) => s.key === args[0]);
const WRITE = args.includes("--write-db"), DUMP = opt("dump"), MAX = Number(opt("max-pages") ?? 400);
const log = console.log;
if (!store || WRITE === Boolean(DUMP)) { console.error("Kullanım: big-crawl.mjs <mağaza> (--write-db | --dump dosya)"); process.exit(1); }

const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
async function db(method, path, body, prefer) {
  const res = await fetch(`${base}/rest/v1/${path}`, { method, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(prefer ? { Prefer: prefer } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (!res.ok) throw new Error(`${method} ${path.split("?")[0]} başarısız: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res;
}
async function loadIndex() {
  const rows = [];
  for (let off = 0; ; off += 1000) {
    const page = await (await db("GET", `perfumes?select=id,search_text,gender,brands(name)&order=id&limit=1000&offset=${off}`)).json();
    rows.push(...page);
    if (page.length < 1000) return buildSlugIndex(rows);
  }
}

const startedAt = new Date().toISOString();
let index = null, storeId = null, runId = null;
if (WRITE) {
  storeId = (await (await db("GET", `stores?select=id&name=eq.${encodeURIComponent(store.name)}`)).json())[0]?.id;
  if (!storeId) { log(`${store.name}: stores tablosunda yok, taranmadı.`); process.exit(0); }
  index = await loadIndex();
  runId = (await (await db("POST", "store_feed_runs", { store_id: storeId, started_at: startedAt }, "return=representation")).json())[0]?.id;
}

const fetcher = new Fetcher();
const errors = [], all = new Map();
let pages = 0, total = 0, ok = 0, matched = 0, stopped = false;
const rob = await fetcher.get(`${store.origin}/robots.txt`, store.minDelaySec * 1000);
if (rob.status !== 200) { errors.push(`robots.txt HTTP ${rob.status}`); stopped = true; }
const robots = parseRobots(rob.status === 200 ? rob.text : "");
const delay = Math.max(robots.crawlDelaySec ?? 0, store.minDelaySec) * 1000;
const listings = store.listings ?? [store.listing];
const pageUrl = store.pageUrl ?? ((listing, n) => (n === 1 ? listing : `${listing}?sayfa=${n}`));
if (!stopped && listings.some((l) => !robots.allowed(pageUrl(l, 1)) || !robots.allowed(pageUrl(l, 2)))) { errors.push("liste sayfası robots.txt'te kapalı"); stopped = true; }

let complete = true;
for (const listing of listings) {
  let lastPage = MAX, listTotal = 0;
  const seen = new Set(); let soldOut = 0;
  for (let n = 1; !stopped && n <= Math.min(lastPage, MAX); n++) {
    const r = await fetcher.get(pageUrl(listing, n), delay);
    pages++;
    if ([401, 403, 429].includes(r.status)) { errors.push(`sayfa ${n}: HTTP ${r.status}, mağaza durduruldu`); stopped = true; break; }
    if (r.status !== 200) { errors.push(`sayfa ${n}: HTTP ${r.status}`); if (errors.length >= 5) stopped = true; continue; }
    const list = store.parse(r.text, store.origin), count = list.count ?? list.rows.length;
    if (n === 1) { listTotal = list.total; total += list.total; lastPage = count ? Math.ceil(list.total / count) + 1 : 1; log(`${store.name}${listings.length > 1 ? ` ${new URL(listing).pathname}` : ""}: ${list.total} ürün, sayfada ${count}, ~${lastPage} sayfa, bekleme ${delay / 1000} sn`); }
    if (!count) { if (n === 1 || n < lastPage) errors.push(`sayfa ${n}: ürün okunamadı`); if (errors.length >= 5) stopped = true; continue; }
    ok++;
    soldOut += count - list.rows.length;
    for (const x of list.rows) { seen.add(x.external_id); if (!all.has(x.external_id)) all.set(x.external_id, x); }
  }
  // Tam tur: her listenin bütün sayfaları okundu ve ürünlerin en az %95'i görüldü.
  if (stopped || MAX < lastPage || !listTotal || seen.size + soldOut < listTotal * 0.95) complete = false;
}
// Son günlerde satışta görülen ama bu turda listede çıkmayan birkaç ürün kendi sayfasından okunur (liste sayfaları kayınca atlanıyor).
let recovered = 0;
if (WRITE && complete && store.parseProduct) {
  const since = encodeURIComponent(new Date(Date.now() - MISSED_DAYS * 864e5).toISOString());
  const known = [];
  for (let off = 0; ; off += 1000) {
    const page = await (await db("GET", `store_offers?select=product_url,external_id,title_raw,size_ml&store_id=eq.${storeId}&perfume_id=not.is.null&last_seen_at=gte.${since}&order=last_seen_at.desc,id&limit=1000&offset=${off}`)).json();
    known.push(...page);
    if (page.length < 1000) break;
  }
  for (const k of known.filter((x) => !all.has(x.external_id) && robots.allowed(x.product_url)).slice(0, MAX_MISSED)) {
    const r = await fetcher.get(k.product_url, delay);
    if ([401, 403, 429].includes(r.status)) { errors.push(`ürün sayfası: HTTP ${r.status}, mağaza durduruldu`); stopped = true; break; }
    const x = r.status === 200 && store.parseProduct(r.text, { ...k, title_raw: k.title_raw.replace(BASKET_MARK, "") });
    if (x) { all.set(x.external_id, x); recovered++; }
  }
}
if (WRITE) { // tur yarıda kalsa bile okunanlar yazılır
  const now = new Date().toISOString();
  const matches = resolveExtraits([...all.values()].map((x) => matchBigStoreUrl(index, store.matchUrl?.(x.product_url) ?? x.product_url, { inPerfumeCategory: true, title: x.title_raw })));
  const rows = dropPriceOutliers([...all.values()].flatMap(({ basket, source, ...x }, i) => {
    const { reason, near, extra, ...m } = matches[i];
    return m.perfume_id && !(store.exactOnly && m.match_method !== "exact" && !near) ? [{ store_id: storeId, country_code: store.country, ...x, title_raw: x.title_raw + (basket ? BASKET_MARK : ""), last_seen_at: now, price_updated_at: now, ...m }] : [];
  }));
  for (let i = 0; i < rows.length; i += 200) await db("POST", "store_offers?on_conflict=store_id,external_id", rows.slice(i, i + 200), "resolution=merge-duplicates,return=minimal");
  matched = rows.length;
  // Tam turda listede görünmeyen ürün, önceki gece de görülmediyse satışta değildir. Tek tur yetmez: tarama sürerken liste kayınca
  // birkaç ürün sayfa arasında kalıyor (26.12.2026: Beymen'de 5.039 üründen 4'ü).
  const gone = new Date(Date.parse(startedAt) - GONE_AFTER_HOURS * 36e5).toISOString();
  if (complete) await db("PATCH", `store_offers?store_id=eq.${storeId}&last_seen_at=lt.${encodeURIComponent(gone)}`, { in_stock: false }, "return=minimal");
  if (runId) await db("PATCH", `store_feed_runs?id=eq.${runId}`, { finished_at: new Date().toISOString(), urls_seen: pages, rows_ok: all.size, rows_matched: matched, error: errors.length ? errors.join(" | ").slice(0, 1000) : null }, "return=minimal");
}
if (DUMP) writeFileSync(DUMP, JSON.stringify([...all.values()].map((x) => [x.product_url, x.title_raw, x.size_ml, x.price, x.basket ? 1 : 0, x.in_stock ? 1 : 0])));
const v = [...all.values()];
log(`${store.name}: sayfa ${ok}/${pages}, ürün ${v.length}/${total}, ml'li ${v.filter((x) => x.size_ml).length}, sepet fiyatlı ${v.filter((x) => x.basket).length}, stokta ${v.filter((x) => x.in_stock).length}${WRITE ? `, eşleşip yazılan ${matched}` : ""}, tam tur: ${complete ? "evet" : "hayır"}, kendi sayfasından ${recovered}; istek ${fetcher.requests}; ${UA}`);
if (errors.length) log("Hatalar:\n  " + errors.join("\n  "));
if (stopped) process.exit(1);
