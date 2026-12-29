// Fiyatı mağazanın satış ortaklığı ağından gelen hazır listeyle alınan mağazalar. Liste adresi yalnızca GitHub Secret'ta durur (içinde hesap anahtarı var).
// noon.com sayfaları okunmaz: site tarayıcımıza yanıt vermiyor (29.12.2026, iki deneme), kendi ortaklık şartları (md. 8.4) da otomatik okumayı yasaklıyor.
export const FEED_STORES = [
  { key: "noon-sa", name: "Noon", country: "SA", currency: "SAR", env: "NOON_FEED_SA" },
  { key: "noon-ae", name: "Noon", country: "AE", currency: "AED", env: "NOON_FEED_AE" },
];
