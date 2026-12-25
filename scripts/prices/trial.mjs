#!/usr/bin/env node
// Büyük mağazalarda küçük deneme: mağaza başına en fazla 5 ürün sayfası ve en fazla 4 sitemap dosyası.
// Veritabanına bağlanmaz, secret kullanmaz, dosyaya fiyat yazmaz; sonucu yalnızca loga basar.
import { Fetcher, UA, jsonLdProducts, looksLikeProductUrl, parseProductPage, parseRobots, parseSitemap } from "./lib.mjs";
import { BIG_STORES } from "./big-stores.mjs";
import { parseBeymenListing } from "./big-listing.mjs";
import { isPerfumeSlug, productSlug } from "./big-match.mjs";

const PAGES = 5, MAPS = 3;
const KNOWN = /sauvage|eros|la-vie-est-belle|black-opium|libre|good-girl|aventus|invictus|acqua-di-gio|bleu/i;
const only = process.argv.slice(2);
const fetcher = new Fetcher();
const log = (...a) => console.log(...a);

/** Bir ürün sayfasını çekip okunan satırları loga basar; mağaza durdurulmalıysa false döner. */
async function showProduct(u, delay, stop) {
  const r = await fetcher.get(u, delay);
  if (r.status !== 200) { if (stop(r, u)) { log("  mağaza durduruldu"); return false; } return true; }
  const rows = parseProductPage(r.text, u), ld = jsonLdProducts(r.text);
  log(`  • ${u}`);
  for (const x of rows) log(`    ${x.title_raw} | ${x.size_ml ?? "?"} ml | ${x.price} ${x.currency} | ${x.in_stock ? "stokta" : "yok"} | ${x.source}`);
  log(`    ham: ${r.text.length} karakter, jsonld=${ld.length}, teklif=${JSON.stringify(ld[0]?.offers ?? null).slice(0, 500)}`);
  if (!rows.length) log(`    title=${r.text.match(/<title[^>]*>([^<]*)/i)?.[1]?.trim()} meta=${(r.text.match(/<meta[^>]+(price|availability)[^>]*>/gi) ?? []).slice(0, 4).join(" ")}`);
  return true;
}

for (const s of BIG_STORES.filter((x) => !only.length || only.includes(x.key))) {
  log(`\n▶ ${s.name}`);
  if (!s.enabled) { log("  kapalı, istek atılmadı"); continue; }
  const stop = (r, url) => { if (r.status === 200) return false; log(`  ! ${url}: HTTP ${r.status}${r.status === 0 ? ` ${r.text}` : ""}`); return [0, 401, 403, 429, 503].includes(r.status); };
  const rob = await fetcher.get(`${s.origin}/robots.txt`, s.minDelaySec * 1000);
  if (rob.status !== 200) { stop(rob, "robots.txt"); log("  robots okunamadı, mağaza atlandı"); continue; }
  const robots = parseRobots(rob.text);
  const delay = Math.max(robots.crawlDelaySec ?? 0, s.minDelaySec) * 1000;
  log(`  robots: grup=${robots.groupUsed}, yasak kural=${robots.disallowCount}, bekleme=${delay / 1000} sn, sitemap=${robots.sitemaps.join(" ")}`);
  const isProduct = (u) => (s.productRe ? s.productRe.test(u) : looksLikeProductUrl(u)) && robots.allowed(u);
  const rank = (u) => (/en\/|image/.test(u) ? 9 : /parfum|kozmetik|cosmetic/i.test(u) ? 0 : /product|urun/i.test(u) ? 1 : 2);
  if (s.listing) { // tek liste sayfası; trialPages varsa ondan seçilen ürün sayfaları
    if (!robots.allowed(s.listing)) { log("  liste sayfası robots'ta kapalı"); continue; }
    const r = await fetcher.get(s.listing, delay);
    if (r.status !== 200) { stop(r, s.listing); continue; }
    const links = [...new Set([...r.text.matchAll(/href="([^"?#]+)"/g)].map((m) => { try { return new URL(m[1], s.origin).href; } catch { return ""; } }))].filter((u) => u && isProduct(u));
    log(`  liste: ${r.text.length} karakter, ürün bağlantısı ${links.length}, parfüm ${links.filter((u) => isPerfumeSlug(productSlug(u))).length}`);
    if (s.key === "beymen") {
      const rows = parseBeymenListing(r.text, s.origin);
      log(`  listeden okunan: ${rows.length}, fiyatlı ${rows.filter((x) => x.price).length}, ml'li ${rows.filter((x) => x.size_ml).length}, stokta ${rows.filter((x) => x.in_stock).length}, sepet fiyatı olan ${rows.filter((x) => x.basket_price).length}`);
      for (const x of rows.slice(0, 5)) log(`    ${x.title_raw} | ${x.size_ml ?? "?"} ml | ${x.price} TRY | ${x.in_stock ? "stokta" : "yok"}`);
    } else {
      links.forEach((u) => log(`    ${productSlug(u)}`));
      const i = links[0] ? r.text.lastIndexOf(new URL(links[0]).pathname) : -1;
      log(`    ham parça: ${r.text.slice(Math.max(0, i - 1200), i + 1200).replace(/\s+/g, " ")}`);
    }
    for (const u of links.filter((x) => isPerfumeSlug(productSlug(x))).slice(0, s.trialPages ?? 0)) if (!(await showProduct(u, delay, stop))) break;
    continue;
  }
  let queue = robots.sitemaps.length ? [...robots.sitemaps] : [`${s.origin}/sitemap.xml`];
  const urls = new Set();
  let stopped = false;
  for (let n = 0; queue.length && n < MAPS; n++) {
    queue.sort((a, b) => rank(a) - rank(b));
    const u = queue.shift();
    const r = await fetcher.get(u, delay);
    if (r.status !== 200) { stopped = stop(r, u); if (stopped) break; continue; }
    const sm = parseSitemap(r.text);
    if (sm.isIndex || sm.locs.every((l) => /\.xml(\.gz)?$/.test(l))) { queue.push(...sm.locs); log(`  ${u}: ${sm.locs.length} alt dosya, örnek: ${sm.locs.slice(0, 12).join(" ")}`); }
    else { const p = sm.locs.filter(isProduct); p.forEach((x) => urls.add(x)); log(`  ${u}: ${sm.locs.length} adres, ürün ${p.length}, parfüm ${p.filter((x) => isPerfumeSlug(productSlug(x))).length}, örnek: ${sm.locs.slice(0, 3).join(" ")}`); }
  }
  if (stopped) { log("  mağaza durduruldu"); continue; }
  const perfumes = [...urls].filter((u) => isPerfumeSlug(productSlug(u)));
  log(`  örnek adlar: ${perfumes.filter((_, i) => i % Math.ceil(perfumes.length / 150 || 1) === 0).map(productSlug).join(" ")}`);
  const pick = [...perfumes.filter((u) => KNOWN.test(u)), ...perfumes.filter((u) => !KNOWN.test(u))].slice(0, PAGES);
  log(`  çekilmeyen sitemap: ${queue.length}; parfüm adresi ${perfumes.length}`);
  for (const u of pick) if (!(await showProduct(u, delay, stop))) break;
}
log(`\nUA: ${UA}; toplam istek: ${fetcher.requests}`);
