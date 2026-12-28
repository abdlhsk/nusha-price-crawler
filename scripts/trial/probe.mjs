// Geçici deneme: Primor ve Perfumes & Companhia ürün sayfası yapısı. Veritabanı yok.
import { Fetcher, parseProductPage, parseRobots, parseSitemap, jsonLdProducts } from "../prices/lib.mjs";
const f = new Fetcher(), g = new Fetcher();
async function primor(o, map) {
  const rt = (await f.get(`${o}/robots.txt`, 5000)).text; if (/pt/.test(o)) console.log("ROBOTS", rt);
  const robots = parseRobots(rt);
  const locs = [...new Set(parseSitemap((await f.get(o + map, 5000)).text).locs)].filter((u) => /\.html$/.test(u));
  console.log(o, locs.length, "eau-de:", locs.filter((u) => /eau-de|perfume|parfum|edp|edt/.test(u)).length);
  const pick = [/sauvage/, /aventus/, /good-girl/, /khamrah/].flatMap((re) => locs.filter((u) => re.test(u)).slice(0, 12)); console.log(pick.join("\n"));
  for (const u of locs.filter((u) => /dior-sauvage.*(eau|edp|edt)|good-girl/.test(u)).slice(0, 2)) {
    const r = await f.get(u, 5000); console.log("\nSAYFA", r.status, r.text.length, robots.allowed(u), u);
    console.log(JSON.stringify(parseProductPage(r.text, u)).slice(0, 2500));
    console.log("LD", JSON.stringify(jsonLdProducts(r.text)).slice(0, 2500));
    for (const m of r.text.matchAll(/.{120}(?:jsonConfig|spConfig|optionPrices).{300}/g)) { console.log("CFG", m[0].slice(0, 420)); break; }
  }
}
async function pc() {
  const o = "https://www.perfumesecompanhia.pt", robots = parseRobots((await g.get(`${o}/robots.txt`, 5000)).text);
  const idx = await g.get(`${o}/sitemap_index.xml`, 5000); console.log("PC", idx.status, idx.text.slice(0, 1500));
  if (idx.status !== 200) return;
  let locs = []; for (const m of parseSitemap(idx.text).locs.filter((x) => /product|0/.test(x)).slice(0, 4)) { const r = await g.get(m, 5000); const t = parseSitemap(r.text).locs; console.log("PC", r.status, m, t.length, t.slice(0, 3).join(" ")); locs.push(...t); }
  const pick = [/sauvage/, /aventus/, /good-girl/].flatMap((re) => locs.filter((u) => re.test(u)).slice(0, 8)); console.log(pick.join("\n"));
  for (const u of pick.filter((x) => /good-girl|sauvage/.test(x)).slice(0, 2)) { const r = await g.get(u, 5000); console.log("\nPC SAYFA", r.status, r.text.length, robots.allowed(u), u); console.log(JSON.stringify(parseProductPage(r.text, u)).slice(0, 2500)); console.log("LD", JSON.stringify(jsonLdProducts(r.text)).slice(0, 2000)); }
}
await Promise.all([primor("https://www.primor.eu", "/media/sitemap_es_product.xml").then(() => primor("https://pt.primor.eu", "/media/sitemap_pt_product_product.xml")), pc()]);
