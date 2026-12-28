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
const index = buildSlugIndex(perfumes), eu = new Set(), un = new Map();
for (const store of EU_STORES.slice(0, 1)) {
  const f = new Fetcher({ useCache: false }), rob = await f.get(`${store.origin}/robots.txt`, 10000);
  if (rob.status !== 200) { console.log(store.key, "robots", rob.status); continue; }
  const robots = parseRobots(rob.text), queue = [...store.sitemaps], urls = new Set();
  while (queue.length) { const u = queue.shift(); if (!robots.allowed(u)) continue; const r = await f.get(u, Math.max(robots.crawlDelaySec ?? 0, 10) * 1000); if (r.status !== 200) { console.log(store.key, "harita", r.status); break; } const sm = parseSitemap(r.text); if (sm.isIndex) queue.push(...sm.locs.filter((x) => !store.sitemapFilter || store.sitemapFilter(x))); else sm.locs.filter((x) => store.isProduct(new URL(x))).forEach((x) => urls.add(x)); }
  const ms = resolveExtraits([...urls].map((url) => ({ url, ...matchEuUrl(index, store, url) })));
  if (store.key === "primor-es") for (const m of ms) if (m.slug && !m.perfume_id) un.set(m.slug.replace(/-\d+$/, ""), m.reason);
  const ids = new Set(ms.filter((m) => m.perfume_id).map((m) => m.perfume_id));
  console.log(store.key, ids.size); ids.forEach((i) => eu.add(i));
}
const top = new Set([...perfumes].sort((a, b) => b.search_count - a.search_count || (b.popularity_composite ?? 0) - (a.popularity_composite ?? 0)).slice(0, 500).map((p) => p.id));
// Denetim: popüler olup hiçbir yerde bulunmayanlar ve Primor'da eşleşmeyen aynı markalı ürün adları.
const none = perfumes.filter((p) => top.has(p.id) && !eu.has(p.id) && !tr.has(p.id));
for (let i = 0; i < none.length; i += 30) console.log("NONE " + none.slice(i, i + 30).map((p) => p.slug).join(" "));
const names = [...new Set(none.map((p) => p.brands.slug))], miss = [...un].filter(([s]) => names.some((n) => s.startsWith(n) || s.startsWith(n.split("-").slice(-1)[0] + "-")));
for (let i = 0; i < miss.length; i += 30) console.log("MISS " + miss.slice(i, i + 30).map(([s, r]) => `${s}(${r})`).join(" ; "));
