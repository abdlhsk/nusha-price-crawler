// Avrupa mağazaları. Liste sayfaları yerine site haritası + ürün sayfası okunur: Primor İspanya robots.txt'inde
// 3. sayfadan sonraki listeleri kapatıyor. Ürün sayfaları gece gece dilimle okunur, tam tur en çok CYCLE_NIGHTS gece sürer.
//
// Fiyatı OKUNMAYAN mağazalar (sitede yalnızca arama bağlantısı): Douglas, Nocibé, Flaconi, Sephora, El Corte Inglés ve Notino tarayıcımızı
// 403 ile geri çeviriyor (28.12.2026); Druni'nin şartları içerik ve veritabanı kullanımını yazılı izne bağlıyor. Bunlar buraya eklenmez.
// Marionnaud, The Perfume Shop, Boots ve Superdrug da 403 veriyor; Escentual, Beauty Base, Perfume Click ve Naïma'nın şartları içeriğin yeniden kullanılmasını yasaklıyor.
import { parseParfumdreams, parsePerfumesCompanhia, parsePrimor, parseShopifyList } from "./eu-parse.mjs";

const primorSlug = (u) => u.pathname.split("/").pop().replace(/\.html$/, "").replace(/-\d+$/, "");
const pcSlug = (u) => u.pathname.split("/").filter(Boolean).at(-2) ?? "";

/** Primor eski ürünlere her ülkede aynı numarayı verir ("…-112332.html"): kendi adresiyle eşleşmeyen ürün İspanya'daki adıyla aranır. Yeni ürünlerde numara tutmayabilir, son sözü sayfa başlığı söyler (checkTitle). */
export const primorId = (url) => new URL(url).pathname.match(/-(\d+)\.html$/)?.[1] ?? null;
const primorAbroad = (cc, extra = {}) => ({
  key: `primor-${cc}`, name: "Primor", country: cc.toUpperCase(), origin: `https://${cc}.primor.eu`, sitemaps: [`https://${cc}.primor.eu/media/sitemap_${cc}_product_product.xml`],
  isProduct: (u) => new RegExp(`^/${cc}_${cc}/[^/]+-\\d+\\.html$`).test(u.pathname), namesFrom: "primor-es", idOf: primorId, slug: primorSlug, checkTitle: true, parse: parsePrimor, minDelaySec: 6, ...extra,
});

/** parfumdreams adresi: /Marka/Damenduefte/Seri/Eau-de-Parfum-Spray/index_123.aspx */
const DREAMS = /^\/([^/]+)\/(Damenduefte|Herrenduefte|Unisexduefte|Unisex-Duefte|Duefte)\/([^/]+)\/([^/]+)\/index_\d+\.aspx$/;
const dreamsSlug = (u) => { const [, brand, dept, line, kind] = decodeURIComponent(u.pathname).match(DREAMS) ?? []; return brand ? `${brand}-${line}-${kind}-${dept === "Damenduefte" ? "mujer" : dept === "Herrenduefte" ? "hombre" : ""}` : ""; };

export const EU_STORES = [
  { key: "primor-es", name: "Primor", country: "ES", origin: "https://www.primor.eu", sitemaps: ["https://www.primor.eu/media/sitemap_es_product.xml"], isProduct: (u) => /^\/es_es\/[^/]+-\d+\.html$/.test(u.pathname), slug: primorSlug, checkTitle: true, parse: parsePrimor, minDelaySec: 10 },
  { key: "primor-pt", name: "Primor", country: "PT", origin: "https://pt.primor.eu", sitemaps: ["https://pt.primor.eu/media/sitemap_pt_product_product.xml"], isProduct: (u) => /^\/pt_pt\/[^/]+-\d+\.html$/.test(u.pathname), slug: primorSlug, checkTitle: true, parse: parsePrimor, minDelaySec: 10 },
  {
    key: "pc-pt", name: "Perfumes & Companhia", country: "PT", origin: "https://www.perfumesecompanhia.pt", sitemaps: ["https://www.perfumesecompanhia.pt/sitemap_index.xml"], sitemapFilter: (u) => /-product\.xml$/.test(u),
    isProduct: (u) => /^\/pt\/[^/]+\/\d+M\.html$/.test(u.pathname), slug: pcSlug, gluedSex: true, parse: parsePerfumesCompanhia, minDelaySec: 10,
  },
  primorAbroad("de"), primorAbroad("fr"), primorAbroad("it"),
  {
    key: "parfumdreams-de", name: "parfumdreams", country: "DE", origin: "https://www.parfumdreams.de", sitemaps: ["https://www.parfumdreams.de/Sitemaps/sitemap.de.xml"], sitemapFilter: (u) => /\/Articles\.de\d+\.xml$/.test(u),
    isProduct: (u) => DREAMS.test(decodeURIComponent(u.pathname)), slug: dreamsSlug, parse: parseParfumdreams, minDelaySec: 6, department: (url) => new URL(url).pathname.split("/")[2],
    // Aynı sayfada ayrı sürümler de satılır (Aventus, Aventus Absolu, Aventus Cologne): her satır kendi adıyla eşleştirilir.
    rowName: (row, url) => `${row.title_raw.replace(/\s\d+(?:[.,]\d+)?\s*ml.*$/i, "")} ${/\/Damenduefte\//.test(url) ? "mujer" : /\/Herrenduefte\//.test(url) ? "hombre" : ""}`,
  },
  // Ürün sayfası yerine koleksiyon listesi okunur (sayfada 250 ürün): bütün mağaza her gece birkaç istekle biter.
  { key: "allbeauty-gb", name: "allbeauty", country: "GB", origin: "https://www.allbeauty.com", listing: (n) => `https://www.allbeauty.com/collections/fragrance/products.json?limit=250&page=${n}`, parseList: (t) => parseShopifyList(t, "https://www.allbeauty.com", "GBP"), slug: (u) => u.pathname.split("/").pop(), rowName: (row) => row.title_raw.replace(/\s\d+(?:[.,]\d+)?\s*ml.*$/i, ""), minDelaySec: 6 },
];
