#!/usr/bin/env node
// Hangi marka Türkiye'de hangi mağazada satılıyor? İki kaynaktan turkey_brands tablosuna yazar:
//  1) Taradığımız mağazaların teklifleri (source = teklif).
//  2) Arama motoru (Brave Search API): Trendyol, Hepsiburada, Amazon ve Sephora robotları engellediği için o sitelere hiç
//     istek atılmaz; arama sonuçlarında o mağazanın bu markaya ait parfüm sayfası var mı diye bakılır.
//     BRAVE_API_KEY yoksa bu adım atlanır. Haftada en çok SEARCHES arama; Zara ve Massimo Dutti işinin 38 aramasıyla birlikte ayda 1.000'i (ücretsiz kredi) aşmaz.
// Kullanım: node scripts/brands/turkey-brands.mjs            # yalnızca sayar, arama yapmaz
//           node scripts/brands/turkey-brands.mjs --write-db # arar ve tabloya yazar
import { readFileSync } from "node:fs";
import { normalizeTr } from "../prices/lib.mjs";

const WINDOW_DAYS = 90, PAGE = 1000, MIN_BRANDS = 50, SEARCHES = 160, DELAY_MS = 1100;
export const SITES = { trendyol: "trendyol.com", hepsiburada: "hepsiburada.com", amazon: "amazon.com.tr", sephora: "sephora.com.tr" };

/** Teklif satırlarından marka → en son görülme zamanı. Kodlu markalar ve eşleşmemiş teklifler sayılmaz. */
export function brandsFromOffers(rows) {
  const seen = new Map();
  for (const r of rows) {
    const b = r.perfumes?.brands;
    if (!b || b.is_coded) continue;
    if (!seen.has(b.slug) || seen.get(b.slug) < r.last_seen_at) seen.set(b.slug, r.last_seen_at);
  }
  return seen;
}

const words = (s) => normalizeTr(s).split(/[^a-z0-9]+/).filter(Boolean);
/** Marka adının ayırt edici sözcükleri ("Lattafa Perfumes" → lattafa). */
const brandWords = (name) => { const w = words(name), k = w.filter((x) => !/^(parfums?|perfumes?|fragrances?)$/.test(x)); return k.length ? k : w; };

/** Sonuçlardan biri o mağazanın sitesinde, başlığında marka adı geçen bir parfüm sayfası mı? */
export function foundOnSite(results, site, brandName) {
  const need = brandWords(brandName);
  return results.some(({ url, title }) => {
    let u; try { u = new URL(url); } catch { return false; }
    if (u.hostname !== site && !u.hostname.endsWith(`.${site}`)) return false;
    const t = words(title ?? "");
    return need.every((w) => t.includes(w)) && /parf|perfume|edp|edt|eau de|cologne|fragrance/.test([...t, ...words(decodeURIComponent(u.pathname))].join(" "));
  });
}

/**
 * Bu hafta aranacak (marka, mağaza) çiftleri: hiç aranmamışlar önce (çok parfümlü marka önde), sonra en eski aranan.
 * Pazaryerlerinde yalnızca tekliflerde görülmeyen, Sephora'da yalnızca görülen markalar aranır; niş ve kodlu markalar aranmaz.
 */
export function pickPairs(brands, offered, checked, skip, limit) {
  const pairs = [];
  for (const b of brands) {
    if (b.is_coded || skip.has(b.slug) || ["zara", "massimo-dutti"].includes(b.slug)) continue;
    for (const source of offered.has(b.slug) ? ["sephora"] : ["trendyol", "hepsiburada", "amazon"]) pairs.push({ ...b, source, at: checked.get(`${source}:${b.slug}`) ?? "" });
  }
  return pairs.sort((a, b) => a.at.localeCompare(b.at) || b.count - a.count || a.slug.localeCompare(b.slug)).slice(0, limit);
}

async function search(q, key) {
  const res = await fetch(`https://api.search.brave.com/res/v1/web/search?${new URLSearchParams({ q, country: "TR", count: "10" })}`, { headers: { Accept: "application/json", "X-Subscription-Token": key } });
  if (!res.ok) throw new Error(`arama servisi HTTP ${res.status}`);
  return (await res.json()).web?.results ?? [];
}

async function main() {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("Secret eksik.");
  const db = async (method, path, body, prefer) => {
    const res = await fetch(`${base}/rest/v1/${path}`, { method, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(prefer && { Prefer: prefer }) }, body: body && JSON.stringify(body) });
    if (!res.ok) throw new Error(`${method} ${path.split("?")[0]}: HTTP ${res.status}`);
    return method === "GET" ? res.json() : null;
  };
  const since = new Date(Date.now() - WINDOW_DAYS * 864e5).toISOString();
  const rows = [];
  for (let last = 0; ; ) {
    const page = await db("GET", `store_offers?select=id,last_seen_at,perfumes!inner(brands!inner(slug,is_coded))&last_seen_at=gte.${since}&id=gt.${last}&order=id&limit=${PAGE}`);
    rows.push(...page);
    if (page.length < PAGE) break;
    last = page.at(-1).id;
  }
  const seen = brandsFromOffers(rows);
  console.log(`${rows.length} teklif, ${seen.size} marka`);
  if (seen.size < MIN_BRANDS) throw new Error("Marka sayısı beklenenden az; tablo değiştirilmedi.");
  if (!process.argv.includes("--write-db")) return;
  const save = (list) => db("POST", "turkey_brands?on_conflict=brand_slug,source", list, "resolution=merge-duplicates,return=minimal");
  await save([...seen].map(([brand_slug, checked_at]) => ({ brand_slug, source: "teklif", found: true, checked_at })));
  await db("DELETE", `turkey_brands?source=eq.teklif&checked_at=lt.${since}`, undefined, "return=minimal");
  console.log("Tekliflerdeki markalar yazıldı.");

  const braveKey = process.env.BRAVE_API_KEY;
  if (!braveKey) return console.log("BRAVE_API_KEY yok: arama adımı atlandı.");
  const all = async (path) => { const out = []; for (let o = 0; ; o += PAGE) { const p = await db("GET", `${path}&limit=${PAGE}&offset=${o}`); out.push(...p); if (p.length < PAGE) return out; } };
  const brands = (await all("brands?select=slug,name,is_coded,perfumes(count)&order=id")).map(({ perfumes, ...b }) => ({ ...b, count: perfumes[0]?.count ?? 0 }));
  const checked = new Map((await all("turkey_brands?select=brand_slug,source,checked_at&source=neq.teklif&order=brand_slug,source")).map((r) => [`${r.source}:${r.brand_slug}`, r.checked_at]));
  const skip = new Set(JSON.parse(readFileSync(new URL("./niche-brands.json", import.meta.url), "utf8")));
  let done = 0, hits = 0;
  try {
    for (const p of pickPairs(brands, seen, checked, skip, SEARCHES)) {
      const found = foundOnSite(await search(`site:${SITES[p.source]} ${p.name} parfüm`, braveKey), SITES[p.source], p.name);
      await save([{ brand_slug: p.slug, source: p.source, found, checked_at: new Date().toISOString() }]);
      done++; if (found) hits++;
      await new Promise((r) => setTimeout(r, DELAY_MS));
    }
  } finally { console.log(`${done} arama, ${hits} bulundu`); }
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exit(1); });
