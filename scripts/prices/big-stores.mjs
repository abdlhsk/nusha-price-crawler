// Büyük mağazalar: ürün sayfası çekilmez, parfüm kategorisinin liste sayfaları okunur (sayfa başına 24–48 ürün, fiyat ve stok hazır).
// Mağazanın canlı `stores` satırı adıyla bulunur; satır yoksa ya da silinmişse o mağaza taranmaz.
import { parseBeymenListing, parseBeymenProduct, parseBoynerListing, parseCosmolandListing } from "./big-listing.mjs";

// listings: birden çok kategori varsa hepsi sırayla okunur. pageUrl: sayfa adresi (yoksa ?sayfa=N). matchUrl: eşleştirme için adresteki ürün numarasını ayırır.
/** Cosmoland'ın bizdekinden farklı yazdığı adlar (adresteki yazım → bizdeki ad). */
const COSMOLAND_NAMES = [
  [/afnan-9-(am|pm)-(?!rebel|night)/, "afnan-9$1-"],
  [/afnan-supremacy-collectors?-?s?-edition-/, "afnan-supremacy-collector-s-edition-pour-homme-"],
  [/armaf-caballo-edp/, "armaf-caballo-pour-homme-edp"],
  [/precieux-1-extrait-de-parfum-/, "precieux-i-"],
  [/lattafa-mens-/, "lattafa-"],
  [/hawas-for-him-black/, "hawas-black"],
  [/azzure-aoud/, "azzure-oud"],
  [/(french-avenue-.+)-extrait-de-parfum-/, "$1-"],
];

export const BIG_STORES = [
  { key: "beymen", name: "Beymen", origin: "https://www.beymen.com", country: "TR", minDelaySec: 10, listing: "https://www.beymen.com/tr/kozmetik-parfum-30897", parse: parseBeymenListing, parseProduct: parseBeymenProduct },
  { key: "boyner", name: "Boyner", origin: "https://www.boyner.com.tr", country: "TR", minDelaySec: 10, listing: "https://www.boyner.com.tr/parfum-x-c4001", parse: parseBoynerListing },
  {
    key: "cosmoland", name: "Cosmoland", origin: "https://www.cosmoland.com.tr", country: "TR", exactOnly: true, // "First Instinct Man" ve "First Instinct Woman" aynı parfüme gitmesin
    minDelaySec: 10,
    // Arap markaları (Armaf, Lattafa, Afnan…) ve nişler kadın/erkek/unisex listelerinde yoktur, kendi bölümlerindedir.
    listings: ["kadin-parfum", "erkek-parfum", "unisex-parfum", "arabian", "niche"].map((c) => `https://www.cosmoland.com.tr/${c}`),
    pageUrl: (listing, n) => `${listing}${n > 1 ? `/sayfa/${n}` : ""}?get-data=1`, // sayfanın "devamını yükle" adresi: {html, hasMore, total}
    matchUrl: (url) => COSMOLAND_NAMES.reduce((u, [from, to]) => u.replace(from, to), url.replace(/-(\d+)$/, "-p-$1")), parse: parseCosmolandListing,
  },
];
