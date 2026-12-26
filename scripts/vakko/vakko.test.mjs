import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSlugIndex } from "../prices/lib.mjs";
import { parseList, toRows } from "./vakko.mjs";

const item = (slug, code, value, inStock = true, category = "kadin-parfum") => ({ code, name: slug.replace(/-/g, " ").toUpperCase(), url: `/${category}/${slug}-p-${code}`, price: { currencyIso: "TRY", value }, stock: { stockLevelStatus: inStock ? "inStock" : "outOfStock" }, sizeDetail: [{ inStock }] });
const page = (...products) => `<html><script id="ng-state" type="application/json">${JSON.stringify({ "cx-state": { product: { search: { results: { products, pagination: { totalResults: products.length } } } } } })}</script></html>`;
const P = ["infiniti for him|Erkek", "infiniti for us|Unisex", "infiniti for her no 1|Kadın", "infiniti for her no 2|Kadın", "infiniti for her glam|Kadın", "katia|Kadın", "v de vakko|Erkek"].map((x, i) => ({ id: i + 1, search_text: `vakko ${x.split("|")[0]}`, gender: x.split("|")[1], brands: { name: "Vakko" } }));

test("Vakko: şişeler doğru parfüme bağlanır, set ve parfüm olmayan ürünler alınmaz", () => {
  const { rows, total } = parseList(page(
    item("infiniti-for-him-edp-100-ml", "M403221347-0012", 7250), item("infiniti-for-him-edp-50-ml", "M403221348-0001", 5450, false),
    item("infiniti-for-us-unisex-edp-50-ml", "M400240917-0012-0001", 5950), item("infiniti-for-her-no-2-100ml", "M402690082-0001", 7250), item("infiniti-for-her-glam-100ml", "M400285060-0055", 7250),
    item("katia-edt-50-ml", "M400240920-0001-0001", 3000), item("v-de-vakko-edt-50-ml", "M400240933-0012-0002", 3000), item("ninety-femme-edp-100-ml", "M405497436-0001", 9000),
    item("infiniti-for-him-2-li-set-edp-dus-jeli", "M400240911-0001-0001", 8000), item("infiniti-for-her-no-1-body-mist-100-ml", "M400240903-0001", 2000), item("cellular-sunscreen-spf-50", "M408512988-0001", 900),
  ));
  assert.equal(total, 11);
  assert.deepEqual(toRows(rows, buildSlugIndex(P)).map((r) => [r.perfume_id, r.size_ml, r.price, r.in_stock]), [[1, 100, 7250, true], [1, 50, 5450, false], [2, 50, 5950, true], [4, 100, 7250, true], [5, 100, 7250, true], [6, 50, 3000, true], [7, 50, 3000, true]]);
});
test("Vakko: sayfanın yapısı değişirse hata verir", () => assert.throws(() => parseList("<html></html>")));
