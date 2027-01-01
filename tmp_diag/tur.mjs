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
console.log(`PARFUM ${perfumes.length}, türü yazan ${idx.filter(stated).length}, fiyatlı ${byP.size}`);
// Türü yazan parfümde başka türün teklifi
const typedBad = []; for (const [id, os] of byP) { const p = byId.get(id), t = stated(p); if (!t) continue; const bad = os.filter((o) => o.t && o.t !== t); if (bad.length) typedBad.push([p, t, os, bad]); }
console.log(`TURLU: fiyatlı ${[...byP.keys()].filter((i) => stated(byId.get(i))).length}, başka türden teklifi olan ${typedBad.length}`);
for (const [p, t, os, bad] of typedBad) console.log(`T|${p.id}|${p.text}|${t}|${lines(os)}`);
function lines(os) { const m = new Map(); for (const o of os) { const k = `${o.cc}:${o.kind === "dekant" ? "d:" : ""}${o.store}`; (m.get(k) ?? m.set(k, new Set()).get(k)).add(o.t ?? "?"); } return [...m].map(([k, v]) => `${k}=${[...v].sort().join("/")}`).join(";"); }
// Türü yazmayan parfümler: listedeki kardeşi, teklif türleri
const un = [...byP].filter(([id]) => !stated(byId.get(id))).map(([id, os]) => ({ p: byId.get(id), os, types: new Set(os.map((o) => o.t).filter(Boolean)), sib: sibs(byId.get(id)) }));
console.log(`TURSUZ: fiyatlı ${un.length}; teklif türü yok ${un.filter((u) => !u.types.size).length}, tek tür ${un.filter((u) => u.types.size === 1).length}, birden çok ${un.filter((u) => u.types.size > 1).length}; kardeşinin türünden teklifi olan ${un.filter((u) => [...u.types].some((t) => u.sib.has(t))).length}`);
// Ana veri: benzerler listesinde aynı adın türlü kardeşi geçiyor mu
const need = un.filter((u) => u.types.size), srcs = new Map();
for (let i = 0; i < need.length; i += 60) for (const r of await get(`perfume_source?select=perfume_id,name,similar_perfumes&perfume_id=in.(${need.slice(i, i + 60).map((u) => u.p.id)})`)) srcs.set(r.perfume_id, r);
const one = [...srcs.values()][0]; console.log("ORNEK", JSON.stringify(one?.similar_perfumes).slice(0, 300));
for (const u of need) {
  const s = JSON.stringify(srcs.get(u.p.id)?.similar_perfumes ?? ""), names = [...new Set([...s.matchAll(/"([^"]{3,120})"/g)].map((m) => m[1]).filter((n) => TYPES.some(([, re]) => re.test(n))))];
  const brand = new Set(buildSlugIndex([{ id: 1, search_text: raw.get(u.p.id).brands.name }]).all[0].req);
  const own = new Set(u.p.req.filter((t) => !brand.has(t)));
  const near = names.filter((n) => { const q = buildSlugIndex([{ id: 1, search_text: n }]).all[0].req.filter((t) => !brand.has(t)); return q.length === own.size && q.every((t) => own.has(t)); });
  console.log(`U|${u.p.id}|${u.p.text}|${[...u.types].sort().join("/")}|${[...u.sib].join("/")}|${near.join(",")}|${lines(u.os)}`);
}
