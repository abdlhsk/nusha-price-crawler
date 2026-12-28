// Arama sonucundaki bir pazaryeri sayfası hangi parfümün ürün sayfası? Mağazalara istek atılmaz; yalnızca sonucun adresi ve başlığı okunur.
import { VARIANT_WORDS, brandVariants, normalizeTr } from "../prices/lib.mjs";

/** Kaynak → alan adı ve ürün sayfası kalıbı (kategori, marka ve arama sayfaları sayılmaz). */
export const MARKETS = {
  trendyol: { host: "trendyol.com", product: /-p-\d+\/?$/ },
  hepsiburada: { host: "hepsiburada.com", product: /-pm?-[a-z0-9]+(-yorumlari)?\/?$/i },
  amazon: { host: "amazon.com.tr", product: /\/(dp|gp\/product)\/[A-Z0-9]{10}/ },
  n11: { host: "n11.com", product: /^\/urun\/|-P\d+\/?$/ },
};

const DUPE = /\b(muadil\w*|benzer\w*|alternatif\w*|tipi|esinlen\w*|inspired|dekant\w*|decant\w*|numune|sample|acik parfum|kokusu|cagris\w*)\b/;
const NOT_PERFUME = /\b(deodorant|deo|roll on|losyon\w*|lotion|sampuan\w*|dus jeli|shower|sabun\w*|krem\w*|balm|after ?shave|tiras|mum\w*|difuzor|oto|araba|oda|vucut|body|mist|sac|tshirt|tisort|kitap|poster|kutu\w*|bos sise)\b/;
/** Ad karşılaştırılırken aranmayan sözcükler (konsantrasyon ve bağlaçlar). */
const CONC = new Set(["by", "d", "l", "s", "in", "edp", "edt", "edc", "eau", "de", "parfum", "toilette", "cologne", "extrait", "perfume", "le", "la", "les", "the", "for", "pour", "and", "et", "of"]);
const GENDER = { erkek: "m", bay: "m", homme: "m", man: "m", men: "m", him: "m", uomo: "m", kadin: "f", bayan: "f", femme: "f", woman: "f", women: "f", her: "f", donna: "f" };
const SAME = { absolue: "absolu", absolute: "absolu", intens: "intense", aoud: "oud", vanille: "vanilla", musc: "musk", gentlemen: "gentleman" };
const words = (s) => normalizeTr(s).split(" ").filter(Boolean).filter((w, i, a) => !(w === "paco" && a[i + 1] === "rabanne")).map((w) => SAME[w] ?? w);
/** Marka adından önce yazılabilen genel sözcükler. */
const LEAD = new Set(["orijinal", "original", "erkek", "kadin", "unisex", "parfum", "parfumu", "yeni", "edp", "edt"]);
const isYear = (t) => /^(19|20)\d\d$/.test(t);

/** Parfümler marka marka: aranan parfümle karışabilecek kardeşleri bilmek için. */
export function marketIndex(perfumes) {
  const byBrand = new Map(), byId = new Map();
  for (const p of perfumes) {
    const variants = brandVariants(p.brands.name), all = words(p.search_text);
    const brand = words(p.brands.name);
    let name = brand.every((w, i) => all[i] === w) ? all.slice(brand.length) : all;
    for (const v of variants) if (name.length > v.length && v.every((w, i) => name[i] === w)) { name = name.slice(v.length); break; }
    const core = [...new Set(name.filter((w) => !CONC.has(w) && !isYear(w) && !GENDER[w]))];
    // "Eau" adın parçasıysa ("Eau Sauvage", "No 5 L'Eau") yanındaki sözcükle birlikte aranır; "eau de parfum" konsantrasyondur.
    const phrases = name.flatMap((w, i) => (w !== "eau" || name[i + 1] === "de" ? [] : name[i + 1] && !["parfum", "toilette"].includes(name[i + 1]) ? [`eau ${name[i + 1]}`] : i > 0 ? [`${name[i - 1]} eau`] : []));
    const own = new Set(variants.flat()), end = name.filter((w) => !isYear(w) && !GENDER[w]);
    const only = end.at(-1) === "parfum" && end.at(-2) !== "de" && end.at(-2) !== "eau" ? "parfum" : end.includes("cologne") || end.includes("edc") ? "cologne" : end.includes("extrait") ? "extrait" : null;
    const e = { phrases, only, brandOnly: !core.length || core.every((w) => own.has(w)), id: p.id, brand: p.brands.name, variants, core: core.length ? core : [...new Set(name)], sex: GENDER[name.find((w) => GENDER[w])] ?? null, gender: p.gender };
    if (!byBrand.has(e.brand)) byBrand.set(e.brand, []);
    byBrand.get(e.brand).push(e); byId.set(p.id, e);
  }
  return { byBrand, byId };
}

/** Karışması kolay adlar: yalnızca marka olanlar, "Eau …" adlar, Parfum/Cologne/Extrait sürümleri ve taklidi çok Louis Vuitton. */
export const isTricky = (index, id) => { const e = index.byId.get(id); return !e || e.brandOnly || e.phrases.length > 0 || e.only !== null || e.brand === "Louis Vuitton"; };

/** Metinde sözcük geçiyor mu? Yan yana iki sözcük birleşik de sayılır: "9pm" = "9 pm". */
const has = (set, pairs, w) => set.has(w) || pairs.has(w);

/** Sonuç o parfümün o mağazadaki ürün sayfasıysa kaynak adı, değilse null. */
export function marketOf(index, id, { url, title }) {
  let u; try { u = new URL(url); } catch { return null; }
  const source = Object.keys(MARKETS).find((k) => u.hostname === MARKETS[k].host || u.hostname.endsWith(`.${MARKETS[k].host}`));
  if (!source || !MARKETS[source].product.test(u.pathname)) return null;
  let path; try { path = decodeURIComponent(u.pathname); } catch { path = u.pathname; }
  const slugWords = words(path.replace(/\/(dp|gp)\/.*$/, "").replace(/^\/(en|ar|de|el|ro|hu|cs|sk|bg|sa)\//, "/").replace(/^\/(pd|urun)\//, "/").replace(/-pm?-[a-z0-9]+(-yorumlari)?\/?$/i, "")), titleWords = words(String(title ?? "").replace(/<[^>]*>/g, "").replace(/^amazon\.com\.tr\s*:?/i, ""));
  const text = [...slugWords, ...titleWords];
  const flat = ` ${text.join(" ")} `;
  if (DUPE.test(flat) || NOT_PERFUME.test(flat)) return null;
  const set = new Set(text), joined = text.join(""), pairs = new Set(text.slice(1).map((w, i) => text[i] + w)), want = index.byId.get(id);
  // Marka baştaki sözcük olmalı ("Darkblue Creed Aventus" taklittir). Trendyol'da adresin ilk parçası satılan ürünün markasıdır, yalnızca ona bakılır.
  const starts = (ws) => { const j = ws.filter((w) => !LEAD.has(w)).join(""); return want.variants.some((v) => j.startsWith(v.join(""))); };
  if (!(starts(slugWords) || (source !== "trendyol" && starts(titleWords)))) return null;
  const fits = (e) => (e.core.every((w) => has(set, pairs, w)) || (e.core.join("").length >= 6 && joined.includes(e.core.join("")))) && e.phrases.every((x) => flat.includes(` ${x} `));
  if (!fits(want)) return null;
  // "Parfum", "Cologne" ve "Extrait" ayrı üründür; EDP/EDT farkı sayılmaz (site sahibinin kuralı, 26.12.2026).
  if (want.only === "parfum" && /\b(edt|edp|eau de (toilette|parfum))\b/.test(flat)) return null;
  if (["cologne", "extrait"].includes(want.only) && !(set.has(want.only) || (want.only === "cologne" && set.has("edc")))) return null;
  // Adı yalnızca marka olan parfüm ("Rasasi", "Prada"): sayfada başka ad varsa o parfüm değildir.
  if (want.brandOnly) { const free = new Set([...want.variants.flat(), ...want.core]); if (titleWords.length === 0 || slugWords.some((w) => !free.has(w) && !CONC.has(w) && !GENDER[w] && !LEAD.has(w) && !/^\d+(ml)?$/.test(w) && w !== "ml")) return null; }
  const own = new Set([...want.core, ...want.variants.flat()]);
  if ([...VARIANT_WORDS].some((w) => set.has(w) && !own.has(w) && !CONC.has(w) && !["edition", "limited", "essence"].includes(w))) return null; // "Sauvage Elixir" ≠ "Sauvage"
  // Aynı markanın adı daha uzun bir parfümü de tutuyorsa sayfa onundur ("Good Girl Blush" ≠ "Good Girl").
  if (index.byBrand.get(want.brand).some((e) => e.id !== id && e.core.length + e.phrases.length > want.core.length + want.phrases.length && fits(e) && want.core.every((w) => e.core.includes(w)))) return null;
  // Adında "for Her" olan sürüm ile olmayanı ayır.
  const sexes = new Set(text.map((w) => GENDER[w]).filter(Boolean));
  const mine = want.sex ?? (want.gender === "Erkek" ? "m" : want.gender === "Kadın" ? "f" : null);
  if (mine && sexes.size === 1 && !sexes.has(mine)) return null;
  return source;
}

/** Sonucun ait olduğu bütün parfümler (aranan dışındakiler de): [{id, source}]. Aynı adın EDP ve EDT sürümleri ayrılmaz, ikisi de sayılır. */
export function marketHits(index, result) {
  const flat = ` ${words(`${result.url.replace(/[^\p{L}\p{N}%]+/gu, " ")} ${result.title ?? ""}`).join(" ")} `, hits = [];
  for (const list of index.byBrand.values()) {
    if (!list[0].variants.some((v) => flat.includes(` ${v.join(" ")} `))) continue;
    for (const e of list) { const source = marketOf(index, e.id, result); if (source) hits.push({ id: e.id, source }); }
  }
  return hits;
}

/** Bir parfümün arama sonuçlarından, satıldığı görülen mağazalar. */
export const marketsIn = (index, id, results) => new Set(results.map((r) => marketOf(index, id, r)).filter(Boolean));

/** Tek aramada dört mağaza: "Creed Aventus parfüm (site:… OR site:…)". */
export const marketQuery = (name, sources = Object.keys(MARKETS)) => `${name} parfüm (${sources.map((s) => `site:${MARKETS[s].host}`).join(" OR ")})`;
