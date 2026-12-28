// Tek seferlik: site deposundaki 0020_europe_price_stores.sql ile aynı satırlar. Mevcut satırlara dokunmaz, yeniden çalıştırılabilir.
const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const db = async (method, path, body, prefer) => {
  const r = await fetch(`${base}/rest/v1/${path}`, { method, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(prefer ? { Prefer: prefer } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`${method} ${path.split("?")[0]}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
  const t = await r.text(); return t ? JSON.parse(t) : null;
};
const STORES = [["DE", 5, "Primor", null], ["DE", 6, "parfumdreams", null], ["FR", 4, "Primor", null], ["IT", 4, "Primor", null], ["GB", 3, "allbeauty", null]];
const read = () => db("GET", "store_countries?select=country_code,sort_order,active,stores(id,name)&country_code=in.(DE,FR,IT,ES,PT,GB)&order=country_code,sort_order");
const before = await read();
console.log("önce:", before.length);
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
for (const c of ["DE", "FR", "IT", "ES", "PT", "GB"]) console.log(c, after.filter((r) => r.country_code === c).map((r) => `${r.stores.name}#${r.stores.id}${r.active ? "" : " (pasif)"}`).join(", "));
