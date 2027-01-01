// Geçici teşhis: önbellekteki adres listesi + parfüm adları (yalnızca okuma). Mağazaya istek gitmez.
import { readFileSync, existsSync } from "node:fs";
import { buildSlugIndex, resolveExtraits } from "../scripts/prices/lib.mjs";
import { EU_STORES } from "../scripts/prices/eu-stores.mjs";
import { matchEuUrl } from "../scripts/prices/eu-match.mjs";
const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY, H = { apikey: key, Authorization: `Bearer ${key}` };
const get = async (p) => { const r = await fetch(`${base}/rest/v1/${p}`, { headers: H }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
const rows = []; for (let o = 0; ; o += 1000) { const p = await get(`perfumes?select=id,search_text,gender,search_count,popularity_composite,brands(name)&order=id&limit=1000&offset=${o}`); rows.push(...p); if (p.length < 1000) break; }
const index = buildSlugIndex(rows), by = new Map((index.all ?? index).map((p) => [p.id, p]));
const L = rows.filter((r) => /loewe/i.test(r.brands?.name ?? "")); console.log("BİZDE LOEWE", L.length); for (const r of L) console.log("  P", r.id, r.search_text, "|", r.gender);
const ids = L.map((r) => r.id);
for (const k of ["primor-es", "primor-pt", "primor-de", "primor-fr", "primor-it"]) {
  const store = EU_STORES.find((s) => s.key === k), f = `state/eu-${k}.json`; if (!existsSync(f)) { console.log(k, "durum yok"); continue; }
  const st = JSON.parse(readFileSync(f, "utf8"));
  const ms = resolveExtraits(st.urls.map((url) => ({ url, ...matchEuUrl(index, store, url) })));
  const lo = ms.filter((m) => /loewe/i.test(m.url)); console.log(`\n${k}: liste ${new Date(st.listAt).toISOString()} adres ${st.urls.length}, loewe ${lo.length}, eşleşen ${lo.filter((m) => m.perfume_id).length}`);
  if (k === "primor-es") { for (const m of lo) console.log("  U", m.url.split("/").pop(), "→", m.perfume_id ? by.get(m.perfume_id).text + ` (${m.match_method} ${m.match_score})` : `YOK: ${m.reason ?? "-"} near=${m.near ? JSON.stringify(m.near).slice(0, 90) : ""}`, "okundu", st.last[m.url] ? new Date(st.last[m.url]).toISOString().slice(0, 10) : "-");
    const miss = ms.filter((m) => m.slug && !m.perfume_id), c = {}; for (const m of miss) { const r = (m.reason ?? "-").replace(/[:(].*/, ""); c[r] = (c[r] ?? 0) + 1; } console.log("NEDENLER", JSON.stringify(c));
    for (const r of Object.keys(c)) { const a = miss.filter((m) => (m.reason ?? "-").replace(/[:(].*/, "") === r); console.log(`\n# ${r}`); for (const m of a.filter((_, i) => i % Math.max(1, Math.floor(a.length / 45)) === 0).slice(0, 45)) console.log("  ", m.url.split("/").pop().replace(".html", ""), "|", m.reason); } }
}
for (const [n, c] of [["Primor", "ES"]]) { const s = await get(`stores?select=id,name,store_countries!inner(country_code)&name=eq.${n}&store_countries.country_code=eq.${c}`); console.log("\nMAĞAZA", JSON.stringify(s)); for (let i = 0; i < ids.length; i += 60) for (const o of await get(`store_offers?select=perfume_id,title_raw,size_ml,price,in_stock,last_seen_at,match_method&store_id=eq.${s[0].id}&perfume_id=in.(${ids.slice(i, i + 60)})`)) console.log("  O", o.perfume_id, o.title_raw, o.size_ml, o.price, o.in_stock, o.last_seen_at.slice(0, 10)); }
