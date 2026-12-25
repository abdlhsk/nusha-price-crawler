// Büyük mağaza adresleri için parfüm süzgeci ve slug temizliği. Dekantçı kurallarına (lib.mjs) dokunmaz.
// Dekantçıda "set/deodorant" yoktur; büyük mağazada vardır ve parfüm fiyatı sanılmamalıdır.
import { matchSlug, slugOfUrl } from "./lib.mjs";

const PERFUME = /(^|-)(parfum|parfumu|edp|edt|edc|extrait|cologne|kolonya|eau-de-(parfum|toilette|cologne))(-|$)/;
const NOT_PERFUME = /(^|-)(deodorant|deo|roll-on|stick|set|seti|setler|kofre|losyon|losyonu|lotion|sampuan|sampuani|dus|jeli|sabun|sabunu|krem|kremi|balm|balsam|mum|mumu|sac|vucut|body|mist|oda|kokusu|oto|araba|difuzor|parfumsuz|parfumlu|mascara|maskara|ruj|ruju|sprey-deodorant|after-shave|tiras|kolonyali|mendil|tester|numune|refill|yedek|travel-spray|yagi|spf|calendar|takvimi)(-|$)/;
const GENDER = /(^|-)(erkek|kadin|unisex|bayan|bay|men-s|women-s)-(parfumu|parfum)(?=-|$)/g;

/** Mağazanın adres kalıbını atar: "p_ad_123", "ad-p-123". */
export const productSlug = (url) => slugOfUrl(url).toLowerCase().replace(/^p_/, "").replace(/_\d+$/, "").replace(/-p-\d+$/, "");

export const isPerfumeSlug = (slug) => PERFUME.test(slug) && !NOT_PERFUME.test(slug);

/** "…-edp-erkek-parfum-100-ml": buradaki "parfum" konsantrasyon değil, ürün türüdür; atılmazsa "Parfum" sürümüyle karışır. */
export const cleanSlug = (slug) => {
  const s = slug.replace(/^creed-millesime-/, "creed-").replace(/^frederic-malle-/, "frederic-malle-editions-de-parfums-").replace(/^kilian-/, "by-kilian-").replace(/^lattafa-(?!perfumes-)/, "lattafa-perfumes-").replace(/-refillable(?=-|$)/, "").replace(GENDER, "$1").replace(/(^|-)(erkek|kadin|unisex|bayan|bay)(?=-|$)/g, "$1").replace(/(^|-)(\d+-)?\d+-?ml(?=-|$)/g, "$1")
    .replace(/(^|-)(spray|sprey|vapo|natural|dogal)(?=-|$)/g, "$1").replace(/-{2,}/g, "-").replace(/^-|-$/g, "");
  // "crystal-noir-edt-90-ml-parfum": konsantrasyon zaten yazılı, sondaki "parfum" ürün türüdür.
  return /(^|-)(edp|edt|edc)(-|$)/.test(s) ? s.replace(/-parfumu?$/, "") : s;
};

// Eşleşen addan artan sözcük farklı ürün demektir ("Pur Blanca Petal" ≠ "Pur Blanca"); yalnızca bunlar artabilir.
const HARMLESS = new Set(["woman", "man", "women", "men"]);
const NEUTRAL = new Set(["edp", "edt", "edc", "eau", "de", "toilette", "parfum", "cologne", "paco", "le", "perfumes"]);

/** inPerfumeCategory: adres parfüm kategorisinden geldiyse adında "edp/parfum" yazması beklenmez, yalnızca set/deodorant vb. elenir. */
export function matchBigStoreUrl(index, url, { inPerfumeCategory = false } = {}) {
  const no = (reason) => ({ perfume_id: null, match_method: null, match_score: null, reason });
  const slug = productSlug(url);
  if (inPerfumeCategory ? NOT_PERFUME.test(slug) : !isPerfumeSlug(slug)) return no("parfüm değil");
  const clean = cleanSlug(slug), m = matchSlug(index, clean);
  if (!m.perfume_id) return m;
  const known = new Set(index.find((p) => p.id === m.perfume_id).text.split(" "));
  const extra = clean.split("-").filter((t) => t && !/^\d+$/.test(t) && !known.has(t) && !NEUTRAL.has(t) && !HARMLESS.has(t));
  return extra.length ? no(`fazla sözcük: ${extra.join(",")}`) : m;
}
