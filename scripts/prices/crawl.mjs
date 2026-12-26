#!/usr/bin/env node
// Dekantçılardan fiyat/stok toplayıcı. Varsayılan: yalnızca yerel JSON çıktısı; veritabanına yazma KAPALI (--write-db ile açılır).
//
// Kullanım:
//   node scripts/prices/crawl.mjs --limit 5                  # küçük deneme: mağaza başına en fazla 5 ürün sayfası
//   node scripts/prices/crawl.mjs --count-only              # yalnızca sitemap'lerden gerçek ürün sayısı
//   node scripts/prices/crawl.mjs --store "Dekant Parfüm"    # tek mağaza
//   node scripts/prices/crawl.mjs --write-db                 # sonuçları store_offers'a yazar (SUPABASE_SERVICE_ROLE_KEY gerekir)
//   node scripts/prices/crawl.mjs --nightly --dry-run       # gece dilimini planla: liste + süre tahmini, hiç istek atmaz
//   node scripts/prices/crawl.mjs --nightly --write-db       # gece işi: kayıtlı eşleşme listesinden bir dilim (en eski çekilen önce)
// Gece modu: sitemap taranmaz; kayıtlı eşleşme listesi (out/matched-urls-<id>.json) kullanılır, haftada bir yenilenir
// (node crawl.mjs --count-only && node match-urls.mjs). Dilim = bütçe saati / bekleme (varsayılan 5,5 saat, 6 saatlik iş sınırı altında).
// Sıra durumu: state/crawl-state.json (URL → son çekilme zamanı). Hiç çekilmemiş (yeni eşleşen) URL'ler sıranın başındadır.
// Kurallar: önce robots.txt; User-agent kuralları ve Crawl-delay; aynı anda tek istek; 403/429'da o mağaza durur.
import { mkdirSync, writeFileSync, existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Fetcher, CACHE_DIR, OUT_DIR, UA, buildIndex, looksLikeProductUrl, matchSlug, buildSlugIndex, matchTitle, resolveExtraits, parseProductPage, parseRobots, parseSitemap, slugOfUrl } from "./lib.mjs";
import { STORES } from "./stores.mjs";

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const LIMIT = Number(opt("limit", "0")) || Infinity;          // mağaza başına ürün sayfası sayısı
const MAX_SITEMAPS = Number(opt("max-sitemaps", "60"));         // mağaza başına en fazla kaç sitemap dosyası
const ONLY = opt("store", null);
const WRITE_DB = flag("write-db");
const MIN_DELAY_DEFAULT = 5;
const NIGHTLY = flag("nightly");
const DRY = flag("dry-run");
// Gece dilimi bütçesi: yalnızca sayfa çekme süresi. Sitemap yenileme (~25 dk) ve kaydetme ayrıca; işin 350 dk sınırının altında kalsın diye 4,5 saat.
const BUDGET_H = Number(opt("budget-hours", "4.5"));
const RESPONSE_OVERHEAD_SEC = 1; // ölçülen: bekleme + ~0,9 sn yanıt süresi
const FLUSH_EVERY = 25; // her 25 sayfada bir veritabanına yaz (iş kesilse de toplanan kalsın)
const MATCH_MAX_AGE_DAYS = 7; // eşleşme listesi (sitemap) haftada bir yenilenir
const STATE_FILE = join(dirname(fileURLToPath(import.meta.url)), "state", "crawl-state.json");
const loadState = () => (existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : {});
const saveState = (st) => { mkdirSync(dirname(STATE_FILE), { recursive: true }); writeFileSync(STATE_FILE, JSON.stringify(st)); };

/** Bir mağazanın gece dilimi: hiç çekilmemişler önce (listedeki sırayla), sonra en eski çekilenler. */
function planSlice(matchedUrls, last, delaySec) {
  const uniq = [...new Set(matchedUrls)];
  const size = Math.min(uniq.length, Math.max(1, Math.floor((BUDGET_H * 3600) / (delaySec + RESPONSE_OVERHEAD_SEC))));
  const ordered = uniq.map((u, i) => ({ u, i, t: last[u] ? Date.parse(last[u]) : -1 })).sort((a, b) => a.t - b.t || a.i - b.i);
  return { total: uniq.length, size, nights: Math.ceil(uniq.length / size), urls: ordered.slice(0, size).map((x) => x.u), fresh: ordered.slice(0, size).filter((x) => x.t < 0).length };
}

/** İstek atmadan bekleme süresi: önbellekteki robots.txt Crawl-delay'i, yoksa mağazanın alt sınırı. */
function offlineDelaySec(store) {
  const f = fetcher.cachePath(`${store.origin}/robots.txt`);
  let d = 0;
  if (existsSync(f)) d = parseRobots(JSON.parse(readFileSync(f, "utf8")).text).crawlDelaySec ?? 0;
  return Math.max(d, store.minDelaySec ?? 0, MIN_DELAY_DEFAULT);
}

const log = (...a) => console.log(...a);
const fetcher = new Fetcher({ useCache: !flag("no-cache") });

async function loadPerfumeIndex() {
  const file = join(CACHE_DIR, "perfumes.json");
  if (existsSync(file)) {
    const c = JSON.parse(readFileSync(file, "utf8"));
    if (Date.now() - c.at < 24 * 3600e3 && c.rows[0]?.brands !== undefined && c.rows[0]?.gender !== undefined) return buildIndex(c.rows); // eski biçimde marka ya da cinsiyet yoksa yenile
  }
  // Parfüm listesi her çalıştırmada Supabase'den okunur (depoda tutulmaz). Okuma anahtarı: publishable varsa o, yoksa service role.
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) { log("! Eşleştirme için NEXT_PUBLIC_SUPABASE_URL ve bir Supabase anahtarı gerekir; eşleştirme atlandı."); return []; }
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const res = await fetch(`${base}/rest/v1/perfumes?select=id,search_text,gender,brands(name)&order=id`, { headers: { apikey: key, Authorization: `Bearer ${key}`, Range: `${from}-${from + 999}` } });
    if (!res.ok) { log("! Parfüm listesi okunamadı:", res.status); return []; }
    const page = await res.json();
    rows.push(...page);
    if (page.length < 1000) break;
  }
  writeFileSync(file, JSON.stringify({ at: Date.now(), rows }));
  return buildIndex(rows);
}

/** Kayıtlı eşleşme listesini bugünkü kurallarla yeniden eşleştirir; kural düzeltmesi haftalık yenilemeyi beklemez. Parfüm listesi yoksa kayıtlı eşleşme kalır. */
function refreshMatches(list) {
  const file = join(CACHE_DIR, "perfumes.json");
  if (!existsSync(file)) return list;
  const slugIndex = buildSlugIndex(JSON.parse(readFileSync(file, "utf8")).rows);
  if (!slugIndex.length) return list;
  const out = resolveExtraits(list.map((m) => ({ ...m, ...matchSlug(slugIndex, slugOfUrl(m.url)) })));
  const kept = out.filter((m) => m.perfume_id);
  log(`  eşleşme listesi güncellendi: ${out.filter((m, i) => m.perfume_id && m.perfume_id !== list[i].perfume_id).length} URL başka parfüme geçti, ${out.length - kept.length} URL çıkarıldı`);
  return kept;
}

async function crawlStore(store, index) {
  const rep = { store: store.name, store_id: store.id, origin: store.origin, startedAt: new Date().toISOString(), errors: [], rows: [], pagesFetched: 0, stopped: null };
  const floor = Math.max(store.minDelaySec ?? 0, MIN_DELAY_DEFAULT);
  if (dbw) await dbw.openRun(rep);
  let nightlyUrls = null, nightlyList = null;
  const nightlyState = NIGHTLY ? loadState() : null;
  if (NIGHTLY) {
    const mf = join(OUT_DIR, `matched-urls-${store.id}.json`);
    if (!existsSync(mf)) { rep.errors.push("kayıtlı eşleşme listesi yok: node crawl.mjs --count-only && node match-urls.mjs"); return rep; }
    const ageDays = (Date.now() - statSync(mf).mtimeMs) / 86_400_000;
    if (ageDays > MATCH_MAX_AGE_DAYS) { rep.errors.push(`eşleşme listesi ${Math.floor(ageDays)} günlük (>${MATCH_MAX_AGE_DAYS}); önce sitemap yenilenmeli`); return rep; }
    nightlyList = refreshMatches(JSON.parse(readFileSync(mf, "utf8")).matched);
    nightlyUrls = nightlyList.map((m) => m.url);
  }
  if (NIGHTLY && DRY) { // hiç ağ isteği yok
    const delay = offlineDelaySec(store);
    const plan = planSlice(nightlyUrls, nightlyState[store.id] ?? {}, delay);
    Object.assign(rep, { dryRun: true, delaySec: delay, matchedTotal: plan.total, sliceSize: plan.size, fullCycleNights: plan.nights, sliceNeverCrawled: plan.fresh, estimatedHours: Math.round((plan.size * (delay + RESPONSE_OVERHEAD_SEC)) / 360) / 10, slicePreview: plan.urls.slice(0, 5) });
    log(`  eşleşen ${plan.total} URL; bekleme ${delay} sn → gece dilimi ${plan.size} URL (~${rep.estimatedHours} saat), tam tur ${plan.nights} gece; dilimde ${plan.fresh} hiç çekilmemiş`);
    log("  dilimin ilk 5 URL'si:\n    " + plan.urls.slice(0, 5).join("\n    "));
    return rep;
  }

  // 1) robots.txt
  const rob = await fetcher.get(`${store.origin}/robots.txt`, floor * 1000);
  if ([403, 429].includes(rob.status)) { rep.stopped = `robots.txt ${rob.status}`; rep.errors.push(rep.stopped); return rep; }
  const robots = rob.status === 200 ? parseRobots(rob.text) : parseRobots("");
  const delaySec = Math.max(robots.crawlDelaySec ?? 0, floor);
  Object.assign(rep, { robotsStatus: rob.status, robotsGroup: robots.groupUsed, robotsDisallowRules: robots.disallowCount, robotsCrawlDelaySec: robots.crawlDelaySec, delaySec });
  log(`  robots.txt: HTTP ${rob.status}, grup=${robots.groupUsed}, disallow=${robots.disallowCount}, Crawl-delay=${robots.crawlDelaySec ?? "yok"} → kullanılan gecikme ${delaySec} sn`);
  const delayMs = delaySec * 1000;

  // 2) Sitemap: yalnızca ürün sayfaları
  const queue = NIGHTLY ? [] : (robots.sitemaps.length ? robots.sitemaps : [`${store.origin}/sitemap.xml`]).slice();
  const seenMaps = new Set();
  const productUrls = [];
  let mapsFetched = 0;
  const priority = (u) => (/product|urun|ürün|catalog/i.test(u) ? 0 : 1);
  while (queue.length && mapsFetched < MAX_SITEMAPS) {
    queue.sort((a, b) => priority(a) - priority(b));
    const url = queue.shift();
    if (seenMaps.has(url)) continue;
    seenMaps.add(url);
    if (!robots.allowed(url)) { rep.errors.push(`sitemap robots'ta yasak: ${url}`); continue; }
    const r = await fetcher.get(url, delayMs);
    mapsFetched++;
    if ([403, 429].includes(r.status)) { rep.stopped = `sitemap ${r.status}`; rep.errors.push(`${url}: HTTP ${r.status}, mağaza durduruldu`); break; }
    if (r.status !== 200) { rep.errors.push(`${url}: HTTP ${r.status}`); continue; }
    const sm = parseSitemap(r.text);
    if (sm.isIndex) { queue.push(...sm.locs.filter((l) => !seenMaps.has(l))); }
    else productUrls.push(...sm.locs.filter((l) => looksLikeProductUrl(l) && robots.allowed(l)));
  }
  mkdirSync(OUT_DIR, { recursive: true });
  if (!NIGHTLY) writeFileSync(join(OUT_DIR, `sitemap-urls-${store.id}.json`), JSON.stringify({ store: store.name, at: new Date().toISOString(), complete: queue.length === 0 && !rep.stopped, urls: productUrls }));
  rep.sitemapFilesFetched = mapsFetched;
  rep.sitemapFilesKnownUnfetched = Math.max(0, queue.length);
  rep.productUrlsInFetchedSitemaps = productUrls.length;
  // Tam sitemap'in tamamı çekilmediyse ürün sayısını çekilen dosya başına ortalamadan tahmin et.
  const productMaps = [...seenMaps].filter((u) => !/index/i.test(u)).length || 1;
  rep.productUrlsEstimated = queue.length ? Math.round(productUrls.length + (productUrls.length / productMaps) * queue.filter((u) => priority(u) === 0).length) : productUrls.length;
  log(`  sitemap: ${mapsFetched} dosya çekildi, ürün sayfası ${productUrls.length}${queue.length ? ` (+${queue.length} dosya çekilmedi; tahmini toplam ${rep.productUrlsEstimated})` : ""}`);

  // 3) Ürün sayfaları (en fazla LIMIT)
  if (rep.stopped) return rep;
  let candidates = productUrls;
  let slugMatch = new Map(); // sayfa URL'si → slug eşleşmesi (başlıktan eşleştirmeden daha güvenli: Absolu/Intense ayrımı)
  if (NIGHTLY || flag("matched-only")) { // yalnızca sitedeki parfümlerle slug'dan eşleşen URL'ler (match-urls.mjs çıktısı)
    const f = join(OUT_DIR, `matched-urls-${store.id}.json`);
    if (!existsSync(f)) { rep.errors.push(`${f} yok; önce match-urls.mjs çalıştırın`); return rep; }
    const list = nightlyList ?? JSON.parse(readFileSync(f, "utf8")).matched;
    slugMatch = new Map(list.map((m) => [m.url, m]));
    candidates = NIGHTLY ? nightlyUrls : productUrls.filter((u) => slugMatch.has(u));
  }
  rep.urlsToCrawl = candidates.length;
  let pick = flag("count-only") ? [] : candidates.slice(0, LIMIT);
  if (NIGHTLY) {
    const plan = planSlice(candidates, nightlyState[store.id] ?? {}, delaySec);
    pick = plan.urls.slice(0, LIMIT);
    log(`  gece dilimi: ${pick.length}/${plan.total} URL (hiç çekilmemiş ${plan.fresh}), tam tur ${plan.nights} gece`);
  }
  for (const url of pick) {
    const r = await fetcher.get(url, delayMs);
    rep.pagesFetched++;
    if ([403, 429].includes(r.status)) { rep.stopped = `${r.status}`; rep.errors.push(`${url}: HTTP ${r.status}, mağaza durduruldu`); break; }
    if (NIGHTLY && !r.fromCache) { // denenen her URL (hata olsa da) sıranın sonuna gider; böylece bozuk sayfa her gece başa dönmez
      (nightlyState[store.id] ??= {})[url] = new Date().toISOString();
      saveState(nightlyState);
    }
    if (r.status !== 200) { rep.errors.push(`${url}: HTTP ${r.status}`); continue; }
    const parsed = parseProductPage(r.text, url);
    if (!parsed.length) { rep.errors.push(`${url}: fiyat/ürün verisi bulunamadı (JSON-LD ve meta yok)`); continue; }
    const sm = slugMatch.get(url);
    for (const row of parsed) {
      const m = sm ? { perfume_id: sm.perfume_id, match_method: sm.match_method, match_score: sm.match_score }
        : index.length ? matchTitle(index, row.title_raw) : { perfume_id: null, match_method: null, match_score: null };
      const now = new Date().toISOString();
      rep.rows.push({ store_id: store.id, country_code: store.country, ...row, last_seen_at: now, price_updated_at: row.price !== null ? now : null, ...m });
    }
    if (dbw && rep.pagesFetched % FLUSH_EVERY === 0) await dbw.flush(rep);
  }
  rep.finishedAt = new Date().toISOString();
  return rep;
}

/** Veritabanı yazıcı: her mağaza için feed run kaydı işin başında açılır; satırlar parça parça upsert edilir; sonda kapatılır. */
function makeDbWriter() {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("--write-db için NEXT_PUBLIC_SUPABASE_URL ve SUPABASE_SERVICE_ROLE_KEY gerekir.");
  const h = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  const call = async (method, path, body, prefer) => {
    const res = await fetch(`${base}/rest/v1/${path}`, { method, headers: { ...h, ...(prefer ? { Prefer: prefer } : {}) }, body: body ? JSON.stringify(body) : undefined });
    if (!res.ok) throw new Error(`${method} ${path} başarısız: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
    return res;
  };
  const clean = (x) => { const y = { ...x }; delete y.source; delete y.sizes_ml; return y; };
  return {
    async openRun(rep) {
      const res = await call("POST", "store_feed_runs", { store_id: rep.store_id, started_at: rep.startedAt }, "return=representation");
      rep.runId = (await res.json())[0]?.id ?? null;
    },
    /** rep.rows içindeki henüz yazılmamış satırları upsert eder ve çalıştırma sayaçlarını günceller. */
    async flush(rep) {
      const fresh = rep.rows.slice(rep.flushed ?? 0);
      const byKey = new Map(); // aynı (store_id, external_id) bir istekte iki kez olamaz: sonuncusu kalır
      for (const x of fresh) byKey.set(`${x.store_id}|${x.external_id}`, clean(x));
      const rows = [...byKey.values()];
      for (let i = 0; i < rows.length; i += 200) await call("POST", "store_offers?on_conflict=store_id,external_id", rows.slice(i, i + 200), "resolution=merge-duplicates,return=minimal");
      rep.flushed = rep.rows.length;
      if (rep.runId) await call("PATCH", `store_feed_runs?id=eq.${rep.runId}`, { urls_seen: rep.pagesFetched, rows_ok: rep.rows.length, rows_matched: rep.rows.filter((x) => x.perfume_id).length }, "return=minimal");
    },
    async closeRun(rep) {
      await this.flush(rep);
      if (rep.runId) await call("PATCH", `store_feed_runs?id=eq.${rep.runId}`, { finished_at: new Date().toISOString(), error: rep.errors.length ? rep.errors.join(" | ").slice(0, 1000) : null }, "return=minimal");
    },
  };
}
const dbw = WRITE_DB && !DRY ? makeDbWriter() : null;

async function writeDb(reports) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("--write-db için NEXT_PUBLIC_SUPABASE_URL ve SUPABASE_SERVICE_ROLE_KEY gerekir.");
  const h = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=minimal" };
  const post = async (path, body, extra = {}) => {
    const res = await fetch(`${base}/rest/v1/${path}`, { method: "POST", headers: { ...h, ...extra }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(`${path} yazılamadı: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  };
  for (const r of reports) {
    // Aynı (store_id, external_id) bir istekte iki kez olamaz (ON CONFLICT aynı satıra ikinci kez dokunamaz): sonuncusu kalır.
    const byKey = new Map();
    for (const x of r.rows) {
      const y = { ...x }; delete y.source; delete y.sizes_ml; // ayıklama alanları DB'ye gitmez
      byKey.set(`${y.store_id}|${y.external_id}`, y);
    }
    const rows = [...byKey.values()];
    for (let i = 0; i < rows.length; i += 200) {
      await post("store_offers?on_conflict=store_id,external_id", rows.slice(i, i + 200), { Prefer: "resolution=merge-duplicates,return=minimal" });
    }
    await post("store_feed_runs", {
      store_id: r.store_id, started_at: r.startedAt, finished_at: r.finishedAt ?? new Date().toISOString(),
      urls_seen: r.pagesFetched, rows_ok: rows.length, rows_matched: rows.filter((x) => x.perfume_id).length,
      error: r.errors.length ? r.errors.join(" | ").slice(0, 1000) : null,
    });
  }
}

async function main() {
  if (opt("write-from", null)) { // kayıtlı bir çıktıyı veritabanına yaz (tarama yapmaz)
    const rep = JSON.parse(readFileSync(opt("write-from", null), "utf8")).reports;
    await writeDb(rep.filter((r) => r.store_id));
    log(`Yazıldı: ${rep.reduce((n, r) => n + r.rows.length, 0)} satır, ${rep.length} mağaza kaydı.`);
    return;
  }
  log(`UA: ${UA}`);
  log(`Mod: ${WRITE_DB ? "VERİTABANINA YAZMA AÇIK" : "yalnızca yerel JSON (veritabanı yazma kapalı)"}; mağaza başına en fazla ${LIMIT === Infinity ? "sınırsız" : LIMIT} ürün sayfası\n`);
  const index = NIGHTLY && DRY ? [] : await loadPerfumeIndex();
  log(`Eşleştirme dizini: ${index.length} parfüm\n`);
  const reports = [];
  for (const store of STORES.filter((s) => !ONLY || s.name === ONLY)) {
    log(`▶ ${store.name} (${store.origin})`);
    const rep = await crawlStore(store, index);
    if (dbw) await dbw.closeRun(rep); // kalan satırları yaz, çalıştırma kaydını kapat
    reports.push(rep);
    log(`  → ${rep.rows.length} satır, ${rep.errors.length} hata${rep.stopped ? `, DURDURULDU (${rep.stopped})` : ""}\n`);
  }
  mkdirSync(OUT_DIR, { recursive: true });
  const file = join(OUT_DIR, `${DRY ? "dryrun" : "prices"}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  writeFileSync(file, JSON.stringify({ ua: UA, generatedAt: new Date().toISOString(), reports }, null, 2));
  log(`Çıktı: ${file}`);
  if (dbw) log("Veritabanına yazıldı (parça parça).");
}

main().catch((e) => { console.error(e); process.exit(1); });
