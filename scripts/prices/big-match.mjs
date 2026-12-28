// Büyük mağaza adresleri için parfüm süzgeci ve slug temizliği. Dekantçı kurallarına (lib.mjs) dokunmaz.
// Dekantçıda "set/deodorant" yoktur; büyük mağazada vardır ve parfüm fiyatı sanılmamalıdır.
import { matchNear, matchSlug, slugOfUrl } from "./lib.mjs";

const PERFUME = /(^|-)(parfum|parfumu|edp|edt|edc|extrait|cologne|kolonya|eau-de-(parfum|toilette|cologne))(-|$)/;
const NOT_PERFUME = /(^|-)(deodorant|deo|roll-on|stick|set|seti|setler|kofre|losyon|losyonu|lotion|sampuan|sampuani|dus|jeli|sabun|sabunu|krem|kremi|balm|balsam|mum|mumu|sac|vucut|body|mist|oda|kokusu|oto|araba|difuzor|parfumsuz|parfumlu|mascara|maskara|ruj|ruju|sprey-deodorant|after-shave|tiras|kolonyali|mendil|tester|numune|refill|yedek|travel-spray|yagi|spf|calendar|takvimi)(-|$)/;
const GENDER = /(^|-)(erkek|kadin|unisex|bayan|bay|men-s|women-s)-(parfumu|parfum)(?=-|$)/g;

/** Mağazanın adres kalıbını atar: "p_ad_123", "ad-p-123". */
export const productSlug = (url) => slugOfUrl(url).toLowerCase().replace(/^p_/, "").replace(/_\d+$/, "").replace(/-p-\d+$/, "");

export const isPerfumeSlug = (slug) => PERFUME.test(slug) && !NOT_PERFUME.test(slug);

/** "…-edp-erkek-parfum-100-ml": buradaki "parfum" konsantrasyon değil, ürün türüdür; atılmazsa "Parfum" sürümüyle karışır. */
export const cleanSlug = (slug) => {
  const s = slug.replace(/^creed-millesime-/, "creed-").replace(/^bvlgari-le-gemme-(?!empyr)/, "bvlgari-").replace(/^frederic-malle-/, "frederic-malle-editions-de-parfums-").replace(/^kilian-/, "by-kilian-").replace(/^lattafa-(?!perfumes-)/, "lattafa-perfumes-").replace(/-refillable(?=-|$)/, "").replace(GENDER, "$1").replace(/(^|-)(erkek|kadin|unisex|bayan|bay)(?=-|$)/g, "$1").replace(/(^|-)(\d+-)?\d+-?ml(?=-|$)/g, "$1")
    .replace(/(^|-)(spray|sprey|vapo|natural|dogal)(?=-|$)/g, "$1").replace(/-{2,}/g, "-").replace(/^-|-$/g, "");
  // "crystal-noir-edt-90-ml-parfum": konsantrasyon zaten yazılı, sondaki "parfum" ürün türüdür.
  return /(^|-)(edp|edt|edc)(-|$)/.test(s) ? s.replace(/-parfumu?$/, "") : s;
};

// Eşleşen addan artan sözcük farklı ürün demektir ("Pur Blanca Petal" ≠ "Pur Blanca"); yalnızca bunlar artabilir.
const HARMLESS = new Set(["woman", "man", "women", "men"]);
const NEUTRAL = new Set(["edp", "edt", "edc", "eau", "de", "toilette", "parfum", "cologne", "paco", "le", "perfumes"]);

/**
 * Başlıkta gerçek "Parfum" sürümü yazıyor mu? Mağazalar ürün türünü "Parfüm" (ü), konsantrasyonu "Parfum" / "Le Parfum" yazar;
 * "Eau de Parfum" ve "Extrait de Parfum" sayılmaz.
 */
const isParfumVersion = (title) => /(?<!\b(de|unisex|kadın|erkek)\s)\bparfum\b/i.test(title) || /\ble parf[uü]m\b/i.test(title);
const MULTIPACK = /\d\s*[*x]\s*\d+/i; // "3*11ml": ml başına fiyat tek şişeyle karşılaştırılamaz

/** title: mağazadaki ürün adı (varsa "Parfum" sürümü ve çoklu paket denetimi yapılır). inPerfumeCategory: adres parfüm kategorisinden geldiyse adında "edp/parfum" yazması beklenmez, yalnızca set/deodorant vb. elenir. */
export function matchBigStoreUrl(index, url, { inPerfumeCategory = false, title = "" } = {}) {
  const no = (reason) => ({ perfume_id: null, match_method: null, match_score: null, reason });
  const slug = productSlug(url);
  if (inPerfumeCategory ? NOT_PERFUME.test(slug) : !isPerfumeSlug(slug)) return no("parfüm değil");
  if (MULTIPACK.test(title)) return no("çoklu paket");
  const clean = cleanSlug(slug), sex = /(^|-)(erkek|bay|men-s)(-|$)/.test(slug) ? "Erkek" : /(^|-)(kadin|bayan|women-s)(-|$)/.test(slug) ? "Kadın" : null;
  let m = matchSlug(index, clean, sex);
  if (!m.perfume_id) return m;
  // Yakın eşleşme, ana dizine girmeyen kısa adlı parfümü de bulabilir; o yüzden tam listeye bakılır.
  const { text } = (index.all ?? index).find((p) => p.id === m.perfume_id);
  if (isParfumVersion(title) && !/(^|\s)(?<!\bde )parfum(\s|$)/.test(text)) return no("Parfum sürümü listede yok");
  if (m.near) return m; // fazla sözcük denetimi yakın eşleşmenin içinde yapıldı
  const known = new Set(text.split(" "));
  const extra = clean.split("-").filter((t) => t && !/^\d+$/.test(t) && !known.has(t) && !NEUTRAL.has(t) && !HARMLESS.has(t));
  if (!extra.length) return m;
  m = matchNear(index, clean, sex);
  return m?.perfume_id ? m : no(`fazla sözcük: ${extra.join(",")}`);
}

/**
 * Aynı parfüme eşleşen ürünlerden ml'ye göre aşırı ucuz olanı atar: adı aynı olan vücut spreyi vb.
 * Büyük şişenin ml fiyatı doğal olarak düşer (ml^0.35 düzeltmesi); ortancanın dörtte birinin altı başka ürün sayılır.
 */
export function dropPriceOutliers(rows) {
  const unit = (r) => (r.size_ml ? (r.price / r.size_ml) * r.size_ml ** 0.35 : null);
  const groups = Map.groupBy(rows, (r) => r.perfume_id);
  return rows.filter((r) => {
    const all = groups.get(r.perfume_id).map(unit).filter(Boolean).sort((a, b) => a - b), u = unit(r);
    return u === null || all.length < 2 || u >= all[all.length >> 1] * 0.25;
  });
}
