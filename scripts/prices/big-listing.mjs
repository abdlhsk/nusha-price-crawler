// Liste sayfasındaki hazır ürün kayıtlarını okur: tek istekte onlarca ürün, ürün sayfası çekmeden ad, fiyat ve stok.
import { parsePrice, sizeFromText } from "./lib.mjs";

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

/** Koşulsuz "Sepette %30" gibi indirim; "2. ürüne", "3000 TL üzeri" gibi koşullular fiyata yazılmaz. */
const plainBasket = (t) => /^\s*sepette\b/i.test(t ?? "") && !/ürüne|ürünü|adet|üzeri|alana|kupon|kart/i.test(t);
const row = (x) => ({ gtin: null, currency: "TRY", source: "listing", ...x });

/** Beymen: {"productId":…,"actualPrice":…,"productPromotions":[{"campaignTitle":"Sepette %30","promotedPrice":…}]}. → {rows, total} */
export function parseBeymenListing(html, origin) {
  const seen = new Map();
  for (const m of html.matchAll(/\{"productId":\d+,"displayName"/g)) {
    const p = jsonObjectAt(html, m.index);
    if (!p?.productUrl || !(p.actualPrice > 0) || seen.has(p.productId)) continue;
    const promos = (p.productPromotions ?? []).filter((c) => c.showPrice && c.promotedPrice > 0 && c.promotedPrice < p.actualPrice && plainBasket(c.campaignTitle));
    const basket = promos.length ? Math.min(...promos.map((c) => c.promotedPrice)) : null;
    seen.set(p.productId, row({
      product_url: new URL(p.productUrl, origin).href, external_id: String(p.productId), title_raw: `${p.brandName ?? ""} ${p.displayName}`.trim(),
      size_ml: sizeFromText(p.displayName), price: basket ?? p.actualPrice, basket: basket !== null, in_stock: p.productStatus === "in_stock" && !p.isOutOfStock,
    }));
  }
  return { rows: [...seen.values()], total: Number(html.match(/"totalCount":(\d+)/)?.[1] ?? 0) };
}

function* nodes(x) { if (x && typeof x === "object") { if (!Array.isArray(x)) yield x; for (const v of Object.values(x)) yield* nodes(v); } }

/** Boyner: __NEXT_DATA__ içindeki ürünler. PriceInfo.CampaignType "bestOffer" sayfada "Sepette" yazan fiyattır. → {rows, total} */
export function parseBoynerListing(html, origin) {
  const raw = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  if (!raw) return { rows: [], total: 0 };
  let data; try { data = JSON.parse(raw); } catch { return { rows: [], total: 0 }; }
  const seen = new Map(); let total = 0;
  for (const n of nodes(data)) {
    if (Number(n.TotalCount) > total) total = Number(n.TotalCount);
    const path = n.PriceInfo?.Price && n.Title ? (n.Url ?? n.Colors?.[0]?.Url) : null;
    const id = path?.match(/-p-(\d+)/)?.[1], price = parsePrice(n.PriceInfo?.Price);
    if (!id || !(price > 0) || seen.has(id)) continue;
    seen.set(id, row({
      product_url: new URL(path.startsWith("/") || path.startsWith("http") ? path : `/${path}`, origin).href, external_id: id, title_raw: String(n.Title).trim(),
      size_ml: sizeFromText(n.Title), price, basket: n.PriceInfo.CampaignType === "bestOffer", in_stock: n.Stock === undefined || Number(n.Stock) > 0,
    }));
  }
  return { rows: [...seen.values()], total };
}
