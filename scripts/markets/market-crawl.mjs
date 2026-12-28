#!/usr/bin/env node
// KAPALI: gece işi yok, hiçbir yerden çağrılmıyor. Brave şartları (3.b.i-ii) türetilmiş "var/yok" bilgisinin saklanıp saklanamayacağını açıkça yazmıyor; yazılı izin gelmeden açılmaz.
// Bilinen eksik: tek aramada dört site Trendyol ağırlıklı dönüyor, "bulunamadı" güvenilir değil; eksik mağaza ayrıca aranmalı. "1" / "One" yazımı da eklenmeli.
// Trendyol, Hepsiburada, Amazon Türkiye ve n11 hangi parfümü satıyor? Bu siteler tarayıcımızı geri çevirdiği (403) ya da şartları izin vermediği için
// onlara hiç istek atılmaz. Her parfüm için Brave Search API'ye tek arama yapılır ve o mağazada ürün sayfası çıkıp çıkmadığına bakılır.
// Brave'in şartları (3.b.i) sonuçların saklanmasını yasaklar: adres, başlık ve fiyat saklanmaz; yalnızca "bu parfüm şu mağazada görüldü mü" tutulur.
//   node scripts/markets/market-crawl.mjs --limit 25            # arar, sıra dosyasını günceller, veritabanına yazmaz
//   node scripts/markets/market-crawl.mjs --limit 25 --write-db # farkları store_offers'a da yazar
// Sitede kural: bu dört mağaza yalnızca store_offers'ta in_stock satırı olan parfümde görünür (site: src/lib/search-stores.ts MARKET_STORES).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MARKETS, isTricky, marketHits, marketIndex, marketQuery } from "./market-match.mjs";

const RECHECK_DAYS = 120, DELAY_MS = 350, PAGE = 1000, SEEN_DAYS = 90;
/** stores tablosundaki ad ve mağazanın kendi arama adresi. */
export const MARKET_STORES = {
  trendyol: { name: "Trendyol", search: "https://www.trendyol.com/sr?q=" },
  hepsiburada: { name: "Hepsiburada", search: "https://www.hepsiburada.com/ara?q=" },
  amazon: { name: "Amazon Türkiye", search: "https://www.amazon.com.tr/s?k=" },
  n11: { name: "n11", search: "https://www.n11.com/arama?q=" },
};
const SOURCES = Object.keys(MARKETS), letter = (s) => s[0]; // t, h, a, n
/** Satır, pazaryeri taramasından geldiğini adının sonundaki bu işaretle belli eder. */
export const MARKET_MARK = " · pazaryeri";
/** Kendi mağazası olan markalar (sitede pazaryerleri hiç görünmez). */
const OWN_STORE = new Set(["zara", "massimo-dutti", "vakko"]);

const fresh = (state, id, now) => state[id]?.at && now - state[id].at < RECHECK_DAYS * 864e5;
/** Bakılacaklar: hiç bakılmamış (öncelikli grup, sonra popüler) → süresi dolmuş (en eski önce). */
export function pickNext(list, state, limit, now = Date.now()) {
  const never = list.filter((p) => !state[p.id]?.at && (state[p.id]?.s ?? "").length < SOURCES.length).sort((a, b) => a.priority - b.priority || b.score - a.score || a.id - b.id);
  const old = list.filter((p) => state[p.id]?.at && !fresh(state, p.id, now)).sort((a, b) => state[a.id].at - state[b.id].at);
  return [...never, ...old].slice(0, limit);
}
/** Sitede görünmesi gereken (parfüm, mağaza) çiftleri. Bakılmamış parfümde, Türkiye'de satıldığı bilinenlere yalnızca Trendyol verilir (sure: false). */
export function desiredRows(list, state, storeIds) {
  const out = new Map();
  for (const p of list) {
    const st = state[p.id];
    for (const s of SOURCES) {
      const sure = Boolean(st?.s.includes(letter(s)));
      if (storeIds[s] && (sure || (s === "trendyol" && !st?.at && p.guess))) out.set(`${p.id}:${storeIds[s]}`, { p, source: s, sure });
    }
  }
  return out;
}

async function main() {
  const args = process.argv.slice(2), opt = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : null; };
  const WRITE = args.includes("--write-db"), LIMIT = Number(opt("limit") ?? 0), log = console.log;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY, brave = process.env.BRAVE_API_KEY;
  if (!base || !key || (LIMIT && !brave)) throw new Error("Secret eksik.");
  const db = async (method, path, body, prefer) => {
    if (method !== "GET" && !WRITE) throw new Error("Denemede yazma yapılmaz.");
    const res = await fetch(`${base}/rest/v1/${path}`, { method, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(prefer && { Prefer: prefer }) }, body: body && JSON.stringify(body) });
    if (!res.ok) throw new Error(`${method} ${path.split("?")[0]}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    return method === "GET" ? res.json() : null;
  };
  const all = async (table, query) => { const out = []; for (let last = 0; ; ) { const p = await db("GET", `${table}?${query}&id=gt.${last}&order=id&limit=${PAGE}`); out.push(...p); if (p.length < PAGE) return out; last = p.at(-1).id; } };

  const FILE = join(dirname(fileURLToPath(import.meta.url)), "state", "checks.json"), SEED = join(dirname(fileURLToPath(import.meta.url)), "seed.json");
  const read = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {});
  // seed.json: ilk toplu bakışın sonucu (parfüm numarası → [gün, mağaza harfleri]). Sıra dosyası kaybolursa oradan devam edilir.
  const state = Object.fromEntries(Object.entries(read(SEED)).map(([id, [day, s]]) => [id, { at: day * 864e5, s }]));
  Object.assign(state, read(FILE));
  const save = () => { mkdirSync(dirname(FILE), { recursive: true }); writeFileSync(FILE, JSON.stringify(state)); };

  const niche = new Set(JSON.parse(readFileSync(new URL("../brands/niche-brands.json", import.meta.url), "utf8")));
  const perfumes = await all("perfumes", "select=id,name,search_text,gender,popularity_composite,search_count,brands(slug,name,is_coded)");
  const stores = await db("GET", "stores?select=id,name,store_countries!inner(country_code,active)&store_countries.country_code=eq.TR&store_countries.active=is.true");
  const storeIds = Object.fromEntries(SOURCES.map((s) => [s, stores.find((x) => x.name === MARKET_STORES[s].name)?.id]));
  const others = stores.map((s) => s.id).filter((id) => !Object.values(storeIds).includes(id));
  const since = new Date(Date.now() - SEEN_DAYS * 864e5).toISOString();
  const seen = new Set((await all("store_offers", `select=id,perfume_id&store_id=in.(${others})&perfume_id=not.is.null&last_seen_at=gte.${since}`)).map((r) => r.perfume_id));
  const list = perfumes.filter((p) => !niche.has(p.brands.slug) && !OWN_STORE.has(p.brands.slug)).map((p) => {
    const guess = seen.has(p.id) || p.brands.is_coded, score = (p.search_count ?? 0) * 1e6 + (p.popularity_composite ?? 0);
    return { id: p.id, guess, score, seen: seen.has(p.id), coded: p.brands.is_coded, priority: guess ? 0 : 1, name: p.name.toLowerCase().startsWith(p.brands.name.toLowerCase()) ? p.name : `${p.brands.name} ${p.name}` };
  });
  const inScope = new Set(list.map((p) => p.id)), index = marketIndex(perfumes);

  // Veritabanındaki kesin satırlar, sıra dosyasında yoksa kanıt sayılır (dosya kaybolunca mağazalar bir anda silinmesin).
  const ids = SOURCES.map((s) => storeIds[s]).filter(Boolean);
  const rows = await all("store_offers", `select=id,perfume_id,store_id,in_stock,match_method&store_id=in.(${ids})`);
  for (const r of rows) if (r.in_stock && r.match_method === "exact" && !state[r.perfume_id]) (state[r.perfume_id] = { s: "" }).s += letter(SOURCES.find((s) => storeIds[s] === r.store_id));

  // Eşleştirme kuralı sıkılaşınca bir kez: karışması kolay adların eski sonucu silinir, yeniden aranır.
  if (args.includes("--recheck-tricky")) for (const id of Object.keys(state)) if (isTricky(index, Number(id))) delete state[id];
  let done = 0, stopped = null;
  const SAMPLES = Number(opt("samples") ?? 0), samples = [], nameOf = new Map(list.map((p) => [p.id, p.name])); // eşleştirme denetimi, yalnızca elle denemede
  for (const p of pickNext(list, state, LIMIT)) {
    if (done) await new Promise((r) => setTimeout(r, DELAY_MS));
    const res = await fetch(`https://api.search.brave.com/res/v1/web/search?${new URLSearchParams({ q: marketQuery(p.name), country: "TR", count: "20" })}`, { headers: { Accept: "application/json", "X-Subscription-Token": brave } });
    if (!res.ok) { stopped = `arama servisi HTTP ${res.status}`; break; }
    const hits = ((await res.json()).web?.results ?? []).flatMap((r) => marketHits(index, r).map((h) => ({ ...h, r })));
    if (SAMPLES && done % 5 === 0) for (const h of hits.slice(0, 2)) if (samples.length < SAMPLES) samples.push(`${decodeURIComponent(new URL(h.r.url).pathname).slice(0, 90)} → ${nameOf.get(h.id)}`);
    const mine = new Set(hits.filter((h) => h.id === p.id).map((h) => letter(h.source)));
    state[p.id] = { at: Date.now(), s: [...mine].join("") };
    // Aynı sonuçlarda görülen başka parfümler: yalnızca "var" bilgisi eklenir, "yok" sayılmaz.
    for (const h of hits) if (h.id !== p.id && inScope.has(h.id)) { const o = (state[h.id] ??= { s: "" }); if (!o.s.includes(letter(h.source))) o.s += letter(h.source); }
    if (++done % 25 === 0) save();
  }
  save();

  const want = desiredRows(list, state, WRITE ? storeIds : { ...storeIds, n11: storeIds.n11 ?? -1 });
  const have = new Map(rows.map((r) => [`${r.perfume_id}:${r.store_id}`, r]));
  const add = [...want].filter(([k, w]) => !have.get(k)?.in_stock || have.get(k).match_method !== (w.sure ? "exact" : "fuzzy"));
  const drop = rows.filter((r) => r.in_stock && !want.has(`${r.perfume_id}:${r.store_id}`));
  if (WRITE) {
    const now = new Date().toISOString();
    const batch = add.map(([, { p, source, sure }]) => ({ store_id: storeIds[source], perfume_id: p.id, external_id: `p${p.id}`, country_code: "TR", product_url: MARKET_STORES[source].search + encodeURIComponent(p.name), title_raw: p.name + MARKET_MARK, in_stock: true, last_seen_at: now, match_method: sure ? "exact" : "fuzzy" }));
    for (let i = 0; i < batch.length; i += 200) await db("POST", "store_offers?on_conflict=store_id,external_id", batch.slice(i, i + 200), "resolution=merge-duplicates,return=minimal");
    for (let i = 0; i < drop.length; i += 100) await db("PATCH", `store_offers?id=in.(${drop.slice(i, i + 100).map((r) => r.id)})`, { in_stock: false, last_seen_at: now }, "return=minimal");
  }
  const checked = list.filter((p) => state[p.id]?.at), per = (xs) => SOURCES.map((s) => `${MARKET_STORES[s].name} ${xs.filter((p) => state[p.id].s.includes(letter(s))).length}`).join(", ");
  log(`${done} arama${stopped ? ` (${stopped}, durdu)` : ""}; bakılan ${checked.length}/${list.length} parfüm, hiçbirinde bulunmayan ${checked.filter((p) => !state[p.id].s).length}`);
  for (const [t, f] of [["Türkiye'de görülen", (p) => p.seen], ["görülmeyen", (p) => !p.seen && !p.coded], ["kodlu", (p) => p.coded]]) log(`  bakılan ${t} ${checked.filter(f).length}: ${per(checked.filter(f))}`);
  log(`Sitede görünecek: ${SOURCES.map((s) => `${MARKET_STORES[s].name} ${[...want.values()].filter((w) => w.source === s && w.sure).length} kesin${s === "trendyol" ? ` + ${[...want.values()].filter((w) => !w.sure).length} tahmini` : ""}`).join(", ")}; ${WRITE ? "yazılan" : "yazılacak"} ${add.length}, kapanan ${drop.length}`);
  if (samples.length) log("Örnek:\n  " + samples.join("\n  "));
  if (args.includes("--print-seed")) log("SEED " + JSON.stringify(Object.fromEntries(Object.entries(state).map(([id, v]) => [id, [v.at ? Math.floor(v.at / 864e5) : 0, v.s]]))));
  if (stopped && !done) process.exit(1);
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exit(1); });
