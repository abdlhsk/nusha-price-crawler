// Liste sayfasındaki hazır ürün kayıtlarını okur: tek istekte onlarca ürün, ürün sayfası çekmeden ad, fiyat ve stok.
import { sizeFromText } from "./lib.mjs";

/** text[start] === "{" olan JSON nesnesini (iç içe ve tırnaklı içerikle) ayırıp çözer; bozuksa null. */
export function jsonObjectAt(text, start) {
  let depth = 0, inStr = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (c === "\\") i++; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) { try { return JSON.parse(text.slice(start, i + 1)); } catch { return null; } }
  }
  return null;
}

/** Beymen: {"productId":…,"displayName":…,"actualPrice":…,"productStatus":"in_stock"}. Sepet indirimi (secondPrice) fiyata yazılmaz. */
export function parseBeymenListing(html, origin) {
  const seen = new Map();
  for (const m of html.matchAll(/\{"productId":\d+,"displayName"/g)) {
    const p = jsonObjectAt(html, m.index);
    if (!p?.productUrl || !(p.actualPrice > 0) || seen.has(p.productId)) continue;
    const title = `${p.brandName ?? ""} ${p.displayName}`.trim();
    seen.set(p.productId, {
      product_url: new URL(p.productUrl, origin).href, external_id: String(p.productId), gtin: null, title_raw: title,
      size_ml: sizeFromText(p.displayName), price: p.actualPrice, currency: "TRY",
      in_stock: p.productStatus === "in_stock" && !p.isOutOfStock, source: "listing", basket_price: p.secondPrice || null,
    });
  }
  return [...seen.values()];
}
