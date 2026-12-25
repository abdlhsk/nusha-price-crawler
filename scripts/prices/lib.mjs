// Fiyat tarayıcısının yardımcıları: robots.txt, HTTP (nazik, tek istek), sitemap, JSON-LD/meta ayrıştırma, ml, eşleştirme.
import { createHash } from "node:crypto";
import { mkdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const UA = "AlternatifParfumBot/0.1 (+https://nushafragrance.com)";
export const BOT_TOKEN = "alternatifparfumbot";
const HERE = dirname(fileURLToPath(import.meta.url));
export const CACHE_DIR = join(HERE, ".cache");
export const OUT_DIR = join(HERE, "out");
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Türkçe duyarlı normalleştirme (src/lib/text.ts ile aynı mantık). */
export function normalizeTr(s) {
  return String(s)
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// ── Nazik HTTP: aynı anda tek istek, istekler arasında mağazanın gecikmesi, disk önbelleği ──
export class Fetcher {
  constructor({ useCache = true } = {}) {
    this.useCache = useCache;
    this.lastAt = new Map(); // host -> son istek zamanı
    this.requests = 0;
    mkdirSync(CACHE_DIR, { recursive: true });
  }

  cachePath(url) {
    return join(CACHE_DIR, createHash("sha1").update(url).digest("hex") + ".json");
  }

  /** {status, text, fromCache}. delayMs: aynı hosta iki istek arası en az bekleme. Önbellekten gelen yanıt siteye istek sayılmaz. */
  async get(url, delayMs) {
    const file = this.cachePath(url);
    if (this.useCache && existsSync(file)) {
      const c = JSON.parse(readFileSync(file, "utf8"));
      if (Date.now() - c.at < CACHE_TTL_MS) return { status: c.status, text: c.text, fromCache: true };
    }
    const host = new URL(url).host;
    const wait = (this.lastAt.get(host) ?? 0) + delayMs - Date.now();
    if (wait > 0) await sleep(wait);
    let status = 0, text = "";
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.5", "Accept-Language": "tr,en;q=0.8" },
        redirect: "follow",
        signal: AbortSignal.timeout(30_000),
      });
      status = res.status;
      const buf = Buffer.from(await res.arrayBuffer());
      const gz = buf[0] === 0x1f && buf[1] === 0x8b;
      text = (gz ? gunzipSync(buf) : buf).toString("utf8");
    } catch (e) {
      status = 0;
      text = String(e?.message ?? e);
    }
    this.lastAt.set(host, Date.now());
    this.requests++;
    if (status !== 0) writeFileSync(file, JSON.stringify({ at: Date.now(), status, text: text.slice(0, 3_000_000) }));
    return { status, text, fromCache: false };
  }
}

// ── robots.txt ──
function ruleToRegex(p) {
  const esc = p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp("^" + esc.replace(/\\\$$/, "$"));
}

export function parseRobots(text) {
  const groups = [];
  const sitemaps = [];
  let cur = null, sawRule = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    if (!line) continue;
    const i = line.indexOf(":");
    if (i < 0) continue;
    const k = line.slice(0, i).trim().toLowerCase(), v = line.slice(i + 1).trim();
    if (k === "sitemap") { sitemaps.push(v); continue; }
    if (k === "user-agent") {
      if (!cur || sawRule) { cur = { agents: [], rules: [], delay: null }; groups.push(cur); sawRule = false; }
      cur.agents.push(v.toLowerCase());
    } else if (cur && (k === "disallow" || k === "allow")) {
      sawRule = true;
      if (v) cur.rules.push({ allow: k === "allow", re: ruleToRegex(v), len: v.length });
    } else if (cur && k === "crawl-delay") {
      sawRule = true;
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) cur.delay = n;
    }
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== "*" && BOT_TOKEN.includes(a.replace(/\/.*/, ""))));
  const chosen = mine.length ? mine : groups.filter((g) => g.agents.includes("*"));
  const rules = chosen.flatMap((g) => g.rules);
  const delay = chosen.map((g) => g.delay).find((d) => d !== null) ?? null;
  return {
    sitemaps,
    crawlDelaySec: delay,
    groupUsed: mine.length ? BOT_TOKEN : chosen.length ? "*" : "(kural yok)",
    disallowCount: rules.filter((r) => !r.allow).length,
    allowed(urlStr) {
      const u = new URL(urlStr);
      const path = u.pathname + u.search;
      let best = null;
      for (const r of rules) if (r.re.test(path) && (!best || r.len > best.len || (r.len === best.len && r.allow))) best = r;
      return best ? best.allow : true;
    },
  };
}

// ── Sitemap ──
export function parseSitemap(xml) {
  const isIndex = /<sitemapindex/i.test(xml);
  const locs = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\s]+?)\s*(?:\]\]>)?\s*<\/loc>/gi)].map((m) => decodeXml(m[1]));
  return { isIndex, locs };
}
const decodeXml = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");

const NON_PRODUCT = /\/(blog|kategori|category|categories|marka|brand|brands|sayfa|page|pages|iletisim|contact|hakkimizda|about|sepet|cart|uye|account|login|kampanya|collections?|tag|etiket|search|arama|siparis|gizlilik|iade|sss|faq)(\/|$|\?)/i;
export const looksLikeProductUrl = (u) => !NON_PRODUCT.test(new URL(u).pathname + "/");

// ── Ürün sayfası ayrıştırma ──
const ML_RE = /(\d+(?:[.,]\d+)?)\s*ml\b/i;
export function sizeFromText(...texts) {
  for (const t of texts) {
    const m = t && String(t).match(ML_RE);
    if (m) return Number(m[1].replace(",", "."));
  }
  return null;
}

export function parsePrice(v) {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let s = String(v).replace(/[^\d.,]/g, "");
  if (!s) return null;
  const lastDot = s.lastIndexOf("."), lastComma = s.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) s = lastDot > lastComma ? s.replace(/,/g, "") : s.replace(/\./g, "").replace(",", ".");
  else if (lastComma >= 0) s = /,\d{1,2}$/.test(s) ? s.replace(",", ".") : s.replace(/,/g, "");
  else if (/\.\d{3}$/.test(s) && (s.match(/\./g) || []).length >= 1 && !/\.\d{1,2}$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const typesOf = (n) => [].concat(n?.["@type"] ?? []).map(String);
const asArray = (x) => (x === undefined || x === null ? [] : Array.isArray(x) ? x : [x]);

function* walk(node) {
  if (Array.isArray(node)) { for (const x of node) yield* walk(x); return; }
  if (node && typeof node === "object") {
    yield node;
    for (const v of Object.values(node)) if (v && typeof v === "object") yield* walk(v);
  }
}

export function jsonLdProducts(html) {
  const out = [];
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data;
    try { data = JSON.parse(m[1].trim()); } catch { continue; }
    for (const n of walk(data)) if (typesOf(n).some((t) => t === "Product" || t === "ProductGroup")) out.push(n);
  }
  // Aynı Product birden çok yerde geçebilir; sku+name ile tekilleştir.
  const seen = new Set();
  return out.filter((p) => { const k = `${p.sku ?? ""}|${p.name ?? ""}|${typesOf(p)}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

const inStockOf = (a) => /instock|onlineonly|limitedavailability|preorder\b/i.test(String(a ?? "")) && !/outofstock|soldout|discontinued/i.test(String(a ?? ""));

function offersOf(product) {
  const list = [];
  for (const o of asArray(product.offers)) {
    if (typesOf(o).includes("AggregateOffer") && o.offers) list.push(...asArray(o.offers));
    else list.push(o);
  }
  return list;
}

function meta(html, ...names) {
  for (const n of names) {
    const re = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${n.replace(/[:.]/g, "\\$&")}["'][^>]*>`, "i");
    const tag = html.match(re)?.[0];
    const c = tag?.match(/content=["']([^"']*)["']/i)?.[1];
    if (c) return decodeXml(c);
  }
  return null;
}

/** Bir ürün sayfasından varyant başına satır çıkarır. */
export function parseProductPage(html, pageUrl) {
  const rows = [];
  const base = (p, o, idx) => {
    const title = String(o?.name && o.name !== p.name ? `${p.name} ${o.name}` : p.name ?? "").trim();
    const gtin = o?.gtin13 ?? o?.gtin ?? o?.gtin14 ?? o?.gtin12 ?? o?.gtin8 ?? p.gtin13 ?? p.gtin ?? null;
    const ext = o?.sku ?? o?.mpn ?? (asArray(p.offers).length > 1 ? o?.url ?? `${p.sku ?? ""}#${idx}` : p.sku ?? p.productID ?? p.mpn) ?? pageUrl;
    return {
      product_url: (typeof o?.url === "string" && o.url.startsWith("http") ? o.url : null) ?? pageUrl,
      external_id: String(ext),
      gtin: gtin ? String(gtin) : null,
      title_raw: title,
      size_ml: sizeFromText(o?.name, o?.sku, p.name, title),
      price: parsePrice(o?.price ?? o?.lowPrice),
      currency: o?.priceCurrency ?? null,
      in_stock: inStockOf(o?.availability),
      source: "jsonld",
    };
  };
  for (const p of jsonLdProducts(html)) {
    const variants = asArray(p.hasVariant);
    if (variants.length) {
      variants.forEach((v, i) => { const os = offersOf(v); (os.length ? os : [undefined]).forEach((o) => rows.push(base({ ...p, ...v, offers: v.offers }, o, i))); });
    } else {
      const os = offersOf(p);
      // DecantALL: teklif adı yok; "3 ml / 5 ml / ..." seçenekleri teklifle aynı sırada. Sayılar tutuyorsa sırayla eşle.
      const mls = [...html.matchAll(/class="variant-name">\s*(\d+(?:[.,]\d+)?)\s*ml\s*</gi)].map((m) => Number(m[1].replace(",", ".")));
      (os.length ? os : [undefined]).forEach((o, i) => {
        const row = base(p, o, i);
        if (row.size_ml === null && os.length > 1 && mls.length === os.length) row.size_ml = mls[i];
        if (o?.url && /[?&]vid=/.test(o.url)) row.external_id = o.url.match(/[?&]vid=([^&]+)/)[1];
        rows.push(row);
      });
    }
  }
  const usable = rows.filter((r) => r.title_raw && r.price !== null);
  if (usable.length) return usable;

  // Yedek 1: Ideasoft tarzı microdata (Dekant Parfüm / Dekant Doktoru). Sayfada yalnızca "başlayan" (en küçük boy) fiyatı statik gelir;
  // boy başına fiyat JS ile yüklenir, ek istek gerektirir → tek satır: en küçük boy + başlangıç fiyatı.
  const mdPrice = parsePrice(html.match(/<meta[^>]+itemprop=["']price["'][^>]*content=["']([^"']*)["']/i)?.[1]);
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]?.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  if (mdPrice !== null && h1) {
    const sizes = [...html.matchAll(/data-option-title=["']\s*(\d+(?:[.,]\d+)?)\s*ml/gi)].map((m) => Number(m[1].replace(",", "."))).filter((n) => n > 0);
    const av = html.match(/itemprop=['"]availability['"][^>]*href=['"]([^'"]+)['"]/i)?.[1];
    return [{
      product_url: pageUrl, external_id: pageUrl, gtin: null, title_raw: decodeXml(h1),
      size_ml: sizes.length ? Math.min(...sizes) : sizeFromText(h1),
      price: mdPrice, currency: html.match(/itemprop=["']priceCurrency["'][^>]*content=["']([^"']*)["']/i)?.[1] ?? "TRY",
      in_stock: inStockOf(av), source: "microdata-from-price", sizes_ml: sizes,
    }];
  }

  // Yedek 2: meta etiketleri
  const price = parsePrice(meta(html, "product:price:amount", "og:price:amount", "price"));
  const title = meta(html, "og:title") ?? html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim() ?? "";
  if (price === null || !title) return [];
  const av = meta(html, "product:availability", "og:availability", "availability");
  return [{
    product_url: pageUrl, external_id: pageUrl, gtin: null, title_raw: decodeXml(title), size_ml: sizeFromText(title),
    price, currency: meta(html, "product:price:currency", "og:price:currency", "priceCurrency"), in_stock: av ? inStockOf(av) : false, source: "meta",
  }];
}

// ── Eşleştirme (marka + ad, basit) ──
const NOISE = new Set(["dekant", "decant", "ml", "tester", "sample", "numune", "orijinal", "original", "kutulu", "set", "tl", "adet", "mini"]);

export function buildIndex(perfumes) {
  return perfumes.map((p) => ({ id: p.id, tokens: [...new Set(normalizeTr(p.search_text).split(" ").filter(Boolean))] }));
}

export function matchTitle(index, title) {
  const clean = normalizeTr(String(title).replace(ML_RE, " "));
  const tokens = [...new Set(clean.split(" ").filter((t) => t && !NOISE.has(t) && !/^\d+$/.test(t)))];
  const set = new Set(tokens);
  let best = null;
  for (const p of index) {
    if (p.tokens.length < 2 || !p.tokens.every((t) => set.has(t))) continue;
    const score = p.tokens.length / Math.max(tokens.length, 1);
    if (!best || p.tokens.length > best.n || (p.tokens.length === best.n && score > best.score)) best = { id: p.id, n: p.tokens.length, score };
  }
  if (!best || best.score < 0.6) return { perfume_id: null, match_method: null, match_score: null };
  return { perfume_id: best.id, match_method: best.score >= 0.999 ? "exact" : "fuzzy", match_score: Math.round(best.score * 100) / 100 };
}

// ── URL slug'ından eşleştirme (sitemap'teki ürün adresinden, sayfa çekmeden) ──
// Varyant sözcükleri: slug'da fazladan geçiyorsa (ve parfüm adında yoksa) FARKLI ürün sayılır, eşleştirilmez.
const VARIANT_WORDS = new Set(["absolu", "absolue", "absolute", "intense", "intens", "intensely", "elixir", "extreme", "extrait", "cologne", "concentree", "noir", "sport", "night", "nuit", "royal", "limited", "edition", "collector", "flanker", "private", "reserve", "legend", "gold", "silver", "black", "white", "red", "blue", "forever", "essence"]);
// Slug'da fazladan geçmesi eşleşmeyi bozmayan sözcükler (konsantrasyon etiketi, boy, "dekant" vb.).
const CONC_WORDS = new Set(["edt", "edp", "edc", "eau", "toilette", "parfum", "de", "pour", "tester", "decant", "dekant", "ml", "set", "sample", "numune", "mini", "deluxe", "travel", "vintage", "orijinal", "original", "kutulu"]);
const TRAILING = new Set(["edp", "edt", "tester", "decant", "dekant", "ml", "set", "sample", "numune", "mini", "deluxe", "travel", "vintage", "orijinal", "original", "kutulu"]);
const isYear = (t) => /^(19|20)\d\d$/.test(t);
/** Ad sözcükleri. Marka sitede "Rabanne", mağazalarda "Paco Rabanne": "paco" atılır. */
const words = (s) => { const t = normalizeTr(s).split(" ").filter(Boolean); return t.filter((x, i) => !(x === "paco" && t[i + 1] === "rabanne")); };

const CONC_PHRASES = [["edp", ["eau", "de", "parfum"]], ["edt", ["eau", "de", "toilette"]], ["edc", ["eau", "de", "cologne"]]];
/**
 * Konsantrasyonu addan ayırır: "edp" ile "eau de parfum" aynı sayılır. Sondaki "parfum" / "le parfum" da konsantrasyondur;
 * "extrait de parfum" gibi kalıplar adın parçasıdır, ayrılmaz.
 * @returns {{concs: string[], le: boolean, base: string[]}} concs: öncelik sırasıyla ("parfum edp" yazılmışsa önce parfum)
 */
function splitConcentration(tokens) {
  const concs = [];
  let base = tokens, le = false;
  let last = base.length - 1;
  while (last >= 0 && (/^\d+$/.test(base[last]) || TRAILING.has(base[last]))) last--;
  if (last > 2 && base[last - 1] === "pour" && base[last - 2] === "parfum") last -= 2; // "guilty parfum pour homme" = "guilty pour homme parfum"
  if (last > 0 && base[last] === "parfum" && base[last - 1] !== "de") {
    le = base[last - 1] === "le";
    base = base.filter((_, i) => i !== last && !(le && i === last - 1));
    concs.push("parfum");
  }
  for (const [conc, phrase] of CONC_PHRASES) {
    const before = base.length;
    base = base.filter((t) => t !== conc);
    const i = base.findIndex((_, k) => phrase.every((w, n) => base[k + n] === w));
    if (i >= 0) base = [...base.slice(0, i), ...base.slice(i + phrase.length)];
    if (base.length < before) concs.push(conc);
  }
  return { concs, le, base };
}

export function buildSlugIndex(perfumes) {
  return perfumes.map((p) => {
    const all = words(p.search_text);
    const { concs, le, base } = splitConcentration(all.filter((t) => !isYear(t)));
    const req = [...new Set(base)];
    // Adı yalnızca marka olan parfüm ("Bottega Veneta" / marka Bottega Veneta): kimliği markadan ibaret, her marka ürününe yapışmasın.
    const brand = new Set(normalizeTr(p.brands?.name ?? "").split(" ").filter(Boolean));
    const nameOnlyEmpty = brand.size > 0 && req.every((t) => brand.has(t));
    return { id: p.id, req, conc: concs[0] ?? null, le, years: all.filter(isYear), text: p.search_text, nameOnlyEmpty };
  }).filter((p) => p.req.length + (p.conc ? 1 : 0) >= 2);
}

/** Ürün adresinin son parçası (slug). */
export const slugOfUrl = (u) => decodeURIComponent(new URL(u).pathname.split("/").filter(Boolean).pop() ?? "");

const noMatch = (reason, match_score = null) => ({ perfume_id: null, match_method: null, match_score, reason });

/** Aynı ad ve konsantrasyondan birden çok sürüm varsa: önce slug'daki yıl, sonra yılı yazmayan sürüm. Başka yılın sürümü seçilmez. */
function pickVersion(list, years) {
  const exact = list.filter((c) => c.years.some((y) => years.includes(y)));
  if (exact.length) return exact;
  const plain = list.filter((c) => !c.years.length);
  return plain.length ? plain : years.length ? [] : list;
}

/**
 * Önce ad (konsantrasyonsuz) en uzun eşleşen parfümler bulunur, sonra aralarından konsantrasyona göre seçilir:
 * aynı konsantrasyon varsa o; yoksa konsantrasyonu yazmayan ana parfüm; ikisi de yoksa eşleşme yok.
 * @returns {{perfume_id:number|null, match_method:string|null, match_score:number|null, reason?:string}}
 */
export function matchSlug(index, slug) {
  const toks = words(slug.replace(/[-_]+/g, " "));
  const { concs, le, base } = splitConcentration(toks);
  const years = toks.filter(isYear);
  const set = new Set(base); // "eau de parfum"daki "eau" ada sayılmaz: "Sauvage Eau de Parfum", "Eau Sauvage" değildir
  const cands = index.filter((p) => p.req.every((t) => set.has(t)));
  if (!cands.length) return noMatch("eşleşen parfüm yok");
  const maxLen = Math.max(...cands.map((c) => c.req.length));
  const longest = cands.filter((c) => c.req.length === maxLen);
  const plain = longest.filter((c) => c.conc === null);
  let best = [];
  // Yıl birebir tutuyorsa ve konsantrasyon çelişmiyorsa yıl kazanır ("L'Heure Bleue 2026").
  if (years.length) best = longest.filter((c) => (c.conc === null || concs.includes(c.conc)) && c.years.some((y) => years.includes(y)));
  for (const conc of concs) {
    if (best.length) break;
    const same = longest.filter((c) => c.conc === conc);
    best = pickVersion(same.some((c) => c.le === le) ? same.filter((c) => c.le === le) : same, years); // "Le Parfum" ile "Parfum" ayrıysa ayrı kalır
  }
  if (!best.length) best = plain;
  if (!best.length) return noMatch(`konsantrasyon farkı: ${concs[0] ?? "yazmıyor"}`);
  if (new Set(best.map((b) => b.id)).size > 1) return noMatch(`belirsiz (${best.length} aday)`);
  const p = best[0];
  const extra = toks.filter((t) => !p.req.includes(t) && !/^\d+$/.test(t) && !(p.le && t === "le"));
  const variant = extra.filter((t) => VARIANT_WORDS.has(t) && !(t === "cologne" && p.conc === "edc"));
  if (variant.length) return noMatch(`varyant farkı: ${variant.join(",")}`);
  const rest = extra.filter((t) => !CONC_WORDS.has(t) && !(t === "cologne" && p.conc === "edc"));
  const score = Math.round((p.req.length / (p.req.length + rest.length)) * 100) / 100;
  if (p.nameOnlyEmpty && rest.length) return noMatch(`adı yalnızca marka olan parfüme yapışma: ${rest.join(",")}`, score);
  if (score < 0.75) return noMatch(`fazla sözcük: ${rest.join(",")}`, score);
  return { perfume_id: p.id, match_method: score >= 0.999 ? "exact" : "fuzzy", match_score: score };
}
