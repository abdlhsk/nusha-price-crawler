import assert from "node:assert/strict";
import test from "node:test";
import { buildSlugIndex } from "./lib.mjs";
import { euSlug, matchEuUrl } from "./eu-match.mjs";
import { parsePerfumesCompanhia, parsePrimor } from "./eu-parse.mjs";
import { EU_STORES } from "./eu-stores.mjs";

const P = [
  [1, "carolina herrera good girl", "Carolina Herrera", "Kadın"], [2, "carolina herrera very good girl", "Carolina Herrera", "Kadın"], [3, "dior eau sauvage extreme", "Dior", "Erkek"], [4, "dior sauvage", "Dior", "Erkek"],
  [5, "lattafa perfumes khamrah", "Lattafa Perfumes", "Unisex"], [6, "lattafa perfumes khamrah qahwa", "Lattafa Perfumes", "Unisex"], [7, "antonio banderas the icon", "Antonio Banderas", "Erkek"],
  [8, "hugo boss boss the scent for her", "Hugo Boss", "Kadın"], [9, "rabanne 1 million", "Rabanne", "Erkek"], [10, "dior eau sauvage", "Dior", "Erkek"], [11, "loewe 7", "Loewe", "Erkek"], [12, "calvin klein eternity", "Calvin Klein", "Kadın"], [13, "calvin klein eternity for men", "Calvin Klein", "Erkek"], [14, "calvin klein euphoria", "Calvin Klein", "Kadın"], [15, "hermes terre d hermes", "Hermes", "Erkek"],
].map(([id, search_text, name, gender]) => ({ id, search_text, gender, brands: { name } }));
const index = buildSlugIndex(P);
const [es, pt, pc] = EU_STORES;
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
  // parfüm olmayan ya da başka ürün
  [es, "https://www.primor.eu/es_es/carolina-herrera-good-girl-hair-mist-9126.html", null], [es, "https://www.primor.eu/es_es/carolina-herrera-good-girl-edp-recarga-89601.html", null],
  [es, "https://www.primor.eu/es_es/carolina-herrera-good-girl-estuche-112678.html", null], [pt, "https://pt.primor.eu/pt_pt/dior-dior-sauvage-spray-desodorizante-para-homem-24851.html", null],
  [es, "https://www.primor.eu/es_es/w7-good-girl-gone-bad-lip-colour-matte-108260.html", null], [es, "https://www.primor.eu/es_es/antonio-banderas-the-icon-woman-eau-de-parfum-1.html", null],
  [es, "https://www.primor.eu/es_es/hugo-boss-the-scent-le-parfum-for-her-1.html", null],
];
for (const [store, url, id] of cases) test(`${store.key}: ${url.split("/").at(-1)}`, () => { assert.ok(store.isProduct(new URL(url))); assert.equal(matchEuUrl(index, store, url).perfume_id, id); });

test("kısa adlı parfüm yakın eşleşince tarama durmaz", () => assert.doesNotThrow(() => matchEuUrl(index, es, "https://www.primor.eu/es_es/loewe-7-cobalt-eau-de-parfum-1.html")));
test("adres çevirisi", () => { assert.equal(euSlug("dior-dior-homme-agua-de-colonia-para-hombre"), "dior-homme-edc-erkek"); assert.equal(euSlug("nivea-gel-de-banho"), null); });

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
