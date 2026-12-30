#!/usr/bin/env node
// Kodlu Türk markalarının kendi mağazaları: Loris ve Frederic Patric. Yalnızca liste sayfalarından ad, ml, fiyat, stok ve bağlantı okunur.
//   node scripts/kodlu/kodlu.mjs loris              # yalnızca okur, sayıları yazar (veritabanına yazmaz)
//   node scripts/kodlu/kodlu.mjs loris --write-db   # store_offers'a yazar
//   node scripts/kodlu/kodlu.mjs loris --add-store  # mağazayı stores tablosuna bir kez ekler (Türkiye'ye bağlı)
// OKUNMAYANLAR (şartlar 30.12.2026'da okundu): MAD (4.1.6, 4.1.7) ve Muscent (1.b, 1.d, 2.a) bilgilerin izinsiz alınmasını yasaklıyor;
// Bargello (e-bargello.com) içeriğin izinsiz ticari kullanımını yasaklıyor. Yazılı izin gelmeden eklenmemeli.
import { fileURLToPath } from "node:url";
import { UA, normalizeTr, parsePrice, parseRobots } from "../prices/lib.mjs";

const DELAY_MS = 10_000, MAX_PAGES = 40;
/** Deneme boyu (10 ml) şişe fiyatıyla karıştırılmasın. */
const MIN_ML = 30;
const NOT_BOTTLE = /(\bset|\bseti|\badet\b|\bpaket|&|\+|\||deodorant|mist|krem|losyon|du[sş] jeli|ya[gğ][ıi]\b|oda kokusu|ara[cç] kokusu|kolonya|ke[sş]if|\d['’]?l[iı]\b)/i;

/** "U-014", "u 14", "U-14" → "U-14"; kod değilse null. */
export function codeOf(text) {
  const m = String(text ?? "").trim().match(/^([A-Z])[\s-]?0*(\d{1,3})(?![\d\p{L}])/iu);
  return m ? `${m[1].toUpperCase()}-${m[2]}` : null;
}
const NAME_NOISE = new Set(["loris", "parfum", "parfumu", "edp", "ml", "unisex", "kadin", "erkek"]);
/** Kodsuz ürünlerin adı: "Loris Niche Vespara EDP Parfüm 70 ML" → "niche vespara". */
const plainName = (s) => normalizeTr(s).split(" ").filter((t) => t && !NAME_NOISE.has(t) && !/^\d+$/.test(t)).join(" ");
const mlOf = (s) => Number(String(s).match(/(\d+)\s*ml/i)?.[1] ?? 0) || null;

// ── Loris: Shopify'ın herkese açık koleksiyon listesi ──
export function parseLoris(text, origin) {
  const products = JSON.parse(text).products;
  if (!Array.isArray(products)) throw new Error("ürün listesi okunamadı");
  const rows = products.flatMap((p) => {
    const size_ml = mlOf(p.title), v = p.variants?.length === 1 ? p.variants[0] : null, price = parsePrice(v?.price);
    if (!v || NOT_BOTTLE.test(p.title) || !size_ml || size_ml < MIN_ML || !(price > 0)) return [];
    const code = codeOf(p.title);
    return [{ external_id: String(p.id), product_url: `${origin}/products/${p.handle}`, title_raw: p.title.trim(), size_ml, price, in_stock: v.available === true, key: code ?? plainName(p.title) }];
  });
  return { ids: products.map((p) => String(p.id)), rows };
}
export const lorisKey = (p) => codeOf(p.code ?? p.name) ?? plainName(p.code ?? p.name);

// ── Frederic Patric: aynı kod kadında ve erkekte AYRI parfümdür (A-5 Kadın ≠ A-5 Erkek), bu yüzden cinsiyet de tutmalıdır. ──
// Cinsiyetler sitenin kendi listesinden (data/Kodlu … - Kodlar.csv). C-17 listede "Kadın" yazar ama karşılığı Sauvage Elixir'dir; notalar erkek ürününü gösteriyor.
const FP_MALE = "A-2 A-3 A-5 B-2 C-4 C-10 C-17 H-2 S-1 T-3 V-3".split(" ");
const FP_FEMALE = "A-6 B-1 B-9 C-3 C-5 C-6 C-7 C-8 C-11 C-13 C-14 D-3 D-5 E-4 E-7 G-3 J-2 L-1 L-2 L-3 L-6 M-1 P-5 P-6 R-1 V-1 V-2 V-4 V-5 V-10 Y-2 Y-3 Y-4 Y-5 Y-7 Z-1".split(" ");
const FP_GENDER = new Map([...FP_MALE.map((c) => [c, "erkek"]), ...FP_FEMALE.map((c) => [c, "kadin"])]);
export const fpKey = (p) => { const c = codeOf(p.code ?? p.name), g = FP_GENDER.get(c); return g ? `${c} ${g}` : null; };

/** Liste sayfası: her ürünün ilk bağlantısından sonraki ürüne kadar olan metin; ilk iki fiyattan küçüğü satış fiyatıdır ("2. ürüne %40" koşulludur, yazılmaz). */
export function parseFredericPatric(html, origin) {
  const body = html.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, " ");
  const links = [...body.matchAll(/href=["'](?:https?:\/\/www\.fredericpatric\.com)?(\/frederic-patric-[^"'#?]+)["']/gi)];
  const blocks = [];
  for (const m of links) { if (blocks.at(-1)?.path !== m[1]) blocks.push({ path: m[1], from: m.index }); }
  const seen = new Map();
  blocks.forEach((b, i) => {
    const text = body.slice(b.from, blocks[i + 1]?.from ?? b.from + 6000).replace(/^[^>]*>/, " ").replace(/<[^>]*>/g, " ").replace(/&#8378;|&#x20BA;/gi, "₺").replace(/&nbsp;|&#160;/g, " ");
    const prices = [...text.matchAll(/₺\s*([\d.]+,\d{2})|([\d.]+,\d{2})\s*(?:TL|₺)/g)].slice(0, 2).map((x) => parsePrice(x[1] ?? x[2])).filter((x) => x > 0);
    if (!prices.length || seen.has(b.path)) return;
    const s = b.path.match(/^\/frederic-patric-([a-z])-(\d{1,2})-(\d+)-ml-(kadin|erkek)-parfumu(?:-\d+)?$/);
    seen.set(b.path, s && { external_id: b.path.slice(1), product_url: origin + b.path, title_raw: `Frederic Patric ${s[1].toUpperCase()}-${s[2]} ${s[3]} ML ${s[4] === "kadin" ? "Kadın" : "Erkek"} Parfümü`, size_ml: Number(s[3]), price: Math.min(...prices), in_stock: !/t[üu]kendi/i.test(text), key: `${s[1].toUpperCase()}-${s[2]} ${s[4]}` });
  });
  return { ids: [...seen.keys()], rows: [...seen.values()].filter(Boolean) };
}

export const STORES = {
  loris: { name: "Loris", brand: "loris", origin: "https://lorisparfum.com", lists: ["frequence", "kreasyon", "niche"].map((c) => (n) => `/collections/${c}/products.json?limit=250&page=${n}`), parse: parseLoris, keyOf: lorisKey, pageSize: 250, minProducts: 300, minMatched: 150 },
  "frederic-patric": { name: "Frederic Patric", brand: "frederic-patric", origin: "https://www.fredericpatric.com", lists: [(n) => `/parfum?sayfa=${n}`], parse: parseFredericPatric, keyOf: fpKey, pageSize: 24, minProducts: 330, minMatched: 35 },
};

/** Ürünler → parfüme bağlı satırlar. Bizde aynı anahtarı taşıyan iki parfüm varsa ikisi de bağlanmaz. */
export function toRows(items, perfumes, keyOf) {
  const byKey = new Map();
  for (const p of perfumes) { const k = keyOf(p); if (k) byKey.set(k, byKey.has(k) ? null : p.id); }
  return items.flatMap(({ key, ...x }) => (byKey.get(key) ? [{ ...x, currency: "TRY", perfume_id: byKey.get(key), match_method: "exact", match_score: 1 }] : []));
}

/**
 * Bütün listeleri okur; fetchText test için değiştirilebilir. Liste, sayfa boyundan az ya da yeni ürün getirmeyen sayfada biter
 * (sayfadaki "… Ürün" yazısına güvenilmez: Frederic Patric'te sepetin sayısı da öyle yazıyor).
 * complete: listeler sonuna kadar okundu ve ürün sayısı beklenenden az değil; ancak o zaman görülmeyen ürün satıştan düşer.
 */
export async function readStore(store, fetchText) {
  const robots = parseRobots(await fetchText(`${store.origin}/robots.txt`));
  const all = new Map(), seen = new Set(); let complete = true;
  for (const list of store.lists) {
    for (let n = 1; ; n++) {
      const url = store.origin + list(n);
      if (!robots.allowed(url)) throw new Error("robots.txt izin vermiyor, okunmadı.");
      if (n > MAX_PAGES) { complete = false; break; }
      const { ids, rows } = store.parse(await fetchText(url), store.origin);
      if (n === 1 && !ids.length) complete = false; // bir koleksiyon kalkarsa diğerleri yine okunur
      const fresh = ids.filter((id) => !seen.has(id));
      for (const id of ids) seen.add(id);
      for (const r of rows) all.set(r.external_id, r);
      if (ids.length < store.pageSize || (n > 1 && !fresh.length)) break;
    }
  }
  if (seen.size < store.minProducts) complete = false;
  const items = [...all.values()];
  if (!items.length) throw new Error("ürün okunamadı, sayfanın yapısı değişmiş olabilir.");
  if (items.filter((x) => !x.in_stock).length > items.length * 0.6) throw new Error("ürünlerin çoğu tükendi görünüyor, okuma şüpheli; yazılmadı.");
  return { items, complete };
}

async function main() {
  const store = STORES[process.argv[2]], base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!store) throw new Error(`Kullanım: kodlu.mjs <${Object.keys(STORES).join(" | ")}> [--write-db | --add-store]`);
  if (!base || !key) throw new Error("Supabase bilgileri yok.");
  const db = async (method, path, body, prefer = "return=minimal") => {
    const res = await fetch(`${base}/rest/v1/${path}`, { method, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: prefer }, body: body && JSON.stringify(body) });
    if (!res.ok) throw new Error(`${method} ${path.split("?")[0]}: HTTP ${res.status}`);
    return method === "GET" || prefer.includes("representation") ? res.json() : null;
  };
  const [row] = await db("GET", `stores?select=id&name=eq.${encodeURIComponent(store.name)}`);
  if (process.argv.includes("--add-store")) {
    if (row) return console.log(`${store.name} zaten var.`);
    // Arama adresi boş: teklifi olmayan parfümde mağaza hiç görünmez.
    const [added] = await db("POST", "stores", { name: store.name, logo_url: null, search_url_template: null, kind: "magaza" }, "return=representation");
    await db("POST", "store_countries", { store_id: added.id, country_code: "TR", sort_order: 1, active: true });
    return console.log(`${store.name} eklendi.`);
  }
  let last = 0;
  const { items, complete } = await readStore(store, async (url) => {
    const wait = last + DELAY_MS - Date.now(); if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "tr" }, signal: AbortSignal.timeout(30_000) });
    last = Date.now();
    if (!res.ok) throw new Error(`${new URL(url).pathname}: HTTP ${res.status}, durduruldu.`);
    return res.text();
  });
  const perfumes = await db("GET", `perfumes?select=id,name,code,brands!inner(slug)&brands.slug=eq.${store.brand}&order=id&limit=1000`);
  const rows = toRows(items, perfumes, store.keyOf), matched = new Set(rows.map((r) => r.perfume_id));
  console.log(`${store.name}: ${items.length} şişe, eşleşen parfüm ${matched.size}/${perfumes.length}, stokta ${new Set(rows.filter((r) => r.in_stock).map((r) => r.perfume_id)).size}, tam tur: ${complete ? "evet" : "hayır"}`);
  if (matched.size < store.minMatched) throw new Error(`eşleşen parfüm beklenenden az (en az ${store.minMatched}), yazılmadı.`);
  if (!process.argv.includes("--write-db")) return;
  if (!row) throw new Error(`${store.name} stores tablosunda yok.`);
  const now = new Date().toISOString();
  await db("POST", "store_offers?on_conflict=store_id,external_id", rows.map((r) => ({ store_id: row.id, country_code: "TR", last_seen_at: now, price_updated_at: now, ...r })), "resolution=merge-duplicates,return=minimal");
  if (complete) await db("PATCH", `store_offers?store_id=eq.${row.id}&last_seen_at=lt.${encodeURIComponent(now)}`, { in_stock: false });
  console.log(`${rows.length} satır yazıldı.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exit(1); });
