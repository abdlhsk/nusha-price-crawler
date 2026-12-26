// Büyük mağazalar: ürün sayfası çekilmez, parfüm kategorisinin liste sayfaları okunur (sayfa başına 24–48 ürün, fiyat ve stok hazır).
// Mağazanın canlı `stores` satırı adıyla bulunur; satır yoksa ya da silinmişse o mağaza taranmaz.
import { parseBeymenListing, parseBoynerListing, parseCosmolandListing } from "./big-listing.mjs";

// listings: birden çok kategori varsa hepsi sırayla okunur. pageUrl: sayfa adresi (yoksa ?sayfa=N). matchUrl: eşleştirme için adresteki ürün numarasını ayırır.
export const BIG_STORES = [
  { key: "beymen", name: "Beymen", origin: "https://www.beymen.com", country: "TR", minDelaySec: 10, listing: "https://www.beymen.com/tr/kozmetik-parfum-30897", parse: parseBeymenListing },
  { key: "boyner", name: "Boyner", origin: "https://www.boyner.com.tr", country: "TR", minDelaySec: 10, listing: "https://www.boyner.com.tr/parfum-x-c4001", parse: parseBoynerListing },
  {
    key: "cosmoland", name: "Cosmoland", origin: "https://www.cosmoland.com.tr", country: "TR", exactOnly: true, // "First Instinct Man" ve "First Instinct Woman" aynı parfüme gitmesin
    minDelaySec: 10,
    listings: ["kadin-parfum", "erkek-parfum", "unisex-parfum"].map((c) => `https://www.cosmoland.com.tr/${c}`),
    pageUrl: (listing, n) => `${listing}${n > 1 ? `/sayfa/${n}` : ""}?get-data=1`, // sayfanın "devamını yükle" adresi: {html, hasMore, total}
    matchUrl: (url) => url.replace(/-(\d+)$/, "-p-$1"), parse: parseCosmolandListing,
  },
];
