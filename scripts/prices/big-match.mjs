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
export const cleanSlug = (slug) =>
  slug.replace(GENDER, "$1").replace(/(^|-)(erkek|kadin|unisex|bayan|bay)(?=-|$)/g, "$1").replace(/(^|-)(\d+-)?\d+-?ml(?=-|$)/g, "$1")
    .replace(/(^|-)(spray|sprey|vapo|natural|dogal)(?=-|$)/g, "$1").replace(/-{2,}/g, "-").replace(/^-|-$/g, "");

export function matchBigStoreUrl(index, url) {
  const slug = productSlug(url);
  if (!isPerfumeSlug(slug)) return { perfume_id: null, match_method: null, match_score: null, reason: "parfüm değil" };
  return matchSlug(index, cleanSlug(slug));
}
