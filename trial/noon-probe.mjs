// Deneme: noon.com, tarayıcımıza kendi adıyla yanıt veriyor mu? En çok 3 istek, veritabanına dokunmaz, 401/403/429'da durur.
import { Fetcher, parseRobots, jsonLdProducts } from "../scripts/prices/lib.mjs";
const f = new Fetcher({ useCache: false });
const show = (n, r) => console.log(n, "HTTP", r.status, "uzunluk", r.text.length, "başlık:", r.text.match(/<title[^>]*>([^<]*)/i)?.[1]?.slice(0, 120) ?? r.text.slice(0, 160).replace(/\s+/g, " "));
const rob = await f.get("https://www.noon.com/robots.txt", 10_000);
show("robots", rob);
if (rob.status !== 200) process.exit(0);
const robots = parseRobots(rob.text);
console.log("grup", robots.groupUsed, "yasak", robots.disallowCount, "bekleme", robots.crawlDelaySec);
for (const cc of ["saudi-en", "uae-en"]) {
  const u = `https://www.noon.com/${cc}/beauty/fragrance/eau-de-parfum/`;
  if (!robots.allowed(u)) { console.log(cc, "robots kapalı"); continue; }
  const r = await f.get(u, 10_000);
  show(cc, r);
  if ([401, 403, 429].includes(r.status) || r.status === 0) break;
  const i = r.text.search(/"(?:sale_price|price)"\s*:/);
  console.log("json-ld ürün", jsonLdProducts(r.text).length, "| fiyat alanı", (r.text.match(/sale_price/g) ?? []).length, "| ürün bağlantısı", new Set(r.text.match(/\/[A-Z0-9]{10,}\/p\//g) ?? []).size);
  if (i > 0) console.log("yapı:", r.text.slice(Math.max(0, i - 500), i + 300));
}
