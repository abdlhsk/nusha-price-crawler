// Geçici deneme: izin veren mağazaların site haritası ve birer örnek sayfası. Veritabanı yok.
import { mkdirSync, writeFileSync } from "node:fs";
import { Fetcher, parseRobots, parseSitemap } from "../prices/lib.mjs";
mkdirSync("out", { recursive: true });
const jobs = {
  notinode: ["https://www.notino.de", ["https://www.notino.de/sitemap.xml", "https://www.notino.de/parfum/"], /product/i],
  notinoit: ["https://www.notino.it", ["https://www.notino.it/sitemap.xml", "https://www.notino.it/profumi/"], /product/i],
  primores: ["https://www.primor.eu", ["https://www.primor.eu/media/sitemap_es_product.xml", "https://www.primor.eu/media/sitemap_es_category.xml"], null],
  primorpt: ["https://pt.primor.eu", ["https://pt.primor.eu/media/sitemap_pt_product_product.xml", "https://pt.primor.eu/media/sitemap_pt_category_category.xml"], null],
  pc: ["https://www.perfumesecompanhia.pt", ["https://www.perfumesecompanhia.pt/sitemap_index.xml"], /product/i],
};
await Promise.all(Object.entries(jobs).map(async ([k, [origin, urls, child]]) => {
  const f = new Fetcher(), out = [];
  let i = 0;
  const get = async (u) => { const r = await f.get(u, 5000); out.push(`${k} ${r.status} ${r.text.length} ${u}`); writeFileSync(`out/${k}-${i++}.txt`, u + "\n" + r.text.slice(0, 6e6)); return r; };
  const robots = parseRobots((await get(`${origin}/robots.txt`)).text);
  for (const u of urls) {
    if (!robots.allowed(u)) { out.push(`${k} YASAK ${u}`); continue; }
    const r = await get(u);
    if (r.status === 403 || r.status === 429) break;
    if (/sitemap/.test(u)) {
      let s = parseSitemap(r.text);
      out.push(`  index=${s.isIndex} ${s.locs.length} adres`, ...s.locs.slice(0, 25).map((x) => "   " + x));
      if (s.isIndex && child) { const c = s.locs.filter((x) => child.test(x)).slice(0, 2); for (const x of c.length ? c : s.locs.slice(0, 2)) { const q = await get(x), t = parseSitemap(q.text); out.push(`  ${t.locs.length} adres`, ...t.locs.slice(0, 5).map((y) => "   " + y)); } }
    }
  }
  console.log(out.join("\n") + "\n");
}));
