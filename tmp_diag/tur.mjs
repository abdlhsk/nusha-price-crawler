// Geçici: EDP fiyatı yalnızca EDP'de, EDT fiyatı yalnızca EDT'de kuralının etkisi (yalnızca okuma, sırayla ve bekleyerek).
import { buildSlugIndex } from "../scripts/prices/lib.mjs";
const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const get = async (p) => { await new Promise((r) => setTimeout(r, 200)); const r = await fetch(`${base}/rest/v1/${p}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } }); if (!r.ok) throw new Error(`HTTP ${r.status} ${p.split("?")[0]} ${(await r.text()).slice(0, 200)}`); return r.json(); };
async function all(path) { const out = []; for (let off = 0; ; off += 1000) { const page = await get(`${path}&order=id&limit=1000&offset=${off}`); out.push(...page); if (page.length < 1000) return out; } }

const perfumes = await all("perfumes?select=id,search_text,gender,popularity_composite,brands(name,is_coded)");
const idx = buildSlugIndex(perfumes).all, byId = new Map(idx.map((p) => [p.id, p])), raw = new Map(perfumes.map((p) => [p.id, p]));
const SEX = new Set(["pour", "for", "homme", "femme", "man", "men", "woman", "women", "him", "her"]);
const keyOf = (p) => [...p.req].sort().join(" ");
const groups = Map.groupBy(idx, keyOf);
const TYPES = [["EDP", /\b(edp|eau[ -]de[ -]parfum)\b/i], ["EDT", /\b(edt|eau[ -]de[ -]toilette)\b/i], ["EDC", /\b(edc|eau[ -]de[ -]cologne)\b/i]];
const typeOf = (r) => { for (const t of [r.title_raw ?? "", r.product_url]) { const f = TYPES.filter(([, re]) => re.test(t)); if (f.length) return f.length === 1 ? f[0][0] : null; } return null; };
const stated = (p) => (["edp", "edt", "edc"].includes(p.conc) ? p.conc.toUpperCase() : null);
const sibs = (p) => new Set(groups.get(keyOf(p)).filter((x) => x.id !== p.id && x.gender === p.gender).map(stated).filter(Boolean));

const stores = await get("stores?select=id,name,kind,store_countries(country_code,active)");
const SLICED = ["Primor", "Perfumes & Companhia", "parfumdreams"], WEEKLY = ["Zara", "Massimo Dutti"];
const offers = [];
for (const s of stores) {
  const days = WEEKLY.includes(s.name) ? 15 : SLICED.includes(s.name) || s.kind === "dekant" ? 7 : 3, since = new Date(Date.now() - days * 864e5).toISOString();
  const rows = await all(`store_offers?select=id,perfume_id,title_raw,product_url,price,size_ml&store_id=eq.${s.id}&in_stock=is.true&perfume_id=not.is.null&last_seen_at=gte.${since}`);
  const cc = s.store_countries.filter((c) => c.active).map((c) => c.country_code).join("+");
  for (const r of rows) offers.push({ ...r, t: typeOf(r), store: s.name, kind: s.kind, cc });
  if (rows.length) { const c = { EDP: 0, EDT: 0, EDC: 0, yok: 0 }; for (const r of rows) c[typeOf(r) ?? "yok"]++; console.log(`MAGAZA ${s.id} ${s.name} ${cc} ${s.kind}: satır ${rows.length} ${JSON.stringify(c)}`); }
}

const byP = Map.groupBy(offers, (o) => o.perfume_id);
// Kardeşi listede olan parfümde, kardeşin türündeki teklifler ve aynı mağazada kardeşin kendi teklifi
for (const [id, os] of byP) {
  const p = byId.get(id); if (!p) continue;
  const mine = stated(p), same = groups.get(keyOf(p)).filter((x) => x.id !== id && x.gender === p.gender && stated(x));
  for (const o of os) {
    if (!o.t || o.t === mine) continue;
    const sib = same.find((x) => stated(x) === o.t); if (!sib) continue;
    const has = (byP.get(sib.id) ?? []).some((x) => x.store === o.store && x.cc === o.cc);
    console.log(`K|${p.text}|→ ${sib.text} (${sib.id})|${o.cc} ${o.store}|${o.title_raw}|${o.product_url.split("/").slice(3).join("/").slice(0, 90)}|${o.size_ml}|${o.price}|kardeşte bu mağaza ${has ? "var" : "yok"}`);
  }
}
