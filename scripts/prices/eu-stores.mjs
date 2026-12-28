// Avrupa mağazaları (İspanya, Portekiz). Liste sayfaları yerine site haritası + ürün sayfası okunur: Primor İspanya robots.txt'inde
// 3. sayfadan sonraki listeleri kapatıyor. Ürün sayfaları gece gece dilimle okunur, tam tur en çok CYCLE_NIGHTS gece sürer.
//
// Fiyatı OKUNMAYAN mağazalar (sitede yalnızca arama bağlantısı): Douglas, Nocibé, Flaconi, Sephora, El Corte Inglés ve Notino tarayıcımızı
// 403 ile geri çeviriyor (28.12.2026); Druni'nin şartları içerik ve veritabanı kullanımını yazılı izne bağlıyor. Bunlar buraya eklenmez.
import { parsePerfumesCompanhia, parsePrimor } from "./eu-parse.mjs";

const primorSlug = (u) => u.pathname.split("/").pop().replace(/\.html$/, "").replace(/-\d+$/, "");
const pcSlug = (u) => u.pathname.split("/").filter(Boolean).at(-2) ?? "";

export const EU_STORES = [
  { key: "primor-es", name: "Primor", country: "ES", origin: "https://www.primor.eu", sitemaps: ["https://www.primor.eu/media/sitemap_es_product.xml"], isProduct: (u) => /^\/es_es\/[^/]+-\d+\.html$/.test(u.pathname), slug: primorSlug, parse: parsePrimor, minDelaySec: 10 },
  { key: "primor-pt", name: "Primor", country: "PT", origin: "https://pt.primor.eu", sitemaps: ["https://pt.primor.eu/media/sitemap_pt_product_product.xml"], isProduct: (u) => /^\/pt_pt\/[^/]+-\d+\.html$/.test(u.pathname), slug: primorSlug, parse: parsePrimor, minDelaySec: 10 },
  {
    key: "pc-pt", name: "Perfumes & Companhia", country: "PT", origin: "https://www.perfumesecompanhia.pt", sitemaps: ["https://www.perfumesecompanhia.pt/sitemap_index.xml"], sitemapFilter: (u) => /-product\.xml$/.test(u),
    isProduct: (u) => /^\/pt\/[^/]+\/\d+M\.html$/.test(u.pathname), slug: pcSlug, gluedSex: true, parse: parsePerfumesCompanhia, minDelaySec: 10,
  },
];
