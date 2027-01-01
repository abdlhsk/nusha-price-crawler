// Geçici: bugün ilk kez fiyat gelen parfümlerin sayısı (yalnızca okuma).
const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const get = async (p) => { const r = await fetch(`${base}/rest/v1/${p}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } }); if (!r.ok) throw new Error(`HTTP ${r.status} ${await r.text()}`); return r.json(); };
const since = "2027-01-01T16:49:00Z", all = new Set(), live = new Set();
for (const s of await get("stores?select=id,store_countries!inner(country_code)&name=eq.Primor")) {
  const rows = await get(`store_offers?select=perfume_id,in_stock,size_ml,perfumes(search_text)&store_id=eq.${s.id}&created_at=gte.${since}&limit=1000`), ids = [...new Set(rows.map((r) => r.perfume_id))];
  const old = new Set(ids.length ? (await get(`store_offers?select=perfume_id&store_id=eq.${s.id}&created_at=lt.${since}&perfume_id=in.(${ids})&limit=1000`)).map((r) => r.perfume_id) : []);
  const neu = ids.filter((i) => !old.has(i)), inStock = neu.filter((i) => rows.some((r) => r.perfume_id === i && r.in_stock));
  neu.forEach((i) => all.add(i)); inStock.forEach((i) => live.add(i));
  console.log(`${s.store_countries[0].country_code}: satır ${rows.length}, yeni parfüm ${neu.length}, stokta ${inStock.length}, yalnızca tükenmiş: ${neu.filter((i) => !inStock.includes(i)).map((i) => rows.find((r) => r.perfume_id === i).perfumes.search_text).join("; ")}`);
}
console.log(`Toplam farklı: ${all.size}, stokta ${live.size}`);
