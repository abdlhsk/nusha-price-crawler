// GEÇİCİ sayım: yalnızca okur. Marka başına: toplam, Avrupa'da eşleşen, Türkiye'de şişesi satılan, ikisinden biri.
import { Fetcher, buildSlugIndex, parseRobots, parseSitemap, resolveExtraits } from "../prices/lib.mjs";
import { EU_STORES } from "../prices/eu-stores.mjs";
import { matchEuUrl } from "../prices/eu-match.mjs";
const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const get = async (path) => { const r = await fetch(`${base}/rest/v1/${path}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } }); if (!r.ok) throw new Error(`${path.split("?")[0]} HTTP ${r.status}`); return r.json(); };
const perfumes = [];
for (let last = 0; ; last = perfumes.at(-1).id) { const p = await get(`perfumes?select=id,slug,search_text,gender,search_count,popularity_composite,brands(name,slug,is_coded)&id=gt.${last}&order=id&limit=1000`); perfumes.push(...p); if (p.length < 1000) break; }
const stores = await get("stores?select=id,name,kind,store_countries(country_code,active)&order=id");
console.log("STORES " + stores.map((s) => `${s.id}|${s.name}|${s.kind}|${s.store_countries.filter((c) => c.active !== false).map((c) => c.country_code)}`).join(" ; "));
const since = new Date(Date.now() - 3 * 864e5).toISOString(), byStore = new Map();
for (const s of stores) { const ids = new Set(); for (let last = 0; ; ) { const p = await get(`store_offers?select=id,perfume_id&store_id=eq.${s.id}&in_stock=is.true&perfume_id=not.is.null&last_seen_at=gte.${since}&id=gt.${last}&order=id&limit=1000`); p.forEach((r) => ids.add(r.perfume_id)); if (p.length < 1000) break; last = p.at(-1).id; } if (ids.size) byStore.set(s.id, ids); }
console.log("OFFERS " + [...byStore].map(([id, v]) => `${stores.find((s) => s.id === id).name}#${id}:${v.size}`).join(" ; "));
const tr = new Set(stores.filter((s) => s.kind === "magaza" && !["Zara", "Massimo Dutti", "Vakko"].includes(s.name) && s.store_countries.some((c) => c.country_code === "TR")).flatMap((s) => [...(byStore.get(s.id) ?? [])]));
const index = buildSlugIndex(perfumes), eu = new Set();
for (const store of EU_STORES) {
  const f = new Fetcher({ useCache: false }), rob = await f.get(`${store.origin}/robots.txt`, 10000);
  if (rob.status !== 200) { console.log(store.key, "robots", rob.status); continue; }
  const robots = parseRobots(rob.text), queue = [...store.sitemaps], urls = new Set();
  while (queue.length) { const u = queue.shift(); if (!robots.allowed(u)) continue; const r = await f.get(u, Math.max(robots.crawlDelaySec ?? 0, 10) * 1000); if (r.status !== 200) { console.log(store.key, "harita", r.status); break; } const sm = parseSitemap(r.text); if (sm.isIndex) queue.push(...sm.locs.filter((x) => !store.sitemapFilter || store.sitemapFilter(x))); else sm.locs.filter((x) => store.isProduct(new URL(x))).forEach((x) => urls.add(x)); }
  const ids = new Set(resolveExtraits([...urls].map((url) => ({ url, ...matchEuUrl(index, store, url) }))).filter((m) => m.perfume_id).map((m) => m.perfume_id));
  console.log(store.key, ids.size); ids.forEach((i) => eu.add(i));
}
const top = new Set([...perfumes].sort((a, b) => b.search_count - a.search_count || (b.popularity_composite ?? 0) - (a.popularity_composite ?? 0)).slice(0, 500).map((p) => p.id));
const b = {};
for (const p of perfumes) { const r = (b[p.brands.slug] ??= [0, 0, 0, 0, 0, 0, 0, 0, p.brands.is_coded ? 1 : 0]), e = eu.has(p.id), t = tr.has(p.id); [true, e, t, e || t].forEach((x, i) => { if (x) { r[i]++; if (top.has(p.id)) r[i + 4]++; } }); }
const keys = Object.keys(b).sort(); for (let i = 0; i < keys.length; i += 20) console.log("BRANDS " + keys.slice(i, i + 20).map((k) => `${k}=${b[k].join(",")}`).join(" "));
// Denetim için adlar: Avrupa'da olan, yalnızca Türkiye'de olan, hiçbirinde olmayan (popülerlik sırasına göre aralıklı).
const big = new Set(["dior", "giorgio-armani", "versace", "hugo-boss", "calvin-klein", "prada", "gucci", "yves-saint-laurent", "givenchy", "lancome", "burberry", "rabanne", "jean-paul-gaultier", "dolce-gabbana", "hermes", "tom-ford", "kenzo", "davidoff", "narciso-rodriguez", "guerlain"]);
const ranked = perfumes.filter((p) => big.has(p.brands.slug)).sort((x, y) => (y.popularity_composite ?? 0) - (x.popularity_composite ?? 0));
for (const [n, f] of [["EU", (p) => eu.has(p.id)], ["TRONLY", (p) => !eu.has(p.id) && tr.has(p.id)], ["NONE", (p) => !eu.has(p.id) && !tr.has(p.id)]]) { const l = ranked.filter(f); console.log(`SAMPLE ${n} ${l.length}: ` + l.filter((_, i) => i % Math.max(1, Math.floor(l.length / 25)) === 0).slice(0, 25).map((p) => p.slug).join(" ")); console.log(`TOP ${n}: ` + l.slice(0, 40).map((p) => p.slug).join(" ")); }
