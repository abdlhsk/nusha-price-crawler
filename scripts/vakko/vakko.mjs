#!/usr/bin/env node
// Vakko parfümleri: vakko.com'un parfüm sayfasından ürün bağlantısı, fiyat ve stok. Günde iki istek (robots.txt + tek liste sayfası).
//   node scripts/vakko/vakko.mjs              # yalnızca okur, sayıları yazar
//   node scripts/vakko/vakko.mjs --write-db   # store_offers'a yazar
//   node scripts/vakko/vakko.mjs --add-store  # "Vakko" satırını stores tablosuna bir kez ekler (ülkeye bağlanmaz; sitenin kuralıyla görünür)
import { fileURLToPath } from "node:url";
import { UA, buildSlugIndex, matchSlug, parseRobots, sizeFromText } from "../prices/lib.mjs";

const ORIGIN = "https://www.vakko.com", LIST = `${ORIGIN}/kozmetik/parfum-c-30901`, DELAY_MS = 10_000;
/** Parfüm olmayanlar ve birden çok ürünlü setler (fiyatları tek şişeyle karşılaştırılamaz). */
const NOT_PERFUME = /(^|-)(set|seti|mist|sabun|jel|jeli|dus|krem|cream|scrub|oil|spf|losyon|lotion|mum|bakim)(-|$)/;

/** Liste sayfasındaki hazır veri (ng-state) → ürünler. total: sitenin bildirdiği ürün sayısı. */
export function parseList(html) {
  const json = html.match(/<script[^>]*id="ng-state"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  const r = json && JSON.parse(json)["cx-state"]?.product?.search?.results;
  if (!Array.isArray(r?.products)) throw new Error("ürün listesi okunamadı");
  const rows = r.products.flatMap((p) => {
    const slug = p.url?.match(/\/([^/]+)-p-M\d+[\d-]*$/)?.[1], price = p.price?.value;
    if (!slug || NOT_PERFUME.test(slug) || p.price?.currencyIso !== "TRY" || !(price > 0)) return [];
    return [{ external_id: p.code, product_url: ORIGIN + p.url, title_raw: p.name, slug, size_ml: sizeFromText(slug.replace(/-/g, " ")), price, in_stock: p.stock?.stockLevelStatus !== "outOfStock" && (p.sizeDetail ?? []).some((s) => s.inStock) }];
  });
  return { total: r.pagination?.totalResults ?? 0, count: r.products.length, rows };
}

/** Ürünler → parfüme bağlanmış store_offers satırları. */
export function toRows(items, index) {
  return items.flatMap(({ slug, ...x }) => {
    const m = matchSlug(index, `vakko-${slug}`);
    return m.perfume_id ? [{ ...x, currency: "TRY", perfume_id: m.perfume_id, match_method: m.match_method, match_score: m.match_score }] : [];
  });
}

async function main() {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("Supabase bilgileri yok.");
  const db = async (method, path, body, prefer = "return=minimal") => {
    const res = await fetch(`${base}/rest/v1/${path}`, { method, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: prefer }, body: body && JSON.stringify(body) });
    if (!res.ok) throw new Error(`${method} ${path.split("?")[0]}: HTTP ${res.status}`);
    return method === "GET" ? res.json() : null;
  };
  const [store] = await db("GET", "stores?select=id&name=eq.Vakko");
  if (process.argv.includes("--add-store")) {
    if (!store) await db("POST", "stores", { name: "Vakko", logo_url: null, search_url_template: null, kind: "magaza" });
    return console.log(store ? "Vakko zaten var." : "Vakko eklendi.");
  }
  const get = async (url) => {
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`${new URL(url).pathname}: HTTP ${res.status}`);
    return res.text();
  };
  if (!parseRobots(await get(`${ORIGIN}/robots.txt`)).allowed(LIST)) throw new Error("robots.txt izin vermiyor, okunmadı.");
  await new Promise((r) => setTimeout(r, DELAY_MS));
  const { total, count, rows: items } = parseList(await get(LIST));
  const perfumes = await db("GET", "perfumes?select=id,search_text,gender,brands!inner(name)&brands.slug=eq.vakko&order=id");
  const rows = toRows(items, buildSlugIndex(perfumes));
  console.log(`Vakko: ${count}/${total} ürün, ${items.length} parfüm şişesi, eşleşen ${rows.length} (${new Set(rows.map((r) => r.perfume_id)).size} parfüm), stokta ${rows.filter((r) => r.in_stock).length}`);
  if (!rows.length) throw new Error("hiç ürün eşleşmedi, yazılmadı.");
  if (!process.argv.includes("--write-db")) return process.env.CI ? undefined : rows.forEach((r) => console.log(r.perfume_id, perfumes.find((p) => p.id === r.perfume_id).search_text, "|", r.title_raw, r.size_ml, r.price, r.in_stock));
  if (!store) throw new Error("Vakko stores tablosunda yok.");
  const now = new Date().toISOString();
  await db("POST", "store_offers?on_conflict=store_id,external_id", rows.map((r) => ({ store_id: store.id, country_code: "TR", last_seen_at: now, price_updated_at: now, ...r })), "resolution=merge-duplicates,return=minimal");
  // Liste tam okunduysa artık listede olmayan ürün satışta değildir.
  if (count >= total) await db("PATCH", `store_offers?store_id=eq.${store.id}&last_seen_at=lt.${encodeURIComponent(now)}`, { in_stock: false });
  console.log(`${rows.length} satır yazıldı.`);
}

if (import.meta.url === `file://${process.argv[1]}` || fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exit(1); });
