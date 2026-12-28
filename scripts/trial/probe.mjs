// Geçici deneme: boy/fiyat alanları ve mağaza satırları (yalnızca okuma).
import { Fetcher, jsonLdProducts, parseRobots } from "../prices/lib.mjs";
const f = new Fetcher(), g = new Fetcher();
const grab = (t, re, a, b, n = 3) => { let i = 0; for (const m of t.matchAll(re)) { console.log(`  [${m.index}]`, t.slice(Math.max(0, m.index - a), m.index + b).replace(/\s+/g, " ")); if (++i >= n) break; } };
async function primor() {
  for (const u of ["https://www.primor.eu/es_es/carolina-herrera-good-girl-perfume-de-mujer-111731.html", "https://www.primor.eu/es_es/lattafa-khamrah-eau-de-parfum-unisex-126179.html"]) {
    const r = await f.get(u, 5000); console.log("\n== PRIMOR", r.status, r.text.length, u);
    const p = jsonLdProducts(r.text); for (const x of p) { const { description, image, ...y } = x; y.offers = [].concat(y.offers ?? []).map(({ shippingDetails, hasMerchantReturnPolicy, ...o }) => o); console.log("LD", JSON.stringify(y).slice(0, 900)); }
    console.log("jsonConfig"); grab(r.text, /"jsonConfig"/g, 0, 2500, 2);
    console.log("ml"); grab(r.text, /\b\d+\s?ml\b/gi, 120, 120, 6);
    console.log("spConfig"); grab(r.text, /initConfigurableSwatchOptions|initConfigurable/g, 60, 1500, 2);
  }
}
async function pc() {
  const robots = parseRobots((await g.get("https://www.perfumesecompanhia.pt/robots.txt", 5000)).text);
  for (const u of ["https://www.perfumesecompanhia.pt/pt/dior-eau-sauvage-eau-de-toilette/5947M.html", "https://www.perfumesecompanhia.pt/pt/carolina-herrera-very-good-girl-eau-de-parfum/35611M.html"]) {
    const r = await g.get(u, 5000); console.log("\n== PC", r.status, u); console.log("ml"); grab(r.text, /\b\d+\s?ml\b/gi, 200, 200, 8);
    console.log("CAT"); grab(r.text, /BreadcrumbList/g, 0, 900, 1);
  }
  for (const u of ["https://www.perfumesecompanhia.pt/pt/perfumes/", "https://www.perfumesecompanhia.pt/pt/perfumes/?start=24&sz=24"]) {
    const r = await g.get(u, 5000); console.log("\n== PC LISTE", robots.allowed(u), r.status, r.text.length, u);
    grab(r.text, /data-pid=|class="product-tile|product-grid|[?&]start=\d+|resultados|produtos/g, 80, 500, 8);
  }
}
async function db() {
  const b = process.env.NEXT_PUBLIC_SUPABASE_URL, k = process.env.SUPABASE_SERVICE_ROLE_KEY;
  for (const q of ["countries?select=code,name_tr,name_en,enabled,sort_order&order=sort_order", "stores?select=id,name,search_url_template,kind,store_countries(country_code,sort_order,active)&order=id"]) {
    const r = await fetch(`${b}/rest/v1/${q}`, { headers: { apikey: k, Authorization: `Bearer ${k}` } }); console.log("DB", r.status); for (const x of await r.json()) console.log(JSON.stringify(x));
  }
}
await db(); await Promise.all([primor(), pc()]);
