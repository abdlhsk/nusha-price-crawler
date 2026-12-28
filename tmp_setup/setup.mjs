// Tek seferlik: site deposundaki 0019_europe_stores.sql ile aynı satırlar. Mevcut satırlara dokunmaz, yeniden çalıştırılabilir.
const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const db = async (method, path, body, prefer) => {
  const r = await fetch(`${base}/rest/v1/${path}`, { method, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(prefer ? { Prefer: prefer } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`${method} ${path.split("?")[0]}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
  const t = await r.text(); return t ? JSON.parse(t) : null;
};
const COUNTRIES = [["IT", "İtalya", "Italy", 15], ["ES", "İspanya", "Spain", 16], ["PT", "Portekiz", "Portugal", 17]];
const STORES = [
  ["DE", 3, "Flaconi", "https://www.flaconi.de/search/?q={q}"], ["DE", 4, "Notino", "https://www.notino.de/search.asp?exps={q}"],
  ["FR", 3, "Nocibé", "https://www.nocibe.fr/fr/search?q={q}"],
  ["IT", 1, "Douglas", "https://www.douglas.it/it/search?q={q}"], ["IT", 2, "Notino", "https://www.notino.it/search.asp?exps={q}"], ["IT", 3, "Sephora", "https://www.sephora.it/cerca/?q={q}"],
  ["ES", 1, "Douglas", "https://www.douglas.es/es/search?q={q}"], ["ES", 2, "El Corte Inglés", "https://www.elcorteingles.es/search-nwx/?s={q}"], ["ES", 3, "Primor", null], ["ES", 4, "Druni", "https://www.druni.es/catalogsearch/result/?q={q}"],
  ["PT", 1, "Douglas", "https://www.douglas.pt/search?search={q}"], ["PT", 2, "El Corte Inglés", "https://www.elcorteingles.pt/search-nwx/?s={q}"], ["PT", 3, "Primor", null], ["PT", 4, "Perfumes & Companhia", null],
];
const read = () => db("GET", "store_countries?select=country_code,sort_order,active,stores(id,name)&country_code=in.(DE,FR,IT,ES,PT)&order=country_code,sort_order");
const before = await read();
console.log("önce:", before.length);
await db("POST", "countries?on_conflict=code", COUNTRIES.map(([code, name_tr, name_en, sort_order]) => ({ code, name_tr, name_en, sort_order })), "resolution=ignore-duplicates,return=minimal");
let added = 0;
for (const [country_code, sort_order, name, search_url_template] of STORES) {
  if (before.some((r) => r.country_code === country_code && r.stores.name.toLowerCase() === name.toLowerCase())) continue;
  const [{ id: store_id }] = await db("POST", "stores?select=id", { name, search_url_template, kind: "magaza" }, "return=representation");
  try { await db("POST", "store_countries", { store_id, country_code, sort_order }, "return=minimal"); }
  catch (e) { await db("DELETE", `stores?id=eq.${store_id}`, undefined, "return=minimal"); throw e; } // yarım kalan yeni satır kalmasın
  added++;
}
const after = await read();
console.log("eklenen:", added, "sonra:", after.length);
for (const c of ["DE", "FR", "IT", "ES", "PT"]) console.log(c, after.filter((r) => r.country_code === c).map((r) => `${r.stores.name}#${r.stores.id}${r.active ? "" : " (pasif)"}`).join(", "));
