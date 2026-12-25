#!/usr/bin/env node
// Büyük mağazayı canlı `stores` tablosuna bir kez ekler (Türkiye'ye bağlı). Yalnızca elle çalışır: gece işi silinen mağazayı geri getirmez.
// Kullanım: node scripts/prices/add-store.mjs beymen
import { BIG_STORES } from "./big-stores.mjs";
const store = BIG_STORES.find((s) => s.key === process.argv[2]);
const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!store || !base || !key) { console.error("Mağaza adı ya da secret eksik."); process.exit(1); }
const call = async (method, path, body) => {
  const res = await fetch(`${base}/rest/v1/${path}`, { method, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=representation" }, body: body && JSON.stringify(body) });
  if (!res.ok) throw new Error(`${method} ${path.split("?")[0]}: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.json();
};
const found = await call("GET", `stores?select=id,name,kind,store_countries(country_code,sort_order,active)&name=eq.${encodeURIComponent(store.name)}`);
if (found.length) console.log("Zaten var:", JSON.stringify(found));
else {
  // Arama bağlantısı boş: teklifi olmayan parfümde mağaza hiç görünmez.
  const [row] = await call("POST", "stores", { name: store.name, logo_url: null, search_url_template: null, kind: "magaza" });
  await call("POST", "store_countries", { store_id: row.id, country_code: store.country, sort_order: 5, active: true });
  console.log(`Eklendi: ${store.name}, id ${row.id}`);
}
