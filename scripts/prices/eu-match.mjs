// İspanyolca ve Portekizce ürün adresini, büyük mağaza eşleştirmesinin (big-match.mjs) bildiği biçime çevirir. Eşleştirme kuralları orada kalır.
import { matchBigStoreUrl } from "./big-match.mjs";
import { MIN_SIMILARITY, normalizeTr } from "./lib.mjs";

/** Sitenin sildiği aksanlı harfler ("extr-me" = extrême) ve bozuk yazımlar. */
const REPAIR = [[/(^|-)extr-me(?=-|$)/g, "$1extreme"], [/(^|-)loc-o(?=-|$)/g, "$1locion"], [/(^|-)lanc-me(?=-|$)/g, "$1lancome"], [/(^|-)herm-s(?=-|$)/g, "$1hermes"], [/(^|-)chlo(?=-)/g, "$1chloe"], [/(^|-)est-e(?=-lauder)/g, "$1estee"], [/(^|-)priv-e?(?=-|$)/g, "$1prive"], [/(^|-)n-c-(\d+)/g, "$1n-$2"], [/(^|-)devoc-o(?=-|$)/g, "$1devotion"],
  [/^dolceandgabbana-/, "dolce-gabbana-"], [/^(montale)-paris-/, "$1-"], [/^(afnan)-perfumes-/, "$1-"], [/^((?:paco-)?rabanne)-one-million/, "$1-1-million"], [/^(guerlain)-les-legendaires-/, "$1-"], [/^(chanel)-n-(?=\d)/, "$1-no-"],
  [/^(tom-ford)-private-blend-/, "$1-"], [/^jo-malone-(?!london)/, "jo-malone-london-"], [/^dolcegabbana-/, "dolce-gabbana-"], [/^dkny-/, "donna-karan-dkny-"], [/^goldfield-banks-(?!australia)/, "goldfield-banks-australia-"], [/^liquides-imaginaires-/, "les-liquides-imaginaires-"], [/-dorange-/, "-d-orange-"], [/^(?:dior-)?(dior-homme)-(?:eau-de-cologne|edc|agua-de-colonia)(?=-|$)/, "$1-cologne"]];
/** Parfüm olmayan ya da şişe sayılmayan ürünler (iki dilde). */
const NOT_PERFUME = /(^|-)(desodorantes?|desodorizantes?|deodorant|deo|antitranspirante|after-?shave|bals?amo|locion|locao|lotion|gel|ducha|duche|shower|crema|creme|cream|corporal|corpo|cuerpo|leche|leite|estuches?|estojos?|coffrets?|cofres?|conjuntos?|set|sets|pack|packs|neceser|kit|duo|hair|cabello|cabelo|capilar|mist|bruma|jabon|jabones|sabonetes?|soap|vela|velas|candle|mikado|difusor|ambientador|limpiador|limpador|serum|sero|recargas?|refil|refill|champu|condicionador|acondicionador|mascara|mascarilla|ampola|ampolla|champo|shampoo|labial|lip|batom|maquillaje|maquilhagem|esmalte|unas|unhas|tester|probador|muestra|amostra|miniaturas?|mini|talco|polvo|po|aceite|oil|oleo|afeitado|barbear|barba|facial|rostro|rosto|manos|maos|calendario|regalo|presente|roll-on|stick|coche|carro|textil|roupa|ropa|body|deodorante|lozione|corpo|bagnoschiuma|doccia|sapone|crema|cremes?|capelli|viso|labbra|mani|cofanetto|cofanetti|confezione|ricarica|candela|dopobarba|duschgel|dusch|seifen?|seife|korper|haar|haare|hande|gesicht|lippen|lippenstift|geschenkset|nachladen|nachfullen|nachfullpackung|kerze|rasier\w*|corps|savon|douche|cheveux|visage|mains|levres|recharge|bougie|rasage|apres-rasage|reinigung)(-|$)/;
const PERFUME = /(^|-)(edp|edt|edc|eau-de-(?:parfum|toilette|cologne)|eau-(?:fraiche|intense|legere)|perfumes?|parfum|extrait|extracto|cologne|colonia|agua-de-(?:perfume|colonia|toilette)|elixir)(-|$)/;

/** "Ella" yalnız başına adın parçası olabilir ("Solo Loewe Ella"); "para ella" cinsiyettir. */
const BARE_ELLA = /(?<=-)(?<!(?:^|-)(?:para|de)-)ella(?=-|$)/;

const safeDecode = (t) => { try { return decodeURIComponent(t); } catch { return t; } }; // başlıkta tek başına "%" olabilir

/** "…-perfume-de-mujer" → "…-kadin"; "agua de colonia" → "edc". Parfüm değilse null. */
export function euSlug(raw, { untyped = false, keepElla = false } = {}) {
  let s = safeDecode(raw).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  for (const [from, to] of REPAIR) s = s.replace(from, to);
  if (NOT_PERFUME.test(s) || (!untyped && !PERFUME.test(s))) return null;
  if (keepElla) s = s.replace(BARE_ELLA, "ellaname");
  s = s.replace(/(^|-)(edicion|edicao|edition|ed)-(limitada|limitee|limited|coleccionista|coleccionador|colecionador|especial)(?=-|$)/g, "$1limited-edition")
    .replace(/(^|-)(?:agua|eau)-de-colonia(?=-|$)|(^|-)colonia(?=-|$)/g, "$1$2edc").replace(/(^|-)agua-de-(perfume|parfum)(?=-|$)/g, "$1edp").replace(/(^|-)agua-de-toilette(?=-|$)/g, "$1edt")
    .replace(/(^|-)(?:perfumes?-)?(?:para-|de-|para-o-|para-a-)?(?:mujer|mulher|ella|ela|senora|senhora|feminino|femenino)(?=-|$)/g, "$1kadin")
    .replace(/(^|-)(?:perfumes?-)?(?:para-|de-|para-o-|para-a-)?(?:hombre|homem|ellos|eles|caballero|cavalheiro|masculino)(?=-|$)/g, "$1erkek")
    .replace(/(^|-)(?:perfumes?-)?(?:unisexo?|unissexo?)(?=-|$)/g, "$1")
    .replace(/(^|-)(?:vaporizador|vaporizer|vaporisateur|recargable|recargavel|recarregavel|rechargeable|refillable|spray|natural)(?=-|$)/g, "$1")
    .replace(/(^|-)intenso(?=-|$)/g, "$1intense").replace(/(^|-)(\d+)-?(?:ml|vap|v)(?=-|$)/g, "$1").replace(/-{2,}/g, "-").replace(/^-|-$/g, "");
  // Almanca, Fransızca ve İtalyanca mağaza adresleri.
  s = s.replace(/(^|-)(?:(?:da|per|fur|pour)-)?(?:herren|manner|mann|uomini)(?=-|$)|(^|-)(?:da|per)-uomo(?=-|$)/g, "$1$2erkek").replace(/(^|-)(?:(?:da|per|fur|pour)-)?(?:damen|frauen|frau|donne)(?=-|$)|(^|-)(?:da|per)-donna(?=-|$)/g, "$1$2kadin")
    .replace(/(^|-)(?:profumo|parfum)-(kadin|erkek)(?=-)/g, "$1$2").replace(/-{2,}/g, "-").replace(/^-|-$/g, "");
  // Marka iki kez yazılmışsa biri atılır ("dior-dior-sauvage").
  s = s.replace(/^([a-z0-9]{3,}(?:-[a-z0-9]+)?)-\1(?=-)/, "$1");
  // Sondaki "perfume" ürün türüdür, konsantrasyon değil.
  return s.replace("ellaname", "ella").replace(/(^|-)perfumes?(?=-(?:kadin|erkek)|$)/g, "$1").replace(/-{2,}/g, "-").replace(/^-|-$/g, "");
}

/** Adı zaten ayrı bir sürüm olan parfümde sondaki "intense" konsantrasyondur: "1 Million Elixir … Parfum Intense". */
const FLANKER = /(^|-)(le-parfum|elixir|absolu|absolute|absolutely|extremely|essence|profumo|iced|victory|pure-musc-blanc)(-|$)/;
/**
 * İlk denemede bulunamayan ad için, aynı ürünü gösteren başka yazılışlar. Bunlar yalnızca birebir tutarsa kabul edilir.
 * Yıl: mağaza sürüm yılını yazmaz, satılan şişe en yeni sürümdür ("Dior Homme Cologne" → 2022).
 */
export function otherSpellings(slug, reason = "") {
  const out = [slug];
  if (/^armani-/.test(slug)) out.push(`giorgio-${slug}`, `giorgio-armani-${slug}`, `giorgio-armani-emporio-${slug}`, slug.replace(/^armani-/, "giorgio-armani-emporio-armani-"));
  for (const s of [...out]) { const t = s.replace(/-intense(?=(-(?:erkek|kadin))?$)/, ""); if (t !== s && /(^|-)(parfum|edp|edt|toilette|erkek|kadin)(-|$)/.test(t) && FLANKER.test(t)) out.push(t); }
  if (/^belirsiz/.test(reason)) for (const s of [...out]) for (let y = new Date().getFullYear(); y >= 2010; y--) out.push(`${s}-${y}`);
  return out.slice(1);
}

/** Mağaza cinsiyeti ayrı yazar ("Eternity … hombre"), bizde adın içindedir ("Eternity For Men"). */
const SEX = { erkek: { other: "Kadın", names: ["for-men", "pour-homme", "homme", "man", "men", "for-him"] }, kadin: { other: "Erkek", names: ["for-women", "pour-femme", "femme", "woman", "for-her"] } };

/** @returns {{perfume_id:number|null, match_method:string|null, match_score:number|null, reason?:string}} */
export const matchEuUrl = (index, store, url) => matchEuName(index, store, store.slug(new URL(url)));

/** Adresteki ya da başlıktaki adla eşleştirir; olmazsa mağazanın eksik ya da belirsiz yazdığı adlar yalnızca birebir tutarsa denenir. */
export function matchEuName(index, store, name) {
  const m = matchWritten(index, store, name);
  return m.perfume_id ? m : (ellaName(index, name) ?? untypedName(index, name, m) ?? unsexedName(index, m) ?? m);
}
const exactIn = (index, slug) => { const m = matchBigStoreUrl(index, `https://x/${slug}`, { inPerfumeCategory: true }); return m.perfume_id && m.match_method === "exact" ? { slug, ...m } : null; };
const inIndex = (index, id) => (index.all ?? index).find((p) => p.id === id);

/** "loewe-solo-loewe-ella-edt": "ella" burada "kadın" değil, adın kendisi. */
function ellaName(index, name) {
  const slug = euSlug(name, { keepElla: true }), m = slug && /(^|-)ella(-|$)/.test(slug) ? exactIn(index, slug) : null;
  return m && /(^|\s)ella(\s|$)/.test(inIndex(index, m.perfume_id).text) ? m : null;
}
/** "loewe-loewe-7": adreste ürün türü yazmıyor. Ad eksiksiz ve fazlasız tutmalı; parfüm olduğunu sayfanın bölümü söyler (untyped). */
function untypedName(index, name, { reason }) {
  if (reason !== "parfüm değil") return null;
  const slug = euSlug(name, { untyped: true }), all = index.all ?? index;
  // Chanel'in duş ve vücut ürünleri parfüm bölümünde, parfümün adıyla ve türü yazılmadan duruyor ("Chance Eau Splendide", 400 ml).
  if (!slug || /^chanel-/.test(slug)) return null;
  const keyOf = (t) => [...new Set(t.split(/[ -]/).filter((w) => w && w !== "erkek" && w !== "kadin"))].sort().join(" ");
  all.byName ??= Map.groupBy(all.filter((p) => !p.nameOnlyEmpty), (p) => keyOf(normalizeTr(p.text)));
  const sex = slug.match(/(?:^|-)(erkek|kadin)(?=-|$)/)?.[1], hits = (all.byName.get(keyOf(slug)) ?? []).filter((p) => !sex || p.gender !== SEX[sex].other);
  return hits.length === 1 ? { slug, perfume_id: hits[0].id, match_method: "exact", match_score: 1, untyped: true } : null;
}
const CONC = { edp: /\b(edp|eau de parfum)\b/, edt: /\b(edt|eau de toilette)\b/, edc: /\b(edc|eau de cologne)\b/ }, KIND = new Set(["edp", "edt", "edc", "eau", "de", "parfum", "toilette", "cologne"]);
const SEX_WORD = new Set(["erkek", "kadin", "pour", "for", "homme", "femme", "man", "men", "woman", "women", "him", "her", "uomo", "donna"]);
const MEN = /(^| )(erkek|homme|man|men|him|uomo)( |$)/, WOMEN = /(^| )(kadin|femme|woman|women|her|donna)( |$)/;
/** "loewe-esencia-eau-de-parfum" = bizde "Esencia pour Homme": adın bizde tek cinsiyette sürümü varsa odur. Mağaza adında cinsiyet yoksa sayfanın bölümü de aynısını söylemelidir (needsSex). */
function unsexedName(index, { slug, reason }) {
  if (!slug || !/^eşleşen parfüm yok/.test(reason ?? "")) return null;
  const all = index.all ?? index, text = slug.replace(/-/g, " "), keyOf = (t) => [...new Set(t.split(" ").filter((w) => w && !KIND.has(w) && !SEX_WORD.has(w)))].sort().join(" ");
  all.byStem ??= Map.groupBy(all.filter((p) => !p.nameOnlyEmpty), (p) => keyOf(normalizeTr(p.text)));
  const list = all.byStem.get(keyOf(text)) ?? [], said = MEN.test(text) ? "Erkek" : WOMEN.test(text) ? "Kadın" : null, sex = list[0]?.gender;
  if (!["Erkek", "Kadın"].includes(sex) || list.some((p) => p.gender !== sex) || (said && said !== sex)) return null;
  // Geriye yalnızca marka kalıyorsa ("Coach", "Boucheron") ad ayırt edici değildir.
  const brand = new Set(normalizeTr(list[0].brand).split(" "));
  if (keyOf(text).split(" ").every((t) => brand.has(t))) return null;
  const conc = Object.keys(CONC).find((k) => CONC[k].test(text)), plain = (p) => !Object.values(CONC).some((x) => x.test(normalizeTr(p.text))) && !/\bparfum\b/.test(normalizeTr(p.text));
  const pick = [list.filter((p) => conc && CONC[conc].test(normalizeTr(p.text))), list.filter(plain)].find((x) => x.length);
  if (pick?.length !== 1 || (!conc && /(^| )parfum( |$)/.test(text))) return null;
  return { slug, perfume_id: pick[0].id, match_method: "exact", match_score: 1, ...(said ? {} : { needsSex: sex }) };
}

function matchWritten(index, store, name) {
  let slug = euSlug(name);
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
  if (!m.perfume_id) {
    // "The Scent Le Parfum" burada da ayrı üründür; aşağıdaki cinsiyet ve Parfum denetimleri bulunan ada da uygulanır.
    const other = otherSpellings(slug, m.reason).map((s) => [s, match(s)]).find(([, x]) => x.perfume_id && x.match_method === "exact");
    if (!other) return { slug, ...m };
    [slug, m] = other;
  }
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
  // "Sì Parfum" da öyle; ama "Le Male Elixir Parfum" gibi adı zaten ayrı sürümde "parfum" yalnızca konsantrasyondur.
  if (/(?<!-de)-parfum(-intense)?(-(erkek|kadin))?$/.test(slug) && !FLANKER.test(slug) && !/(^|\s)(?<!\bde )parfum(\s|$)/.test((index.all ?? index).find((p) => p.id === m.perfume_id).text)) return no("Parfum sürümü listede yok");
  return { slug, ...m };
}

const LOOSE = new Set(["eau", "de", "parfum", "toilette", "cologne", "extrait", "perfume", "perfumes", "parfums", "the", "le", "la", "les", "l", "d", "of", "and", "et", "by", "pour", "for", "in", "homme", "femme", "man", "men", "woman", "women", "him", "her", "uomo", "donna"]);
/** Adresteki ad eskiyse sayfanın başlığı başka ürünü gösterir ("vulcan-feu" adresinde "Vulcan Baie"): parfümün bütün ayırt edici sözcükleri başlıkta geçmelidir. */
export function titleAgrees(p, title) {
  const flat = (t) => normalizeTr(t).replace(/musk/g, "musc").replace(/ /g, ""), brand = new Set(normalizeTr(p.brand).split(" ")), text = flat(title);
  return normalizeTr(p.text).split(" ").every((t) => LOOSE.has(t) || brand.has(t) || /^(19|20)\d\d$/.test(t) || text.includes(flat(t)));
}

/** Türü hiçbir yerde yazmayan üründe boy da şişe boyu olmalı. */
export const bottleSize = (ml) => ml > 0 && ml <= 200;

const MEN_DEPT = /hombre|homem|herren|homme|uomo|masculin/i, WOMEN_DEPT = /mujer|mulher|damen|femme|donna|feminin/i;
/** Adres ürün türünü ya da cinsiyetini yazmıyorsa mağazanın bölümü ("Perfumes > Perfumes de Hombre") doğrulamalıdır; bölüm bilinmiyorsa fiyat yazılmaz. */
export function departmentAgrees(m, department) {
  if (m.untyped && !/perfume|parf[uü]m|profum|d[uü]ft|duefte/i.test(department ?? "")) return false;
  return !m.needsSex || (m.needsSex === "Erkek" ? MEN_DEPT : WOMEN_DEPT).test(department ?? "");
}

/** Başlık vücut spreyi, set gibi şişe olmayan bir ürünü mü anlatıyor? */
export const notPerfumeTitle = (title) => NOT_PERFUME.test(normalizeTr(title).replace(/ /g, "-"));
