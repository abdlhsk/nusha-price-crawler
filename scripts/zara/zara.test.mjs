import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSlugIndex } from "../prices/lib.mjs";
import { MASSIMO, isSetUrl, massimoProduct, priceFromText, priceOf, toRows, zaraProductId, zaraSlug } from "./zara.mjs";

const P = (id, name, gender = null) => ({ id, search_text: `zara ${name}`, gender, brands: { name: "Zara" } });
const index = buildSlugIndex([P(1, "vibrant leather eau de parfum", "Erkek"), P(2, "vibrant leather oud", "Erkek"), P(3, "vibrant leather extreme", "Erkek"), P(4, "vibrant leather summer breeze", "Erkek"), P(5, "orchid", "Kadın"), P(6, "fashionably london", "Kadın"), P(7, "red zara temptation winter 2026", "Kadın"), P(8, "vibrant leather", "Erkek"), P(9, "orchid 2019", "Kadın")]);
const url = (s, id) => `https://www.zara.com/tr/tr/${s}-p${id}.html`;

test("yalnızca Zara Türkiye ürün sayfası", () => {
  assert.equal(zaraProductId(url("vibrant-leather-edp-100ml--3-38-fl-oz-", "20210721")), "20210721");
  for (const u of ["https://www.zara.com/us/en/x-p20210721.html", "https://www.zara.com/tr/en/woman-accessories-perfumes-l1017.html", "https://sahte-zara.com/tr/tr/x-p20210721.html", "bozuk"]) assert.equal(zaraProductId(u), null);
});

test("fiyat: birim fiyat sayılmaz, indirimli olan alınır, belirsizse boş", () => {
  assert.equal(priceFromText("890,00 TL 1.483,33 TL/100ml"), 890);
  assert.equal(priceFromText("<strong>1.390,00 TL</strong> · Eau de Parfum"), 1390);
  assert.equal(priceFromText("850,00 TL · 690,00 TL"), 690);
  assert.equal(priceFromText("30 ml 690 TL, 80 ml 1.390 TL"), null);
  assert.equal(priceFromText("ORCHID & GARDENIA 650.00 TL"), 650);
  assert.equal(priceFromText("fiyat yok"), null);
  assert.equal(priceOf({ product: { offers: [{ price: "790.00", priceCurrency: "TRY" }] }, description: "890,00 TL" }), 790);
  assert.equal(priceOf({ product: { offers: [{ price: "35", priceCurrency: "USD" }] } }), null);
});

test("set, çoklu paket ve parfüm olmayan ürün atılır", () => {
  for (const t of ["VIBRANT LEATHER + OUD VIBRANT LEATHER EDP 2 X 60ML ( 2.03 FL.OZ )", "ORCHID & GARDENIA EDP 2X30 ML", "DERİ CEKET"]) assert.equal(zaraSlug(t), null);
  assert.equal(zaraSlug("A NIGHT EDP 100 ML"), null);
  assert.equal(isSetUrl(url("vibrant-leather-edp-100-ml--3-38-fl--oz--12-ml--0-41-fl--oz-", "20000001")), true);
  assert.equal(isSetUrl(url("vibrant-leather-edp-100ml--3-38-fl-oz-", "20210721")), false);
  assert.equal(zaraSlug("VIBRANT LEATHER EDP 100ML (3,38 FL.OZ) | ZARA Türkiye"), "zara-vibrant-leather-edp");
});

test("gerçek başlıklar doğru parfüme gider", () => {
  const id = (title, s = "x") => toRows([{ url: url(s, "20000001"), title }], index)[0]?.perfume_id ?? null;
  assert.equal(id("VIBRANT LEATHER EDP 100ML (3,38 FL.OZ)"), 1);
  assert.equal(id("OUD VIBRANT LEATHER EDP 100 ML (3,4 FL.OZ)"), 2);
  assert.equal(id("VIBRANT LEATHER EXTREME EDP 100ML (3,4 FL.OZ)"), 3);
  assert.equal(id("VIBRANT LEATHER SUMMER BREEZE EDP 100ML (3,38 FL.OZ)"), 4);
  assert.equal(id("ORCHID EDP 90ML (3.04 FL. OZ)."), 5);
  assert.equal(id("FASHIONABLY LONDON EDP 100ML (3.4 FL.OZ)."), 6);
  assert.equal(id("AMBER FUSION EDP 80 ML (2.71 FL. OZ)."), null);
});

test("aynı üründe çelişen fiyat: yeni tarihli kazanır, tarih yoksa fiyat boş kalır; eski sonucun fiyatı alınmaz", () => {
  const now = Date.parse("2026-12-26"), r = (price, page_age, s = "orchid-edp-90-ml") => ({ url: url(s, "20120820"), title: "ORCHID EDP 90 ML", description: `${price} TL`, page_age });
  const price = (...list) => { const rows = toRows(list, index, now); assert.equal(rows.length, 1); return rows[0].price; };
  assert.equal(price(r(790), r(890)), null);
  assert.equal(price(r(790, "2026-10-01"), r(890, "2026-12-01")), 890);
  assert.equal(price(r(790, "2024-01-01")), null);
  assert.deepEqual(toRows([r(890)], index, now)[0], { external_id: "20120820", product_url: url("orchid-edp-90-ml", "20120820"), title_raw: "ORCHID EDP 90 ML · arama", size_ml: 90, price: 890, perfume_id: 5, match_method: "fuzzy", match_score: 0.99 });
});

test("Massimo Dutti: ad adresten okunur, her ülke Türkiye bağlantısına çevrilir, fiyat yalnızca Türkiye sayfasından", () => {
  const M = (id, name) => ({ id, search_text: `massimo dutti ${name}`, gender: "Unisex", brands: { name: "Massimo Dutti" } });
  const ix = buildSlugIndex([M(1, "black evening"), M(2, "matcha musk"), M(3, "satin signature"), M(4, "massimo dutti"), M(5, "leather statement"), M(6, "bamboo neroli"), M(7, "white evening")]);
  const run = (...list) => toRows(list, ix, Date.now(), MASSIMO);
  const one = (path, description = "") => run({ url: `https://www.massimodutti.com${path}`, title: "Massimodutti", description })[0];
  assert.deepEqual(one("/hu/black-evening-eau-de-parfum-100-ml-l01550682", "2.250 TL"), { external_id: "01550682", product_url: "https://www.massimodutti.com/tr/black-evening-eau-de-parfum-100-ml-l01550682", title_raw: "BLACK EVENING EAU DE PARFUM · arama", size_ml: 100, price: null, perfume_id: 1, match_method: "exact", match_score: 1 });
  assert.equal(one("/tr/black-evening-eau-de-parfum-100-ml-l01550682", "2.250 TL").price, 2250);
  assert.equal(one("/us/100-ml-massimo-dutti-matcha--musk-eau-de-parfum-l01550700").perfume_id, 2);
  assert.equal(one("/us/100ml-massimo-dutti-bamboo--neroli-eau-de-parfum-l01550701").perfume_id, 6);
  assert.equal(one("/us/100-ml-irreplaceable-iris-eau-de-parfum-l01550407"), undefined);
  for (const p of ["/tr/slim-fit-jean-l00300106", "/tr/men/perfums-mc-n3120", "/us/black-evening-perfume-candle-l01550999"]) assert.equal(massimoProduct(`https://www.massimodutti.com${p}`), null);
});
