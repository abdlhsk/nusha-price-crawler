// Ürün sayfasındaki hazır ürün kaydı (JSON-LD) ve boy bilgisi. Yalnızca ad, ml, fiyat, stok, barkod ve bağlantı alınır; fotoğraf, açıklama, yorum alınmaz.
import { jsonLdProducts, parsePrice, sizeFromText } from "./lib.mjs";

const list = (x) => (x === undefined || x === null ? [] : Array.isArray(x) ? x : [x]);
const inStock = (a) => /instock|limitedavailability/i.test(String(a ?? "")) && !/outofstock/i.test(String(a ?? ""));
const unescapeHtml = (t) => String(t ?? "").replace(/&#0*39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").trim();
const row = (x) => ({ gtin: null, currency: "EUR", ...x });
const gtinOf = (v) => (/^\d{8,14}$/.test(String(v ?? "")) ? String(v) : null);

/** Mağazanın bölümü satırlara yazılmaz, listenin yanında durur (departmentAgrees). */
const withDepartment = (department, rows) => Object.assign(rows, { department });

/** Primor: boy başına ayrı teklif (sku); ml, sayfadaki gs1 kaydında ya da fiyatın yanındaki "/ 100 ML" kutusunda. Parfüm bölümünde değilse null. */
export function parsePrimor(html, url) {
  const p = jsonLdProducts(html).find((x) => list(x.offers).length);
  if (!p) return [];
  if (p.category && !/perfume|parf[uü]m|profum|d[uü]ft/i.test(p.category)) return null;
  const sizes = new Map(), gtins = new Map();
  for (const m of html.matchAll(/#variant-([\w-]+)","gs1:productName":"[^"]*","gs1:netContent":\{[^}]*?"gs1:value":([\d.]+),"gs1:unitCode":"MLT"\}(?:,"gs1:gtin":"(\d+)")?/g)) {
    sizes.set(m[1], Number(m[2]));
    if (m[3]) gtins.set(m[1], m[3]);
  }
  const offers = list(p.offers);
  // Tek boylu ürün: ml, adın yanındaki kutuda yazar ("100 ml").
  const single = offers.length === 1 ? sizeFromText(p.name, html.match(/<span class="inline-block[^"]*border[^"]*">\s*(\d+(?:[.,]\d+)?\s*ml)\s*<\/span>/i)?.[1]) : null;
  const brand = unescapeHtml(typeof p.brand === "string" ? p.brand : p.brand?.name);
  return withDepartment(p.category, offers.flatMap((o) => {
    const sku = o.sku ?? p.sku ?? p.productID, price = parsePrice(o.price);
    if (!sku || !(price > 0)) return [];
    return [row({ product_url: url, external_id: String(sku), gtin: gtinOf(gtins.get(sku) ?? p.mpn), title_raw: `${brand} ${unescapeHtml(p.name)}`.trim(), size_ml: sizes.get(sku) ?? single, price, currency: o.priceCurrency ?? "EUR", in_stock: inStock(o.availability) })];
  }));
}

/** Perfumes & Companhia: sayfada seçili boyun fiyatı yazar; ml, o boyun adet kutusundaki adreste ("capacidade=100ml&pid=22891"). */
export function parsePerfumesCompanhia(html, url) {
  const p = jsonLdProducts(html).find((x) => list(x.offers).length);
  if (!p) return [];
  const crumbs = html.match(/"BreadcrumbList"[\s\S]{0,2000}?<\/script>/)?.[0];
  if (crumbs && !/\/pt\/perfumes\//.test(crumbs)) return null;
  const o = list(p.offers)[0], price = parsePrice(o.price), sku = String(p.sku ?? "");
  if (!sku || !(price > 0)) return [];
  const size = html.match(new RegExp(`capacidade=(\\d+(?:[.,]\\d+)?)\\s*ml&(?:amp;)?pid=${sku.replace(/\W/g, "\\$&")}\\b`, "i"))?.[1];
  return withDepartment(crumbs, [row({
    product_url: url, external_id: sku, gtin: gtinOf(p.gtin13), title_raw: `${unescapeHtml(p.brand?.name)} ${unescapeHtml(p.name)}`.trim(),
    size_ml: size ? Number(size.replace(",", ".")) : sizeFromText(p.name), price, currency: o.priceCurrency ?? "EUR", in_stock: inStock(o.availability),
  })]);
}

/** parfumdreams: ürün kaydında (ProductGroup) her boy ayrı satır; boy "50 ml" yazar. Şişe olmayan boylar (adet, set) alınmaz. */
export function parseParfumdreams(html, url) {
  const groups = [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)].flatMap(([, t]) => { try { return list(JSON.parse(t)); } catch { return []; } }).filter((x) => x["@type"] === "ProductGroup" || x["@type"] === "Product");
  return groups.flatMap((g) => list(g.hasVariant ?? g)).flatMap((v) => {
    const o = list(v.offers)[0], price = parsePrice(o?.price), size = String(v.size ?? o?.size ?? "").match(/^\s*(\d+(?:[.,]\d+)?)\s*ml\s*$/i)?.[1];
    if (!v.productID || !(price > 0) || !size) return [];
    return [row({ product_url: url, external_id: String(v.productID), gtin: gtinOf(v.gtin13), title_raw: unescapeHtml(v.name), size_ml: Number(size.replace(",", ".")), price, currency: o.priceCurrency ?? "EUR", in_stock: inStock(o.availability) })];
  });
}

/** Set, yedek ya da hediyeli paket: şişe fiyatı değildir ("… 90ml with Travel Spray Gift Set (Worth £188)"). */
const GIFT = /\b(sets?|gift|worth|refill|with|pouch|duo|bundle|collection)\b|\+|ml\s*&/i;

/** allbeauty (Shopify): koleksiyonun ürün listesi. Her ürün: {url, rows}; boy başlıkta ("100ml") ya da seçenek adında yazar. Setler alınmaz. */
export function parseShopifyList(text, origin, currency) {
  return JSON.parse(text).products.filter((p) => !GIFT.test(p.title)).map((p) => ({
    url: `${origin}/products/${p.handle}`,
    name: `${p.vendor} ${p.title}`,
    rows: p.variants.flatMap((v) => {
      const price = parsePrice(v.price);
      return price > 0 ? [row({ product_url: `${origin}/products/${p.handle}`, external_id: String(v.id), title_raw: p.title.toLowerCase().startsWith(p.vendor.toLowerCase()) ? p.title : `${p.vendor} ${p.title}`, size_ml: sizeFromText(v.title, p.title), price, currency, in_stock: v.available === true })] : [];
    }),
  }));
}
