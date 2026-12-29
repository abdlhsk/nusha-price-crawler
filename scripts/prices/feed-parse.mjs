// Satış ortaklığı ağlarının ürün listesi (feed): CSV, YML (<offer>) ya da Google Merchant (<item>). Dosya büyük olabilir, parça parça okunur.
import { parsePrice, sizeFromText } from "./lib.mjs";

const unxml = (s) => s.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0*39;|&apos;/g, "'").replace(/&amp;/g, "&").trim();
const tag = (xml, ...names) => { for (const n of names) { const m = xml.match(new RegExp(`<(?:g:)?${n}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:g:)?${n}>`, "i")); if (m) return unxml(m[1]); } return ""; };

/** Metin parçalarından ham kayıtlar üretir: {id, name, brand, price, currency, available, url, gtin, category}. */
export async function* feedRecords(chunks) {
  let buf = "", mode = null, header = null, delim = ";", categories = new Map();
  let row = [], cell = "", quoted = false, wasQuote = false; // CSV durumu parçalar arasında korunur
  const csvRecord = (cells) => {
    if (!header) { header = cells.map((c) => c.replace(/^\uFEFF/, "").trim().toLowerCase()); return null; }
    const get = (...names) => { for (const n of names) { const i = header.indexOf(n); if (i >= 0 && cells[i]) return cells[i].trim(); } return ""; };
    return { id: get("id", "offer_id", "sku"), name: get("name", "title", "model"), brand: get("vendor", "brand"), price: get("sale_price", "price"), currency: get("currencyid", "currency"), available: get("available", "availability"), url: get("url", "link"), gtin: get("gtin", "barcode", "ean"), category: get("category", "categoryid", "product_type") };
  };
  for await (const chunk of chunks) {
    buf += chunk;
    if (!mode) {
      if (buf.length < 200 && !/\n/.test(buf)) continue;
      mode = /^\uFEFF?\s*</.test(buf) ? "xml" : "csv";
      if (mode === "csv") { const first = buf.slice(0, buf.indexOf("\n") >= 0 ? buf.indexOf("\n") : undefined); delim = [";", "\t", ",", "|"].sort((a, b) => first.split(b).length - first.split(a).length)[0]; }
    }
    if (mode === "xml") {
      for (const m of buf.matchAll(/<category\s+id="([^"]+)"[^>]*>([^<]*)<\/category>/g)) categories.set(m[1], unxml(m[2]));
      let end = 0;
      for (const m of buf.matchAll(/<(offer|item)(\s[^>]*)?>([\s\S]*?)<\/\1>/g)) {
        end = m.index + m[0].length;
        const attr = (n) => m[2]?.match(new RegExp(`\\s${n}="([^"]*)"`))?.[1] ?? "", x = m[3], price = tag(x, "sale_price") || tag(x, "price"), cat = tag(x, "categoryId", "product_type", "google_product_category");
        yield { id: attr("id") || tag(x, "id"), name: tag(x, "name", "title", "model"), brand: tag(x, "vendor", "brand"), price, currency: tag(x, "currencyId") || price.match(/[A-Z]{3}/)?.[0] || "", available: attr("available") || tag(x, "availability"), url: tag(x, "url", "link"), gtin: tag(x, "barcode", "gtin"), category: categories.get(cat) ?? cat };
      }
      buf = end ? buf.slice(end) : buf.length > 5_000_000 ? buf.slice(-100_000) : buf;
    } else {
      for (const ch of buf) {
        if (wasQuote) { wasQuote = false; if (ch === '"') { cell += '"'; continue; } quoted = false; }
        if (quoted) { if (ch === '"') wasQuote = true; else cell += ch; continue; }
        if (ch === '"' && cell === "") { quoted = true; continue; }
        if (ch === delim) { row.push(cell); cell = ""; continue; }
        if (ch === "\n") { row.push(cell.replace(/\r$/, "")); cell = ""; const r = row.length > 1 ? csvRecord(row) : null; row = []; if (r) yield r; continue; }
        cell += ch;
      }
      buf = "";
    }
  }
  if (mode === "csv" && (cell || row.length)) { row.push(cell); const r = csvRecord(row); if (r) yield r; }
}

const OUT = /^(false|0|no|out[ _-]?of[ _-]?stock|sold ?out|discontinued)$/i;
/** Ham kayıt → store_offers satırı. Para birimi ülkeninki değilse, fiyat ya da adres yoksa null. */
export function feedRow(r, currency) {
  const price = parsePrice(r.price), cur = (r.currency || "").toUpperCase();
  if (!r.id || !r.name || !(price > 0) || cur !== currency || !/^https:\/\/[^/\s]+\//.test(r.url)) return null;
  const title = r.brand && !r.name.toLowerCase().includes(r.brand.toLowerCase()) ? `${r.brand} ${r.name}` : r.name;
  return { product_url: r.url, external_id: r.id, gtin: /^\d{8,14}$/.test(r.gtin) ? r.gtin : null, title_raw: title, size_ml: sizeFromText(r.name), price, currency: cur, in_stock: !OUT.test(r.available) };
}

/** İngilizce ürün adı → eşleştirmenin bildiği biçim. Konsantrasyondan ya da ml'den SONRA gelen "for men" cinsiyettir; önce gelen ("Eternity For Men EDT") adın parçasıdır. */
export function feedName(title) {
  const t = String(title).replace(/\beau de perfume\b/gi, "Eau de Parfum").replace(/[()]/g, " ").replace(/\s+/g, " ");
  const at = t.search(/\b(?:edp|edt|edc|extrait|eau de \w+|parfum|\d+(?:[.,]\d+)?\s*ml)\b/i);
  if (at < 0) return t;
  return t.slice(0, at) + t.slice(at).replace(/\b(?:for|pour)\s+(?:men|man|him|homme)\b/gi, "erkek").replace(/\b(?:for|pour)\s+(?:women|woman|her|femme|ladies)\b/gi, "kadin").replace(/\bunisex\b|\bfor (?:men|women) (?:and|&) (?:men|women)\b/gi, "");
}

/** Pazaryerinde aynı parfümü çok satıcı satar: parfüm ve boy başına stoktaki en ucuz satır kalır (veritabanı şişmesin). */
export function cheapestPerSize(rows) {
  const best = new Map();
  for (const r of rows) { const k = `${r.perfume_id}|${r.size_ml}`, b = best.get(k); if (r.in_stock && (!b || r.price < b.price)) best.set(k, r); }
  return [...best.values()];
}
