// Taranacak dekantçılar. id değerleri canlı `stores` tablosundaki satırlardır; alan adları stores.search_url_template'ten doğrulandı.
// minDelaySec: robots.txt'teki Crawl-delay'den bağımsız, bizim alt sınırımız (hangisi büyükse o kullanılır).
export const STORES = [
  { id: 5, name: "Dekant Parfüm", origin: "https://www.dekantparfum.com.tr", country: "TR", minDelaySec: 30 },
  { id: 6, name: "Dekant Doktoru", origin: "https://www.dekantdoktoru.com", country: "TR", minDelaySec: 5 },
  { id: 7, name: "DecantALL", origin: "https://decantall.com", country: "TR", minDelaySec: 5 },
];
