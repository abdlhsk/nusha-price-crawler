// Liste sayfasındaki hazır ürün kayıtlarını okur: tek istekte onlarca ürün, ürün sayfası çekmeden ad, fiyat ve stok.
import { parsePrice, parseProductPage, sizeFromText } from "./lib.mjs";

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

const beymenBasket = (promotions, actual) => {
  const promos = promotions.filter((c) => c.showPrice && c.promotedPrice > 0 && c.promotedPrice < actual && plainBasket(c.campaignTitle));
  return promos.length ? Math.min(...promos.map((c) => c.promotedPrice)) : null;
};

/** Beymen ürün sayfası: liste kayması yüzünden görülmeyen ürün için. known: veritabanındaki satır (adı ve boyu oradan). Satışta değilse null. */
export function parseBeymenProduct(html, known) {
  const p = parseProductPage(html, known.product_url)[0];
  if (!p?.in_stock || !(p.price > 0)) return null;
  const promotions = [...html.matchAll(new RegExp(`\\{"productId":${known.external_id},"campaignId"`, "g"))].map((m) => jsonObjectAt(html, m.index)).filter(Boolean);
  const basket = beymenBasket(promotions, p.price);
  return row({ product_url: known.product_url, external_id: known.external_id, title_raw: known.title_raw, size_ml: known.size_ml, price: basket ?? p.price, basket: basket !== null, in_stock: true });
}

/** Beymen: {"productId":…,"actualPrice":…,"productPromotions":[{"campaignTitle":"Sepette %30","promotedPrice":…}]}. → {rows, total} */
export function parseBeymenListing(html, origin) {
  const seen = new Map();
  for (const m of html.matchAll(/\{"productId":\d+,"displayName"/g)) {
    const p = jsonObjectAt(html, m.index);
    if (!p?.productUrl || !(p.actualPrice > 0) || seen.has(p.productId)) continue;
    const basket = beymenBasket(p.productPromotions ?? [], p.actualPrice);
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

const unescapeHtml = (t) => t.replace(/&#0*39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");

/**
 * Cosmoland: "devamını yükle" yanıtı {html, hasMore, total}. Üstü çizili eski fiyat yazılmaz. Tükenen ürünün fiyatı boştur:
 * satır üretilmez, sayıya girer (count); daha önce yazılmışsa tam tur sonunda stokta yok olur. → {rows, total, count}
 */
export function parseCosmolandListing(text, origin) {
  let data; try { data = JSON.parse(text); } catch { return { rows: [], total: 0, count: 0 }; }
  const boxes = String(data.html ?? "").split(/data-barcode="/).slice(1), seen = new Map();
  for (const b of boxes) {
    const link = b.match(/item-product-name"[^>]*>\s*<a href="([^"]+)"[^>]*>([^<]+)</), url = link && new URL(link[1], origin).href;
    const id = url?.match(/-(\d+)$/)?.[1];
    const price = parsePrice(b.match(/item-product-price(?:Sale)?(?:\s[^"]*)?">\s*([\d.,]+)\s*TL/)?.[1]);
    if (!id || !(price > 0) || seen.has(id)) continue;
    const title = unescapeHtml(link[2]).trim();
    seen.set(id, row({
      product_url: url, external_id: id, title_raw: title, size_ml: sizeFromText(title), price, basket: false,
      in_stock: /addcartHome/.test(b), gtin: b.match(/^(\d{8,14})"/)?.[1] ?? null,
    }));
  }
  return { rows: [...seen.values()], total: Number(data.total) || 0, count: boxes.length };
}
