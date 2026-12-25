// Büyük mağazalar: ürün sayfası çekilmez, parfüm kategorisinin liste sayfaları okunur (sayfa başına 24–48 ürün, fiyat ve stok hazır).
// Mağazanın canlı `stores` satırı adıyla bulunur; satır yoksa ya da silinmişse o mağaza taranmaz.
import { parseBeymenListing, parseBoynerListing } from "./big-listing.mjs";

export const BIG_STORES = [
  { key: "beymen", name: "Beymen", origin: "https://www.beymen.com", country: "TR", minDelaySec: 10, listing: "https://www.beymen.com/tr/kozmetik-parfum-30897", parse: parseBeymenListing },
  { key: "boyner", name: "Boyner", origin: "https://www.boyner.com.tr", country: "TR", minDelaySec: 10, listing: "https://www.boyner.com.tr/parfum-x-c4001", parse: parseBoynerListing },
];
