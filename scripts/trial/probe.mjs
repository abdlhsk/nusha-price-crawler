// GEÇİCİ: parfumdreams, allbeauty ve Primor (DE, FR, IT) sayfa yapısı. Mağaza başına en çok 6 istek, veritabanı yok.
import { Fetcher, parseRobots, parseSitemap } from "../prices/lib.mjs";
import { parsePrimor } from "../prices/eu-parse.mjs";
const run = async (name, fn) => { try { await fn((...a) => console.log("PROBE " + name + " " + a.join(" ").slice(0, 3500))); } catch (e) { console.log("PROBE", name, "hata", e.message); } };
const F = () => { const f = new Fetcher({ useCache: false }); return (u) => f.get(u, 8000); };
await Promise.all([
  ...[["de", "de_de"], ["fr", "fr_fr"], ["it", "it_it"]].map(([c, l]) => run(`primor-${c}`, async (log) => {
    const get = F(), o = `https://${c}.primor.eu`, rb = parseRobots((await get(`${o}/robots.txt`)).text);
    const m = await get(`${o}/media/sitemap_${c}_product_product.xml`), { locs } = parseSitemap(m.text);
    const pr = locs.filter((u) => new RegExp(`^/${l}/[^/]+-\\d+\\.html$`).test(new URL(u).pathname));
    log("harita", m.status, locs.length, "ürün", pr.length, "izinli", pr.filter((u) => rb.allowed(u)).length, "örnek", locs.slice(0, 3).join(" "));
    const want = pr.filter((u) => /sauvage|good-girl|yara|libre|eros|acqua/.test(u)); log("adlar", want.slice(0, 45).map((u) => u.split("/").pop()).join(" "));
    for (const u of pr.filter((u) => /dior-sauvage-e|versace-eros-e/.test(u)).slice(0, 2)) { const p = await get(u); log(u, p.status, JSON.stringify(parsePrimor(p.text, u))); }
  })),
  run("parfumdreams", async (log) => {
    const get = F(), r = await get("https://www.parfumdreams.de/robots.txt"), rb = parseRobots(r.text); log("robots", r.text.replace(/\n/g, " ; ").slice(0, 2500));
    const m = await get("https://www.parfumdreams.de/Sitemaps/Articles.de1.xml"), { locs } = parseSitemap(m.text); log("harita", m.status, locs.length, "izinli", locs.filter((u) => rb.allowed(u)).length, locs.slice(0, 5).join(" "));
    const w = locs.filter((u) => /sauvage|versace\/eros|good-girl|libre/i.test(u)); log("adlar", w.length, w.slice(0, 25).join(" "));
    const p = await get(w[0] ?? locs[0]); const lds = [...p.text.matchAll(/<script[^>]*ld\+json[^>]*>([\s\S]*?)<\/script>/g)].map((x) => x[1].slice(0, 2500)); log("ürün", p.status, w[0], "LD", lds.length, lds.join(" ## ").slice(0, 3000));
  }),
  run("allbeauty", async (log) => {
    const get = F(), r = await get("https://www.allbeauty.com/robots.txt"), rb = parseRobots(r.text); log("robots", r.text.replace(/\n/g, " ; ").slice(0, 3000));
    const ok = (u) => rb.allowed(u); log("izin", ok("https://www.allbeauty.com/products.json?limit=250&page=1"), ok("https://www.allbeauty.com/collections/fragrance/products.json?limit=250"), ok("https://www.allbeauty.com/products/x"));
    const h = await get("https://www.allbeauty.com/"); log("para", h.text.match(/Shopify\.currency\s*=\s*[^;]+/)?.[0], h.text.match(/Shopify\.country\s*=\s*[^;]+/)?.[0], "koleksiyonlar", [...new Set([...h.text.matchAll(/\/collections\/([a-z0-9-]+)/g)].map((x) => x[1]).filter((x) => /frag|perf|after|scent|eau/.test(x)))].slice(0, 40).join(" "));
  }),
]);
