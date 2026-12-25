// Büyük mağazalar. Gece işine BAĞLI DEĞİL: canlı `stores` satırı açılıp STORES'a eklenene kadar yalnızca trial.mjs kullanır.
// enabled: false olan mağazaya hiçbir istek atılmaz.
export const BIG_STORES = [
  { key: "gratis", name: "Gratis", origin: "https://www.gratis.com", country: "TR", minDelaySec: 10, enabled: true },
  { key: "sevil", name: "Sevil", origin: "https://www.sevil.com.tr", country: "TR", minDelaySec: 10, enabled: true },
  { key: "beymen", name: "Beymen", origin: "https://www.beymen.com", country: "TR", minDelaySec: 10, enabled: true, productRe: /\/tr\/p_[^/]+_\d+$/ },
  { key: "boyner", name: "Boyner", origin: "https://www.boyner.com.tr", country: "TR", minDelaySec: 10, enabled: true, productRe: /-p-\d+$/ },
  { key: "cosmoland", name: "Cosmoland", origin: "https://www.cosmoland.com.tr", country: "TR", minDelaySec: 10, enabled: false },
  { key: "watsons", name: "Watsons", origin: "https://www.watsons.com.tr", country: "TR", minDelaySec: 10, enabled: false },
  { key: "sephora", name: "Sephora", origin: "https://www.sephora.com.tr", country: "TR", minDelaySec: 10, enabled: false },
];
