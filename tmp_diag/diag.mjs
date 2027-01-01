// Geçici teşhis: önbellekteki adres listesi + parfüm adları (yalnızca okuma). Mağazaya istek gitmez.
import { readFileSync, existsSync } from "node:fs";
import { buildSlugIndex, resolveExtraits } from "../scripts/prices/lib.mjs";
import { EU_STORES } from "../scripts/prices/eu-stores.mjs";
import { matchEuUrl } from "../scripts/prices/eu-match.mjs";
const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY, H = { apikey: key, Authorization: `Bearer ${key}` };
const get = async (p) => { const r = await fetch(`${base}/rest/v1/${p}`, { headers: H }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
const rows = []; for (let o = 0; ; o += 1000) { const p = await get(`perfumes?select=id,search_text,gender,search_count,popularity_composite,brands(name)&order=id&limit=1000&offset=${o}`); rows.push(...p); if (p.length < 1000) break; }
const index = buildSlugIndex(rows), by = new Map((index.all ?? index).map((p) => [p.id, p]));
const kind = (m) => m.untyped ? "türsüz" : m.sex ? "cinsiyetsiz" : /(^|-)ella(-|$)/.test(m.slug ?? "") ? "ella" : "eski";
for (const k of ["primor-es", "primor-pt", "pc-pt", "primor-de", "primor-fr", "primor-it", "parfumdreams-de"]) {
  const store = EU_STORES.find((s) => s.key === k), f = `state/eu-${k}.json`; if (!existsSync(f)) { console.log(k, "durum yok"); continue; }
  const st = JSON.parse(readFileSync(f, "utf8")), names = EU_STORES.find((s) => s.key === store.namesFrom), t0 = Date.now();
  const of = (url) => { const own = matchEuUrl(index, store, url), o = names && !own.perfume_id && st.names?.[store.idOf(url)]; return o ? matchEuUrl(index, names, o) : own; };
  const ms = resolveExtraits(st.urls.map((url) => ({ url, ...of(url) }))).filter((m) => m.perfume_id), had = new Set(ms.filter((m) => kind(m) === "eski").map((m) => m.perfume_id)), neu = ms.filter((m) => kind(m) !== "eski"), c = {};
  for (const m of neu) c[kind(m)] = (c[kind(m)] ?? 0) + 1;
  console.log(`\n${k}: eşleşen ${ms.length}, yeni ${neu.length} ${JSON.stringify(c)}, yeni parfüm ${new Set(neu.map((m) => m.perfume_id).filter((i) => !had.has(i))).size}, ${Date.now() - t0} ms`);
  for (const m of neu) console.log("  ", kind(m), "|", decodeURIComponent(m.url.split("/").slice(k.startsWith("parfumd") ? 3 : -1).join("/")).replace(".html", ""), "→", by.get(m.perfume_id).text, "|", by.get(m.perfume_id).gender, had.has(m.perfume_id) ? "" : "YENİ");
}
// 2
// 3
