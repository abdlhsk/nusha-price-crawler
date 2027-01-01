#!/usr/bin/env node
// Avrupa mağazaları: site haritasından sitedeki parfümlerle eşleşen ürün adresleri çıkarılır (haftada bir), her gece bir dilimi okunur.
//   node scripts/prices/eu-crawl.mjs primor-es --write-db            # gece işi: eşleşenlerin fiyatını store_offers'a yazar
//   node scripts/prices/eu-crawl.mjs primor-es --write-db --unread   # elle: henüz hiç okunmamış adreslerin hepsi (yine en çok 3 saat)
//   node scripts/prices/eu-crawl.mjs primor-es --dry --limit 5       # veritabanına yazmaz, yalnızca sayar
// Kurallar: önce robots.txt; aynı anda tek istek, istekler arası en az 10 sn; 401/403/429'da mağaza durur. Yalnızca eşleşen ürünler yazılır.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Fetcher, UA, buildSlugIndex, parseRobots, parseSitemap, resolveExtraits } from "./lib.mjs";
import { EU_STORES } from "./eu-stores.mjs";
import { bottleSize, departmentAgrees, matchEuName, matchEuUrl, notPerfumeTitle, titleAgrees } from "./eu-match.mjs";

const LIST_MAX_AGE_DAYS = 6.5, CYCLE_NIGHTS = 4, MAX_HOURS = 3, FLUSH_EVERY = 25;
const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : null; };
const store = EU_STORES.find((s) => s.key === args[0]);
const WRITE = args.includes("--write-db"), DRY = args.includes("--dry"), UNREAD = args.includes("--unread"), LIMIT = Number(opt("limit") ?? Infinity);
const log = console.log;
if (!store || WRITE === DRY) { console.error("Kullanım: eu-crawl.mjs <mağaza> (--write-db | --dry [--limit N] [--samples N])"); process.exit(1); }

const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!base || !key) { console.error("NEXT_PUBLIC_SUPABASE_URL ve SUPABASE_SERVICE_ROLE_KEY gerekir (deneme de parfüm listesini okur)."); process.exit(1); }
async function db(method, path, body, prefer) {
  if (method !== "GET" && !WRITE) throw new Error("Denemede yazma yapılmaz.");
  const res = await fetch(`${base}/rest/v1/${path}`, { method, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(prefer ? { Prefer: prefer } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (!res.ok) throw new Error(`${method} ${path.split("?")[0]} başarısız: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res;
}
const rank = new Map(); // çok aranan parfümün fiyatı önce okunur
async function loadIndex() {
  const rows = [];
  for (let off = 0; ; off += 1000) {
    const page = await (await db("GET", `perfumes?select=id,search_text,gender,search_count,popularity_composite,brands(name)&order=id&limit=1000&offset=${off}`)).json();
    rows.push(...page);
    if (page.length < 1000) {
      for (const p of rows) rank.set(p.id, (p.search_count ?? 0) * 1e6 + (p.popularity_composite ?? 0));
      return buildSlugIndex(rows);
    }
  }
}

const STATE = join(dirname(fileURLToPath(import.meta.url)), "state", `eu-${store.key}.json`);
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : { listAt: 0, urls: [], last: {} };
const save = () => { mkdirSync(dirname(STATE), { recursive: true }); writeFileSync(STATE, JSON.stringify(state)); };

const startedAt = new Date().toISOString(), errors = [];
let storeId = null, runId = null, pages = 0, okRows = 0, written = 0, stopped = false;
if (WRITE) {
  // Aynı adda mağaza birden çok ülkede olabilir (Primor): ad ve ülkeyle bulunur. Panelden silinen ya da o ülkede kapatılan mağaza taranmaz.
  const found = await (await db("GET", `stores?select=id,store_countries!inner(country_code,active)&name=eq.${encodeURIComponent(store.name)}&store_countries.country_code=eq.${store.country}&store_countries.active=is.true`)).json();
  if (found.length !== 1) { log(`${store.name} ${store.country}: stores tablosunda ${found.length} satır, taranmadı.`); process.exit(0); }
  storeId = found[0].id;
  runId = (await (await db("POST", "store_feed_runs", { store_id: storeId, started_at: startedAt }, "return=representation")).json())[0]?.id;
}

const fetcher = new Fetcher({ useCache: DRY });
const block = (r, what) => { if (![401, 403, 429].includes(r.status)) return false; errors.push(`${what}: HTTP ${r.status}, mağaza durduruldu`); return (stopped = true); };
const rob = await fetcher.get(`${store.origin}/robots.txt`, store.minDelaySec * 1000);
if (rob.status !== 200) { errors.push(`robots.txt HTTP ${rob.status}`); stopped = true; }
const robots = parseRobots(rob.status === 200 ? rob.text : ""), delay = Math.max(robots.crawlDelaySec ?? 0, store.minDelaySec) * 1000;

// 1) Haftalık liste: site haritasındaki ürün adresleri. Eşleştirme her gece güncel kurallarla ve parfüm listesiyle yeniden yapılır.
async function readSitemaps(s, rb) {
  const queue = [...s.sitemaps], urls = new Set();
  while (queue.length) {
    const u = queue.shift();
    if (!rb.allowed(u)) { errors.push("site haritası robots.txt'te kapalı"); return null; }
    const r = await fetcher.get(u, delay);
    if (block(r, "site haritası")) return null;
    if (r.status !== 200) { errors.push(`site haritası: HTTP ${r.status}`); return null; }
    const sm = parseSitemap(r.text);
    if (sm.isIndex) queue.push(...sm.locs.filter((x) => !s.sitemapFilter || s.sitemapFilter(x)));
    else for (const x of sm.locs) if (s.isProduct(new URL(x)) && rb.allowed(x)) urls.add(x);
  }
  return urls.size ? [...urls] : null;
}
const names = EU_STORES.find((s) => s.key === store.namesFrom); // adları başka ülkedeki sitesinden alınan mağaza (Primor)
if (!stopped && !store.listing && (Date.now() - state.listAt > LIST_MAX_AGE_DAYS * 864e5 || (names && !state.names))) {
  const urls = await readSitemaps(store, robots);
  let byId = null;
  if (urls && names) {
    const rn = await fetcher.get(`${names.origin}/robots.txt`, delay), from = rn.status === 200 ? await readSitemaps(names, parseRobots(rn.text)) : null, have = new Set(urls.map(store.idOf));
    if (from) byId = Object.fromEntries(from.map((u) => [store.idOf(u), u]).filter(([id]) => have.has(id)));
  }
  if (urls && (!names || byId)) { state.urls = urls; state.listAt = Date.now(); if (byId) state.names = byId; }
}
// Liste sayfasından okunan mağaza (Shopify): her gece baştan sona, ürün sayfası açılmaz.
const listed = new Map();
for (let n = 1; !stopped && store.listing && n <= 60; n++) {
  if (!robots.allowed(store.listing(n))) { errors.push("liste sayfası robots.txt'te kapalı"); stopped = true; break; }
  const r = await fetcher.get(store.listing(n), delay);
  if (block(r, "liste sayfası")) break;
  if (r.status !== 200) { errors.push(`liste sayfası ${n}: HTTP ${r.status}`); break; }
  for (const x of store.parseList(r.text)) listed.set(x.url, x);
  if (JSON.parse(r.text).products.length < 250) break;
}
if (store.listing) state.urls = [...listed.keys()];
const matchOf = (index, url) => {
  if (store.listing) return matchEuName(index, store, store.rowName(listed.get(url).rows[0] ?? { title_raw: "" }));
  const own = matchEuUrl(index, store, url), other = names && !own.perfume_id && state.names?.[store.idOf(url)];
  if (!other) return own;
  // Türü yazmayan ad başka ülkede bambaşka ürün olabilir (numara tutmaz): en azından marka aynı olmalı.
  const m = matchEuUrl(index, names, other), head = (s, u) => s.slug(new URL(u)).split("-")[0];
  return m.untyped && head(store, url) !== head(names, other) ? own : m;
};
const index = stopped ? [] : await loadIndex();
const perfumeOf = (id) => (index.all ?? index).find((p) => p.id === id), textOf = (id) => perfumeOf(id).text;
const matches = stopped ? [] : resolveExtraits(state.urls.map((url) => ({ url, ...matchOf(index, url) })));
const wanted = matches.filter((m) => m.perfume_id);
log(`${store.name} ${store.country}: haritada ${state.urls.length} ürün, parfüm ${matches.filter((m) => m.slug).length}, eşleşen ${wanted.length} adres (${new Set(wanted.map((m) => m.perfume_id)).size} parfüm), bekleme ${delay / 1000} sn`);
// Listeden düşen adreslerin sıra kaydı da silinir.
const live = new Set(wanted.map((m) => m.url));
if (live.size) for (const u of Object.keys(state.last)) if (!live.has(u)) delete state.last[u];

// 2) Gecenin dilimi: hiç okunmamışlar önce, sonra en eskiler.
const size = store.listing ? wanted.length : Math.min(UNREAD ? wanted.filter((m) => !state.last[m.url]).length : Math.ceil(wanted.length / CYCLE_NIGHTS), Math.floor((MAX_HOURS * 3600) / (delay / 1000 + 1)), LIMIT);
const only = DRY && opt("only") ? new RegExp(opt("only")) : null; // denemede yalnızca bu adresler
const slice = wanted.filter((m) => !only || only.test(m.url)).sort((a, b) => (state.last[a.url] ?? 0) - (state.last[b.url] ?? 0) || (rank.get(b.perfume_id) ?? 0) - (rank.get(a.perfume_id) ?? 0)).slice(0, size);
let batch = [];
async function flush() {
  if (!batch.length) return;
  const rows = [...new Map(batch.map((x) => [x.external_id, x])).values()];
  if (WRITE) await db("POST", "store_offers?on_conflict=store_id,external_id", rows, "resolution=merge-duplicates,return=minimal");
  written += rows.length; batch = [];
}
const sample = [];
let notPerfume = 0, unproven = 0, empty = 0, renamed = 0, gone = 0, sold = 0, sized = 0;
for (const m of stopped ? [] : slice) {
  const r = store.listing ? { status: 200 } : await fetcher.get(m.url, delay);
  pages++;
  if (block(r, "ürün sayfası")) break;
  state.last[m.url] = Date.now();
  if (r.status === 404 || r.status === 410) { gone++; if (WRITE) await db("PATCH", `store_offers?store_id=eq.${storeId}&product_url=eq.${encodeURIComponent(m.url)}`, { in_stock: false }, "return=minimal"); continue; }
  if (r.status !== 200) { errors.push(`ürün sayfası: HTTP ${r.status}`); if (errors.length >= 10) { stopped = true; break; } continue; }
  const rows = store.listing ? listed.get(m.url).rows : store.parse(r.text, m.url);
  if (rows === null) { notPerfume++; continue; }
  if (!rows.length) { empty++; continue; }
  let page = m;
  if (store.checkTitle && (notPerfumeTitle(rows[0].title_raw) || !titleAgrees(perfumeOf(m.perfume_id), rows[0].title_raw))) {
    // Adres eski ya da numara başka ülkede başka ürün: sayfanın kendi başlığıyla yeniden eşleştirilir, olmazsa fiyat yazılmaz.
    renamed++;
    page = matchEuName(index, store, rows[0].title_raw);
    if (DRY) sample.push(`BAŞLIK FARKLI: ${rows[0].title_raw} ≠ ${textOf(m.perfume_id)}, yerine ${page.perfume_id ? textOf(page.perfume_id) : "-"}`);
    if (!page.perfume_id || !titleAgrees(perfumeOf(page.perfume_id), rows[0].title_raw)) continue;
  }
  const department = rows.department ?? store.department?.(m.url);
  if (page.untyped) { const t = matchEuName(index, store, rows[0].title_raw); if (t.perfume_id && !t.untyped) page = t; } // türü başlık söyler: "Esencia pour Homme EDT"
  if (DRY && (m.untyped || m.needsSex)) sample.push(`BÖLÜM: ${department ?? "-"} | ${rows[0].title_raw} → ${textOf(page.perfume_id)}${departmentAgrees(m, department) && departmentAgrees(page, department) ? "" : " ALINMADI"}`);
  if (!departmentAgrees(m, department) || !departmentAgrees(page, department)) { unproven++; continue; }
  const matched = store.rowName && !store.listing ? rows.flatMap((x) => { const own = matchEuName(index, store, store.rowName(x, m.url)); return own.perfume_id && departmentAgrees(own, department) && (!own.untyped || bottleSize(x.size_ml)) ? [{ x, own }] : []; }) : rows.filter((x) => !page.untyped || bottleSize(x.size_ml)).map((x) => ({ x, own: page }));
  okRows += rows.length; sold += rows.filter((x) => !x.in_stock).length; sized += rows.filter((x) => x.size_ml).length;
  const now = new Date().toISOString();
  batch.push(...matched.map(({ x, own }) => ({ store_id: storeId, country_code: store.country, ...x, last_seen_at: now, price_updated_at: now, perfume_id: own.perfume_id, match_method: own.match_method, match_score: own.match_score })));
  if (DRY && opt("samples")) sample.push(...matched.map(({ x, own }) => `${x.title_raw} | ${x.size_ml} ml | ${x.price} ${x.currency} | ${x.in_stock ? "var" : "yok"} → ${textOf(own.perfume_id)}`));
  if (batch.length >= FLUSH_EVERY) { await flush(); save(); }
}
await flush();
if (!DRY || !opt("limit")) save();
if (pages >= 20 && empty > pages / 2) errors.push(`${empty}/${pages} sayfada fiyat okunamadı: sayfa yapısı değişmiş olabilir`);
if (runId) await db("PATCH", `store_feed_runs?id=eq.${runId}`, { finished_at: new Date().toISOString(), urls_seen: pages, rows_ok: okRows, rows_matched: written, error: errors.length ? errors.join(" | ").slice(0, 1000) : null }, "return=minimal");
log(`${store.name} ${store.country}: okunan sayfa ${pages}/${slice.length}, fiyat satırı ${okRows} (ml'li ${sized}, tükenmiş ${sold}), ${WRITE ? "yazılan" : "yazılacak"} ${written}; parfüm değil ${notPerfume}, fiyatsız ${empty}, başlığı başka ürün ${renamed}, bölümü tutmayan ${unproven}, kalkmış ${gone}; istek ${fetcher.requests}; ${UA}`);
if (sample.length) log("Örnek:\n  " + sample.slice(0, Number(opt("samples"))).join("\n  "));
if (DRY && opt("near")) { // eşleştirme denetimi: rastgele eşleşenler ve elenenler
  const pick = (a, n) => [...a].sort((x, y) => (x.url < y.url ? -1 : 1)).filter((_, i, all) => i % Math.max(1, Math.floor(all.length / n)) === 0).slice(0, n);
  const n = Number(opt("near"));
  log("Yakın eşleşenler:\n  " + pick(wanted.filter((m) => m.match_method !== "exact"), n).map((m) => `${m.slug} → ${textOf(m.perfume_id)} (${m.match_score})`).join("\n  "));
  log("Kesin eşleşenler:\n  " + pick(wanted.filter((m) => m.match_method === "exact"), n / 2).map((m) => `${m.slug} → ${textOf(m.perfume_id)}`).join("\n  "));
  log("Elenen parfümler:\n  " + pick(matches.filter((m) => m.slug && !m.perfume_id), n).map((m) => `${m.slug}: ${m.reason}`).join("\n  "));
}
if (errors.length) log("Hatalar:\n  " + errors.join("\n  "));
if (stopped) process.exit(1);
