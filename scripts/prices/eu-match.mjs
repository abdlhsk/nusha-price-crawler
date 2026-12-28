// İspanyolca ve Portekizce ürün adresini, büyük mağaza eşleştirmesinin (big-match.mjs) bildiği biçime çevirir. Eşleştirme kuralları orada kalır.
import { matchBigStoreUrl } from "./big-match.mjs";
import { MIN_SIMILARITY } from "./lib.mjs";

/** Sitenin sildiği aksanlı harfler ("extr-me" = extrême) ve bozuk yazımlar. */
const REPAIR = [[/(^|-)extr-me(?=-|$)/g, "$1extreme"], [/(^|-)loc-o(?=-|$)/g, "$1locion"], [/(^|-)lanc-me(?=-|$)/g, "$1lancome"], [/(^|-)herm-s(?=-|$)/g, "$1hermes"], [/(^|-)chlo(?=-)/g, "$1chloe"], [/(^|-)est-e(?=-lauder)/g, "$1estee"], [/(^|-)priv-e?(?=-|$)/g, "$1prive"], [/(^|-)n-c-(\d+)/g, "$1n-$2"], [/(^|-)devoc-o(?=-|$)/g, "$1devotion"],
  [/^dolceandgabbana-/, "dolce-gabbana-"], [/^(montale)-paris-/, "$1-"], [/^(afnan)-perfumes-/, "$1-"], [/^((?:paco-)?rabanne)-one-million/, "$1-1-million"]];
/** Parfüm olmayan ya da şişe sayılmayan ürünler (iki dilde). */
const NOT_PERFUME = /(^|-)(desodorantes?|desodorizantes?|deodorant|deo|antitranspirante|after-?shave|bals?amo|locion|locao|lotion|gel|ducha|duche|shower|crema|creme|cream|corporal|corpo|cuerpo|leche|leite|estuches?|estojos?|coffrets?|cofres?|conjuntos?|set|sets|pack|packs|neceser|kit|duo|hair|cabello|cabelo|capilar|mist|bruma|jabon|jabones|sabonetes?|soap|vela|velas|candle|mikado|difusor|ambientador|limpiador|limpador|serum|sero|recargas?|refil|refill|champu|condicionador|acondicionador|mascara|mascarilla|ampola|ampolla|champo|shampoo|labial|lip|batom|maquillaje|maquilhagem|esmalte|unas|unhas|tester|probador|muestra|amostra|miniaturas?|mini|talco|polvo|po|aceite|oil|oleo|afeitado|barbear|barba|facial|rostro|rosto|manos|maos|calendario|regalo|presente|roll-on|stick|coche|carro|textil|roupa|ropa|body)(-|$)/;
const PERFUME = /(^|-)(edp|edt|edc|eau-de-(?:parfum|toilette|cologne)|eau-(?:fraiche|intense|legere)|perfumes?|parfum|extrait|extracto|cologne|colonia|agua-de-(?:perfume|colonia|toilette)|elixir)(-|$)/;

/** "…-perfume-de-mujer" → "…-kadin"; "agua de colonia" → "edc". Parfüm değilse null. */
export function euSlug(raw) {
  let s = decodeURIComponent(raw).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  for (const [from, to] of REPAIR) s = s.replace(from, to);
  if (NOT_PERFUME.test(s) || !PERFUME.test(s)) return null;
  s = s.replace(/(^|-)(edicion|edicao|edition|ed)-(limitada|limitee|limited|coleccionista|coleccionador|colecionador|especial)(?=-|$)/g, "$1limited-edition")
    .replace(/(^|-)(?:agua|eau)-de-colonia(?=-|$)|(^|-)colonia(?=-|$)/g, "$1$2edc").replace(/(^|-)agua-de-(perfume|parfum)(?=-|$)/g, "$1edp").replace(/(^|-)agua-de-toilette(?=-|$)/g, "$1edt")
    .replace(/(^|-)(?:perfumes?-)?(?:para-|de-|para-o-|para-a-)?(?:mujer|mulher|ella|ela|senora|senhora|feminino|femenino)(?=-|$)/g, "$1kadin")
    .replace(/(^|-)(?:perfumes?-)?(?:para-|de-|para-o-|para-a-)?(?:hombre|homem|ellos|eles|caballero|cavalheiro|masculino)(?=-|$)/g, "$1erkek")
    .replace(/(^|-)(?:perfumes?-)?(?:unisexo?|unissexo?)(?=-|$)/g, "$1")
    .replace(/(^|-)(?:vaporizador|vaporizer|vaporisateur|recargable|recargavel|recarregavel|rechargeable|refillable|spray|natural)(?=-|$)/g, "$1")
    .replace(/(^|-)intenso(?=-|$)/g, "$1intense").replace(/(^|-)(\d+)-?(?:ml|vap|v)(?=-|$)/g, "$1").replace(/-{2,}/g, "-").replace(/^-|-$/g, "");
  // Marka iki kez yazılmışsa biri atılır ("dior-dior-sauvage").
  s = s.replace(/^([a-z0-9]{3,}(?:-[a-z0-9]+)?)-\1(?=-)/, "$1");
  // Sondaki "perfume" ürün türüdür, konsantrasyon değil.
  return s.replace(/(^|-)perfumes?(?=-(?:kadin|erkek)|$)/g, "$1").replace(/-{2,}/g, "-").replace(/^-|-$/g, "");
}

/** Mağaza cinsiyeti ayrı yazar ("Eternity … hombre"), bizde adın içindedir ("Eternity For Men"). */
const SEX = { erkek: { other: "Kadın", names: ["for-men", "pour-homme", "homme", "man", "men", "for-him"] }, kadin: { other: "Erkek", names: ["for-women", "pour-femme", "femme", "woman", "for-her"] } };

/** @returns {{perfume_id:number|null, match_method:string|null, match_score:number|null, reason?:string}} */
export function matchEuUrl(index, store, url) {
  let slug = euSlug(store.slug(new URL(url)));
  if (!slug) return { perfume_id: null, match_method: null, match_score: null, reason: "parfüm değil" };
  const match = (s) => matchBigStoreUrl(index, `https://x/${s}`, { inPerfumeCategory: true });
  let m = match(slug);
  // Perfumes & Companhia cinsiyeti ada yapıştırıyor: "eternityh" = Eternity erkek, "euphorias" = Euphoria kadın.
  const word = store.gluedSex && m.match_method !== "exact" && slug.match(/(?:^|-)([a-z0-9]{2,})([hs])(?=-(?:eau-de-|ed[pt]))/);
  if (word) {
    const glued = slug.replace(`${word[1]}${word[2]}`, `${word[1]}-${word[2] === "h" ? "erkek" : "kadin"}`);
    const g = match(glued);
    const text = m.perfume_id ? (index.all ?? index).find((p) => p.id === m.perfume_id).text : "";
    if (g.perfume_id) { slug = glued; m = g; }
    // Harf adın kendisinde yoksa ("Nebras" gibi değilse) cinsiyettir; o cinsiyette karşılığı olmayan ürün bağlanmaz.
    else if (m.perfume_id && !text.replaceAll(" ", "").includes(word[1] + word[2])) m = { ...m, perfume_id: null, reason: "cinsiyet uyuşmuyor" };
  }
  const no = (reason) => ({ slug, perfume_id: null, match_method: null, match_score: null, reason });
  if (!m.perfume_id) return { slug, ...m };
  // Fazla sözcükle tutan ad kabul edilmez: "The Icon Woman", erkek parfümü "The Icon" değildir.
  if (m.match_method !== "exact" && !(m.near && m.match_score >= MIN_SIMILARITY)) return no("ad uyumu düşük");
  // Mağazanın yazdığı cinsiyetle bizdeki ters düşüyorsa aynı adın öbür sürümü aranır, yoksa bağlanmaz.
  const sex = slug.match(/(?:^|-)(erkek|kadin)(?=-|$)/)?.[1];
  const genderOf = (id) => (index.all ?? index).find((p) => p.id === id).gender;
  if (sex && genderOf(m.perfume_id) === SEX[sex].other) {
    const other = SEX[sex].names.map((n) => match(slug.replace(sex, `${n}-${sex}`))).find((x) => x.perfume_id && (x.match_method === "exact" || x.match_score >= 0.95) && genderOf(x.perfume_id) !== SEX[sex].other);
    return other ? { slug, ...other } : no("cinsiyet uyuşmuyor");
  }
  // "The Scent Le Parfum" ayrı üründür; bizde adı "parfum" taşımayan sürüme bağlanmaz.
  if (/(^|-)le-parfum(-|$)/.test(slug) && !/(^|\s)parfum(\s|$)/.test((index.all ?? index).find((p) => p.id === m.perfume_id).text)) return no("Parfum sürümü listede yok");
  return { slug, ...m };
}
