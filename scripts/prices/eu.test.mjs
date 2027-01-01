import assert from "node:assert/strict";
import test from "node:test";
import { buildSlugIndex } from "./lib.mjs";
import { bottleSize, departmentAgrees, euSlug, matchEuName, matchEuUrl, notPerfumeTitle, titleAgrees } from "./eu-match.mjs";
import { parseParfumdreams, parsePerfumesCompanhia, parsePrimor, parseShopifyList } from "./eu-parse.mjs";
import { EU_STORES } from "./eu-stores.mjs";

const P = [
  [1, "carolina herrera good girl", "Carolina Herrera", "Kadın"], [2, "carolina herrera very good girl", "Carolina Herrera", "Kadın"], [3, "dior eau sauvage extreme", "Dior", "Erkek"], [4, "dior sauvage", "Dior", "Erkek"],
  [5, "lattafa perfumes khamrah", "Lattafa Perfumes", "Unisex"], [6, "lattafa perfumes khamrah qahwa", "Lattafa Perfumes", "Unisex"], [7, "antonio banderas the icon", "Antonio Banderas", "Erkek"],
  [8, "hugo boss boss the scent for her", "Hugo Boss", "Kadın"], [9, "rabanne 1 million", "Rabanne", "Erkek"], [10, "dior eau sauvage", "Dior", "Erkek"], [11, "loewe 7", "Loewe", "Erkek"], [12, "calvin klein eternity", "Calvin Klein", "Kadın"], [13, "calvin klein eternity for men", "Calvin Klein", "Erkek"], [14, "calvin klein euphoria", "Calvin Klein", "Kadın"], [15, "hermes terre d hermes", "Hermes", "Erkek"],
  [16, "guerlain mitsouko", "Guerlain", "Kadın"], [17, "chanel no 5 eau de parfum", "Chanel", "Kadın"], [18, "dior homme cologne 2013", "Dior", "Erkek"], [19, "dior homme cologne 2022", "Dior", "Erkek"], [20, "rabanne invictus victory absolu", "Rabanne", "Erkek"], [21, "narciso rodriguez all of me", "Narciso Rodriguez", "Kadın"],
  [22, "creed aventus", "Creed", "Erkek"], [23, "creed aventus cologne", "Creed", "Erkek"], [24, "french avenue vulcan feu", "French Avenue", "Unisex"], [26, "giorgio armani si", "Giorgio Armani", "Kadın"], [27, "dior homme", "Dior", "Erkek"], [25, "giorgio armani armani code parfum", "Giorgio Armani", "Erkek"],
].map(([id, search_text, name, gender]) => ({ id, search_text, gender, brands: { name } }));
const index = buildSlugIndex(P);
const [es, pt, pc] = EU_STORES;
const byKey = (k) => EU_STORES.find((s) => s.key === k);
const cases = [
  [es, "https://www.primor.eu/es_es/carolina-herrera-good-girl-perfume-de-mujer-111731.html", 1],
  [es, "https://www.primor.eu/es_es/carolina-herrera-very-good-girl-edp-111927.html", 2],
  [es, "https://www.primor.eu/es_es/dior-eau-sauvage-extr-me-eau-de-toilette-intense-51087.html", null],
  [pt, "https://pt.primor.eu/pt_pt/lattafa-perfume-unissexo-khamrah-qahwa-144362.html", 6],
  [pt, "https://pt.primor.eu/pt_pt/lattafa-khamrah-eau-de-parfum-unissexo-126179.html", 5],
  [pt, "https://pt.primor.eu/pt_pt/rabanne-one-million-eau-de-toilette-para-homem-1.html", 9],
  [pc, "https://www.perfumesecompanhia.pt/pt/dior-eau-sauvage-eau-de-toilette/5947M.html", 10],
  [pc, "https://www.perfumesecompanhia.pt/pt/dior-eau-sauvage-extreme-eau-de-toilette/5963M.html", 3],
  [pc, "https://www.perfumesecompanhia.pt/pt/calvin-klein-eternityh-eau-de-parfum/1M.html", 13], [pc, "https://www.perfumesecompanhia.pt/pt/calvin-klein-euphorias-eau-de-parfum/2M.html", 14],
  [pc, "https://www.perfumesecompanhia.pt/pt/hermes-terre-dhermes-eau-de-toilette/3M.html", 15],
  [es, "https://www.primor.eu/es_es/calvin-klein-eternity-eau-de-toilette-para-hombre-1.html", 13], [es, "https://www.primor.eu/es_es/calvin-klein-euphoria-eau-de-toilette-para-hombre-1.html", null],
  [es, "https://www.primor.eu/es_es/guerlain-les-legendaires-mitsouko-eau-de-parfum-1.html", 16], [es, "https://www.primor.eu/es_es/chanel-n-5-eau-de-parfum-vaporizador-1.html", 17],
  [es, "https://www.primor.eu/es_es/dior-dior-homme-cologne-1.html", 19], [es, "https://www.primor.eu/es_es/rabanne-invictus-victory-absolu-parfum-intense-1.html", 20],
  [es, "https://www.primor.eu/es_es/armani-si-eau-de-parfum-1.html", 26], [es, "https://www.primor.eu/es_es/armani-si-parfum-1.html", null], [es, "https://www.primor.eu/es_es/dior-dior-homme-eau-de-cologne-1.html", 19],
  // "Intense" burada ayrı üründür
  [es, "https://www.primor.eu/es_es/narciso-rodriguez-all-of-me-eau-de-parfum-intense-1.html", null],
  // parfüm olmayan ya da başka ürün
  [es, "https://www.primor.eu/es_es/carolina-herrera-good-girl-hair-mist-9126.html", null], [es, "https://www.primor.eu/es_es/carolina-herrera-good-girl-edp-recarga-89601.html", null],
  [es, "https://www.primor.eu/es_es/carolina-herrera-good-girl-estuche-112678.html", null], [pt, "https://pt.primor.eu/pt_pt/dior-dior-sauvage-spray-desodorizante-para-homem-24851.html", null],
  [es, "https://www.primor.eu/es_es/w7-good-girl-gone-bad-lip-colour-matte-108260.html", null], [es, "https://www.primor.eu/es_es/antonio-banderas-the-icon-woman-eau-de-parfum-1.html", null],
  [es, "https://www.primor.eu/es_es/hugo-boss-the-scent-le-parfum-for-her-1.html", null],
];
for (const [store, url, id] of cases) test(`${store.key}: ${url.split("/").at(-1)}`, () => { assert.ok(store.isProduct(new URL(url))); assert.equal(matchEuUrl(index, store, url).perfume_id, id); });

test("kısa adlı parfüm yakın eşleşince tarama durmaz", () => assert.doesNotThrow(() => matchEuUrl(index, es, "https://www.primor.eu/es_es/loewe-7-cobalt-eau-de-parfum-1.html")));
test("adres çevirisi", () => { assert.equal(euSlug("dior-dior-eau-sauvage-agua-de-colonia-para-hombre"), "dior-eau-sauvage-edc-erkek"); assert.equal(euSlug("nivea-gel-de-banho"), null); });

const ld = (x) => `<script type="application/ld+json">${JSON.stringify(x)}</script>`;
const offer = (sku, price, stock = "InStock") => ({ "@type": "https://schema.org/Offer", sku, price, priceCurrency: "EUR", availability: `https://schema.org/${stock}` });
const gs1 = (sku, ml, gtin) => `x#variant-${sku}","gs1:productName":"Good Girl - ${ml}ML","gs1:netContent":{"@type":"gs1:QuantitativeValue","gs1:value":${ml},"gs1:unitCode":"MLT"},"gs1:gtin":"${gtin}"`;

test("Primor: her boy kendi fiyatı, ml'si ve barkoduyla", () => {
  const rows = parsePrimor(ld({ "@type": "Product", name: "Good Girl Eau de Parfum", brand: { name: "Carolina Herrera" }, category: "Perfumes > Perfumes de Mujer", offers: [offer("A80", 84.95), offer("A50", 64.95, "OutOfStock")] }) + gs1("A80", 80, "8411061818961") + gs1("A50", 50, "8411061819838"), "https://u");
  assert.deepEqual(rows.map((r) => [r.external_id, r.size_ml, r.price, r.in_stock, r.gtin]), [["A80", 80, 84.95, true, "8411061818961"], ["A50", 50, 64.95, false, "8411061819838"]]);
  assert.equal(rows[0].title_raw, "Carolina Herrera Good Girl Eau de Parfum");
});
test("Primor: tek boylu üründe ml ad kutusundan; parfüm bölümü değilse null", () => {
  const p = { "@type": "Product", name: "Khamrah Eau de Parfum", brand: { name: "Lattafa" }, sku: "K", mpn: "6291108737194", category: "Perfumes > Unisex", offers: [offer(undefined, 24.94)] };
  assert.deepEqual(parsePrimor(ld(p) + '<span class="inline-block text-sm border border-black"> 100 ml </span>', "https://u").map((r) => [r.external_id, r.size_ml, r.price]), [["K", 100, 24.94]]);
  assert.equal(parsePrimor(ld({ ...p, category: "Maquillaje > Labios" }), "https://u"), null);
});
test("Perfumes & Companhia: seçili boy", () => {
  const html = ld({ "@type": "Product", name: "Eau de Toilette", sku: "22891", gtin13: "3348900627475", brand: { name: "Dior" }, offers: offer(undefined, 496.15) }) + '<option value="1" data-url="/x?dwvar_5947M_capacidade=1000ml&amp;pid=22891&amp;quantity=1" selected>';
  assert.deepEqual(parsePerfumesCompanhia(html, "https://u").map((r) => [r.external_id, r.size_ml, r.price, r.gtin, r.title_raw]), [["22891", 1000, 496.15, "3348900627475", "Dior Eau de Toilette"]]);
});

test("Primor DE/FR/IT: aynı numaralı ürün, kendi ülke adresi", () => {
  const fr = byKey("primor-fr"), u = "https://fr.primor.eu/fr_fr/dior-sauvage-eau-de-toilette-112332.html";
  assert.ok(fr.isProduct(new URL(u))); assert.equal(fr.isProduct(new URL("https://fr.primor.eu/fr_fr/soldes")), false);
  assert.equal(fr.idOf(u), "112332"); assert.equal(fr.namesFrom, "primor-es");
  const p = { "@type": "Product", name: "Khamrah", brand: { name: "Lattafa" }, sku: "K", offers: [offer(undefined, 24.94)] };
  for (const category of ["Parfums > Herren", "Profumi > Uomo", "Düfte"]) assert.equal(parsePrimor(ld({ ...p, category }), "https://u").length, 1, category);
});
test("başlık başka ürünü gösteriyorsa fiyat bağlanmaz", () => {
  const p = (id) => index.all.find((x) => x.id === id);
  assert.equal(titleAgrees(p(24), "French Avenue Vulcan Baie Eau de Parfum"), false); assert.equal(titleAgrees(p(24), "French Avenue Vulcan Feu Eau de Parfum"), true);
  assert.equal(titleAgrees(p(13), "Calvin Klein Eternity Eau de Toilette für Herren"), true); assert.equal(titleAgrees(p(19), "Dior Homme Cologne"), true);
});
test("parfumdreams: aynı sayfadaki sürümler ayrı ayrı eşleşir, şişe olmayan boy alınmaz", () => {
  const pd = byKey("parfumdreams-de"), url = "https://www.parfumdreams.de/Creed/Herrenduefte/Aventus/Eau-de-Parfum-Spray/index_1.aspx";
  assert.ok(pd.isProduct(new URL(url))); assert.equal(pd.isProduct(new URL("https://www.parfumdreams.de/GUERLAIN/Make-up/Terracotta/Khol/index_2.aspx")), false);
  assert.equal(matchEuUrl(index, pd, url).perfume_id, 22);
  const v = (productID, name, size, price) => ({ "@type": "Product", productID, name, size, offers: { "@type": "Offer", price, priceCurrency: "EUR", availability: "https://schema.org/InStock" } });
  const rows = parseParfumdreams(ld({ "@type": "ProductGroup", hasVariant: [v("1", "Creed Aventus Eau de Parfum Spray 50 ml", "50 ml", 235), v("2", "Creed Aventus Cologne Eau de Parfum Spray 50 ml", "50 ml", 205), v("3", "Creed Aventus Set", "1 Stk.", 9)] }), url);
  assert.deepEqual(rows.map((r) => [r.external_id, r.size_ml, r.price, matchEuName(index, pd, pd.rowName(r, url)).perfume_id]), [["1", 50, 235, 22], ["2", 50, 205, 23]]);
});
test("allbeauty: liste, sterlin, stok", () => {
  const ab = byKey("allbeauty-gb"), [p] = ab.parseList(JSON.stringify({ products: [{ handle: "p-x-1", vendor: "Rabanne", title: "1 Million Eau de Toilette Spray 100ml", variants: [{ id: 7, title: "Default Title", price: "55.00", available: false }] }] }));
  assert.deepEqual([p.rows[0].external_id, p.rows[0].size_ml, p.rows[0].price, p.rows[0].currency, p.rows[0].in_stock], ["7", 100, 55, "GBP", false]);
  assert.equal(matchEuName(index, ab, ab.rowName(p.rows[0])).perfume_id, 9);
  for (const title of ["1 Million EDT 100 ml + Spritzer 10 ml", "Libre Eau de Parfum 90ml with Travel Spray", "Y Eau de Parfum 200ml &150ml Refill (Worth 294)"]) assert.equal(ab.parseList(JSON.stringify({ products: [{ handle: "x", vendor: "V", title, variants: [{ id: 1, title: "", price: "5", available: true }] }] })).length, 0, title);
});

test("Almanca, Fransızca, İtalyanca adresler", () => {
  for (const [k, u, id] of [
    ["primor-it", "https://it.primor.eu/it_it/calvin-klein-eternity-edt-da-uomo-1.html", 13], ["primor-de", "https://de.primor.eu/de_de/calvin-klein-eternity-eau-de-toilette-fur-herren-1.html", 13],
    ["primor-fr", "https://fr.primor.eu/fr_fr/dior-sauvage-eau-de-toilette-112332.html", 4], ["primor-de", "https://de.primor.eu/de_de/carolina-herrera-good-girl-eau-de-parfum-nachladen-89601.html", null],
    ["primor-it", "https://it.primor.eu/it_it/dior-sauvage-deodorante-spray-24851.html", null], ["primor-de", "https://de.primor.eu/de_de/dior-sauvage-gel-aus-rasieren-107476.html", null],
  ]) assert.equal(matchEuUrl(index, byKey(k), u).perfume_id, id, u);
  assert.equal(notPerfumeTitle("Al Wataniah Body Mist Shagaf Al Ward"), true); assert.equal(notPerfumeTitle("Dior Sauvage Eau de Toilette"), false);
});

const L = buildSlugIndex([[1, "loewe solo loewe", "Loewe", "Erkek"], [2, "loewe solo loewe ella", "Loewe", "Kadın"], [3, "loewe loewe 7", "Loewe", "Erkek"], [4, "loewe loewe 7 cobalt", "Loewe", "Erkek"], [5, "loewe esencia pour homme", "Loewe", "Erkek"], [6, "loewe esencia pour homme eau de parfum", "Loewe", "Erkek"],
  [7, "karl lagerfeld karl lagerfeld for her", "Karl Lagerfeld", "Kadın"], [8, "tom ford black orchid", "Tom Ford", "Kadın"], [9, "calvin klein eternity", "Calvin Klein", "Kadın"], [10, "calvin klein eternity for men", "Calvin Klein", "Erkek"], [11, "chanel chance eau splendide", "Chanel", "Kadın"]].map(([id, search_text, name, gender]) => ({ id, search_text, gender, brands: { name } })));
const onL = (x) => matchEuUrl(L, es, `https://www.primor.eu/es_es/${x}.html`);
test("Primor'un eksik ya da belirsiz yazdığı adlar", () => {
  for (const [x, id] of [["loewe-solo-loewe-edt-111390", 1], ["loewe-solo-loewe-ella-edt-111919", 2], ["loewe-solo-loewe-ella-edp-111921", 2], ["loewe-loewe-7-112448", 3], ["loewe-7-cobalt-edp-112439", 4], ["loewe-esencia-pour-homme-112450", 5], ["loewe-esencia-eau-de-parfum-112449", 6], ["tom-ford-black-orchid-112301", 8], ["calvin-klein-eternity-eau-de-toilette-1", 9],
    // ayrı ürünler, setler, yalnızca marka kalan ad
    ["loewe-loewe-7-elixir-eau-de-parfum-pour-homme-114304", null], ["loewe-esencia-elixir-eau-de-parfum-112563", null], ["loewe-solo-loewe-ella-eau-de-parfum-estuche-de-regalo-144385", null], ["karl-lagerfeld-pour-homme-eau-de-toilette-90422", null], ["tom-ford-black-orchid-hydrating-emulsion-1", null], ["loewe-solo-loewe-para-ella-eau-de-toilette-1", null], ["chanel-chance-eau-splendide-144696", null], ["chanel-chance-eau-splendide-eau-de-parfum-1", 11]]) assert.equal(onL(x).perfume_id, id, x);
});
test("türü ya da cinsiyeti yazmayan ad, mağazanın bölümü doğrulamazsa alınmaz", () => {
  const seven = onL("loewe-loewe-7-112448"), esencia = onL("loewe-esencia-eau-de-parfum-112449");
  assert.equal(departmentAgrees(seven, "Perfumes > Perfumes de Hombre"), true); assert.equal(departmentAgrees(seven, "Maquillaje > Labios"), false); assert.equal(departmentAgrees(seven, undefined), false);
  assert.equal(departmentAgrees(esencia, "Perfumes > Perfumes de Hombre"), true); assert.equal(departmentAgrees(esencia, "Perfumes > Perfumes de Mujer"), false); assert.equal(departmentAgrees(esencia, "Perfumes"), false);
  assert.equal(departmentAgrees(onL("loewe-solo-loewe-edt-111390"), undefined), true);
  const rows = parsePrimor(ld({ "@type": "Product", name: "Loewe 7", brand: { name: "Loewe" }, sku: "K", category: "Perfumes > Perfumes de Hombre", offers: [offer(undefined, 60)] }), "https://u");
  assert.deepEqual([50, 200, 400, null].map(bottleSize), [true, true, false, false]);
  assert.equal(rows.department, "Perfumes > Perfumes de Hombre"); assert.equal("department" in rows[0], false);
});
