#!/usr/bin/env node
// Zara ve Massimo Dutti parfümleri: ürün bağlantısı ve fiyat, haftada bir, yalnızca arama motorundan (Brave Search API).
// İki site de (Inditex) robotları engelliyor (robots.txt dahil 403); onlara hiç istek atılmaz, kimlik gizlenmez.
// Fiyat arama sonucundan geldiği için kesin değildir: title_raw sonuna APPROX_MARK konur, site "~" ile gösterir.
//   node scripts/zara/zara.mjs              # arar, eşleştirir, yalnızca sayıları yazar (veritabanı değişmez)
//   node scripts/zara/zara.mjs --write-db   # store_offers'a yazar
//   node scripts/zara/zara.mjs --add-store  # eksik mağaza satırını stores tablosuna bir kez ekler (elle çalışır)
import { buildSlugIndex, normalizeTr } from "../prices/lib.mjs";
import { matchBigStoreUrl } from "../prices/big-match.mjs";

/** Site karşılığı: src/lib/offers.ts APPROX_MARK. */
export const APPROX_MARK = " · arama";
const PAGE = 1000, DELAY_MS = 1100, COUNT = 20, MAX_PRICE_AGE_DAYS = 120;
// Sorgu × sayfa: Zara 30, Massimo Dutti 8 arama. Marka taraması (SEARCHES = 160) ile birlikte ayda 1.000'i aşmaz.
export const QUERIES = ["erkek parfüm edp 100 ml", "kadın parfüm edp 80 ml", "kadın parfüm edp 30 ml", "erkek parfüm edt 100 ml", "vibrant leather edp", "red temptation edp", "sunrise on the red sand dunes edp", "vanilla edp parfüm", "fashionably london energetically new york elegantly tokyo edp", "parfüm elixir intense edp"];
export const PAGES = 3;

/**
 * Massimo Dutti adresi: "/tr/black-evening-eau-de-parfum-100-ml-l01550682". Ürün numarası bütün ülkelerde aynıdır ve adı yazılmadan da
 * açılır; bu yüzden başka ülkenin sonucu da Türkiye bağlantısına çevrilir. Ad başlıktan değil adresten okunur (başlık bazen yalnızca "Massimodutti").
 */
export function massimoProduct(url) {
  let u; try { u = new URL(url); } catch { return null; }
  if (u.hostname !== "www.massimodutti.com") return null;
  const m = u.pathname.match(/^\/([a-z]{2})\/+(?:[a-z]{2}\/)?([^/]*?)-l(\d{8})\/?$/);
  if (!m || !/(^|-)(eau-de-(parfum|toilette|cologne)|parfum|perfume|edp|edt)(-|$)/.test(m[2]) || /(^|-)(candle|mum|diffuser|home|set|cream|soap|lotion|mist|refill)(-|$)/.test(m[2])) return null;
  const name = m[2].replace(/(^|-)\d+-?ml(?=-|$)/g, "$1").replace(/massimo-dutti-/, "").replace(/-{2,}/g, "-").replace(/^-|-$/g, "");
  return { id: m[3], turkey: m[1] === "tr", url: `https://www.massimodutti.com/tr/${m[2]}-l${m[3]}`, slug: `massimo-dutti-${name}`, title: `${name.replace(/-/g, " ").toLocaleUpperCase("en")}`, ml: Number(m[2].match(/(\d+)-?ml(?=-|$)/)?.[1]) || null };
}
/** Zara adresi yalnızca Türkiye sitesindense kullanılır; ad başlıktan okunur. */
function zaraProduct(url, title) {
  const id = zaraProductId(url), slug = id && !isSetUrl(url) && zaraSlug(title), t = plain(title);
  return slug ? { id, turkey: true, url: url.split(/[?#]/)[0], slug, title: t, ml: Number(t.match(/(\d+(?:[.,]\d+)?)\s*ml\b/i)?.[1]?.replace(",", ".")) || null } : null;
}
export const ZARA = { name: "Zara", brand: "zara", scope: "site:zara.com/tr/tr", queries: QUERIES, pages: PAGES, product: zaraProduct };
export const MASSIMO = { name: "Massimo Dutti", brand: "massimo-dutti", scope: "site:massimodutti.com", queries: ["tr parfüm eau de parfum 100 ml", "eau de parfum 100 ml", "massimo dutti perfume evening musk iris oud vanilla", "massimo dutti perfume neroli leather linen fig jasmine"], pages: 2, product: massimoProduct };
const SITES = [ZARA, MASSIMO];

const plain = (s) => String(s ?? "").replace(/<[^>]*>/g, "").replace(/&nbsp;|\u00a0/g, " ").replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'").replace(/\s+/g, " ").trim();

/** Türkiye sitesindeki ürün sayfasının numarası ("…-p20210721.html"); kategori, başka ülke ve başka site null. */
export function zaraProductId(url) {
  let u; try { u = new URL(url); } catch { return null; }
  if (u.hostname !== "www.zara.com" || !u.pathname.startsWith("/tr/")) return null;
  return u.pathname.match(/-p(\d{6,})\.html$/)?.[1] ?? null;
}

const number = (s) => { const n = Number(s.replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")); return n >= 50 && n <= 20000 ? n : null; };
/**
 * Metindeki satış fiyatı. "1.483,33 TL/100ml" birim fiyattır, sayılmaz. İki fiyat varsa ve ikincisi düşükse indirimli olan odur;
 * bunun dışında birden çok fiyat (başka boylar, başka ürünler) belirsizdir → null.
 */
export function priceFromText(text) {
  const all = [...plain(text).matchAll(/(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:TL|TRY|₺)(?!\s*\/)/gi)].map((m) => number(m[1])).filter(Boolean);
  const list = all.filter((p, i) => all.indexOf(p) === i);
  if (list.length === 1) return list[0];
  return list.length === 2 && list[1] < list[0] ? list[1] : null;
}

/** Arama sonucundaki fiyat: önce ürün verisi (yalnızca TL), yoksa açıklama metni. */
export function priceOf(r) {
  const offers = [r.product?.offers ?? []].flat().filter((o) => o?.priceCurrency === "TRY").map((o) => Number(o.price)).filter((p) => p >= 50 && p <= 20000);
  if (new Set(offers).size === 1) return offers[0];
  for (const t of [r.description, ...(r.extra_snippets ?? [])]) { const p = priceFromText(t); if (p) return p; }
  return null;
}

/** Adreste iki boy varsa settir ("…-100-ml--3-38-fl-oz--12-ml-…"); başlık kısaltıldığında oradan anlaşılmaz. */
export const isSetUrl = (url) => (new URL(url).pathname.match(/\d+-?ml(?=-)/g) ?? []).length > 1;

/** Ürün adı → eşleştirme adresi: boy, ons ve seri numarası atılır. Set, çoklu paket ve parfüm olmayan ürün null. */
export function zaraSlug(title) {
  const t = plain(title).replace(/\s*[|\-–]\s*ZARA\b.*$/i, "");
  if (/\+|\d\s*[x*]\s*\d|\bset\b/i.test(t) || !/\b(edp|edt|edc|parfum|parfüm|cologne|ml)\b/i.test(t)) return null;
  const s = normalizeTr(t.replace(/\(?\s*\d+(?:[.,]\d+)?\s*fl\.?\s*oz\.?\s*\)?/gi, " ").replace(/\d+(?:[.,]\d+)?\s*ml\b/gi, " ").replace(/\bolfactive\b|\bn[º°]?\s*\d{2}\b/gi, " "))
    .replace(/[^a-z0-9]+/g, " ").trim().replace(/^zara /, "").replace(/ /g, "-");
  return s && !/^a-/.test(s) ? `zara-${s}` : null; // "A Night" ≠ "Night": eşleştirici "a"yı önemsemez
}

/** Arama sonuçları → ürün başına tek satır. Aynı ürün farklı fiyatla gelirse en yeni tarihli sonuç; tarih ayırmıyorsa fiyat yazılmaz. */
export function toRows(results, index, now = Date.now(), site = ZARA) {
  const products = new Map();
  for (const r of results) {
    const x = site.product(r.url, r.title);
    if (!x) continue;
    const at = Date.parse(r.page_age ?? "") || 0;
    if (!products.has(x.id)) products.set(x.id, []);
    products.get(x.id).push({ ...x, at, price: !x.turkey || at && now - at > MAX_PRICE_AGE_DAYS * 864e5 ? null : priceOf(r) });
  }
  return [...products].flatMap(([id, list]) => {
    const first = list.find((x) => x.turkey) ?? list[0];
    const m = matchBigStoreUrl(index, `https://x.invalid/${first.slug}`, { inPerfumeCategory: true, title: first.title });
    if (!m.perfume_id) return [];
    const priced = list.filter((x) => x.price), newest = Math.max(0, ...priced.map((x) => x.at));
    const prices = new Set(priced.filter((x) => x.at === newest).map((x) => x.price));
    return [{ external_id: id, product_url: first.url, title_raw: first.title + APPROX_MARK, size_ml: first.ml, price: prices.size === 1 ? [...prices][0] : null, perfume_id: m.perfume_id, match_method: m.match_method, match_score: m.match_score }];
  });
}

async function search(scope, q, offset, key) {
  const params = new URLSearchParams({ q: `${scope} ${q}`, country: "TR", count: String(COUNT), offset: String(offset), extra_snippets: "true" });
  const res = await fetch(`https://api.search.brave.com/res/v1/web/search?${params}`, { headers: { Accept: "application/json", "X-Subscription-Token": key } });
  if (!res.ok) throw new Error(`arama servisi HTTP ${res.status}`);
  return (await res.json()).web?.results ?? [];
}

async function main() {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY, brave = process.env.BRAVE_API_KEY;
  if (!base || !key) throw new Error("Secret eksik.");
  const db = async (method, path, body, prefer) => {
    const res = await fetch(`${base}/rest/v1/${path}`, { method, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(prefer && { Prefer: prefer }) }, body: body && JSON.stringify(body) });
    if (!res.ok) throw new Error(`${method} ${path.split("?")[0]}: HTTP ${res.status}`);
    return method === "GET" ? res.json() : null;
  };
  const WRITE = process.argv.includes("--write-db"), ADD = process.argv.includes("--add-store");
  if (!ADD && !brave) throw new Error("BRAVE_API_KEY yok.");
  for (const site of SITES) {
    try { await runSite(site, { db, brave, WRITE, ADD }); } catch (e) { console.error(`${site.name}: ${e.message}`); process.exitCode = 1; } // biri takılırsa öbürü sürer
  }
}

async function runSite(site, { db, brave, WRITE, ADD }) {
  const store = (await db("GET", `stores?select=id&name=eq.${encodeURIComponent(site.name)}`))[0];
  if (ADD) {
    // Ülkeye bağlanmaz: yalnızca kendi markasının parfümlerinde, sitenin kuralıyla görünür (src/lib/search-stores.ts).
    if (!store) await db("POST", "stores", { name: site.name, logo_url: null, search_url_template: null, kind: "magaza" }, "return=minimal");
    return console.log(`${site.name}${store ? " zaten var." : " eklendi."}`);
  }
  if (WRITE && !store) return console.log(`${site.name} stores tablosunda yok, aranmadı.`);
  const perfumes = [];
  for (let off = 0; ; off += PAGE) {
    const page = await db("GET", `perfumes?select=id,search_text,gender,brands!inner(name)&brands.slug=eq.${site.brand}&order=id&limit=${PAGE}&offset=${off}`);
    perfumes.push(...page);
    if (page.length < PAGE) break;
  }
  const results = [];
  let searches = 0;
  try {
    for (const q of site.queries) for (let p = 0; p < site.pages; p++) {
      const got = await search(site.scope, q, p, brave);
      searches++; results.push(...got);
      await new Promise((r) => setTimeout(r, DELAY_MS));
      if (got.length < COUNT / 2) break; // sonuç bitti
    }
  } catch (e) { console.error(`${site.name}: ${e.message}`); process.exitCode = 1; } // okunanlar yine de yazılır
  const rows = toRows(results, buildSlugIndex(perfumes), Date.now(), site);
  const own = results.map((r) => ({ r, x: site.product(r.url, r.title) })).filter(({ x }) => x), old = (r) => (Date.now() - Date.parse(r.page_age)) / 864e5 >= MAX_PRICE_AGE_DAYS;
  const priced = own.filter(({ r, x }) => x.turkey && priceOf(r));
  console.log(`${site.name}: ${searches} arama, ${results.length} sonuç, ${new Set(own.map(({ x }) => x.id)).size} ürün; eşleşen ${rows.length} ürün (${new Set(rows.map((r) => r.perfume_id)).size} parfüm), fiyatlı ${rows.filter((r) => r.price).length}. Türkiye fiyatı okunan sonuç ${priced.length}, ${MAX_PRICE_AGE_DAYS} günden eski ${priced.filter(({ r }) => old(r)).length}`);
  if (!WRITE || !rows.length) return;
  const now = new Date().toISOString();
  await db("POST", "store_offers?on_conflict=store_id,external_id", rows.map((r) => ({ store_id: store.id, country_code: "TR", currency: r.price ? "TRY" : null, in_stock: true, last_seen_at: now, price_updated_at: r.price ? now : null, ...r })), "resolution=merge-duplicates,return=minimal");
  console.log(`${site.name}: ${rows.length} satır yazıldı.`);
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exit(1); });
