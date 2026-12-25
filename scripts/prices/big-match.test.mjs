import assert from "node:assert/strict";
import test from "node:test";
import { buildSlugIndex } from "./lib.mjs";
import { matchBigStoreUrl } from "./big-match.mjs";

const P = [[1, "dior sauvage", "Dior"], [2, "dior sauvage eau de parfum", "Dior"], [3, "dior sauvage parfum", "Dior"], [4, "rabanne invictus", "Rabanne"], [5, "rabanne invictus victory elixir", "Rabanne"], [6, "creed aventus", "Creed"], [7, "creed aventus for her", "Creed"], [8, "versace crystal noir", "Versace"], [9, "versace crystal noir parfum", "Versace"], [10, "avon pur blanca", "Avon"]];
const index = buildSlugIndex(P.map(([id, search_text, name]) => ({ id, search_text, brands: { name } })));
const cases = {
  "https://x/erkek-parfum/dior-sauvage-edt-erkek-parfum-100-ml-p-1": 1,
  "https://x/dior-sauvage-edp-erkek-parfum-100-ml-p-1": 2, // "erkek parfum" Parfum sürümü sayılmaz
  "https://x/dior-sauvage-parfum-100-ml-erkek-parfum-p-1": 3,
  "https://x/paco-rabanne-invictus-victory-elixir-erkek-parfum-50-ml-p-1": 5,
  "https://x/paco-rabanne-invictus-edt-erkek-parfum-100-ml-p-1": 4,
  "https://x/tr/p_creed-aventus-edp-100-ml-erkek-parfum_1756827": 6,
  "https://x/tr/p_creed-aventus-for-her-edp-75-ml-kadin-parfum_227099": 7,
  "https://x/versace-crystal-noir-edt-90-ml-parfum-p-466742": 8, // sondaki "parfum" ürün türü
  "https://x/versace-crystal-noir-parfum-90-ml-p-1": 9,
  "https://x/avon-pur-blanca-petal-edt-kadin-parfum-50-ml-p-1": null,
  "https://x/tr/p_creed-millesime-aventus-edp-240-ml-erkek-parfum_1561259": 6,
  "https://x/dior-sauvage-edt-100-ml-deodorant-seti-p-1": null,
  "https://x/dior-sauvage-deodorant-150-ml-p-1": null,
  "https://x/dior-sauvage-elixir-erkek-parfum-60-ml-p-1": null,
};
for (const [url, id] of Object.entries(cases)) test(url, () => assert.equal(matchBigStoreUrl(index, url).perfume_id, id));

import { parseBeymenListing } from "./big-listing.mjs";
test("Beymen listesi: ad, ml, liste fiyatı, stok; sepet indirimi fiyata yazılmaz", () => {
  const item = (id, extra) => JSON.stringify({ productId: id, displayName: "Oud Wood 50 ml \"Erkek\" {x} Parfüm", brandName: "Tom Ford", productUrl: `/tr/p_tom-ford-oud-wood_${id}`, actualPrice: 21100, secondPrice: 14770, productStatus: "in_stock", isOutOfStock: false, tagParams: { a: 1 }, ...extra });
  const rows = parseBeymenListing(`<script>[${item(1)},${item(1)},${item(2, { productStatus: "out_of_stock" })}]</script>`, "https://www.beymen.com");
  assert.equal(rows.length, 2);
  assert.deepEqual([rows[0].size_ml, rows[0].price, rows[0].basket_price, rows[0].in_stock, rows[1].in_stock], [50, 21100, 14770, true, false]);
});

test("parfüm kategorisinden gelen adreste edp/parfum yazmasa da eşleşir, deodorant elenir", () => {
  const o = { inPerfumeCategory: true };
  assert.equal(matchBigStoreUrl(index, "https://x/tr/p_creed-millesime-aventus-100ml_304349", o).perfume_id, 6);
  assert.equal(matchBigStoreUrl(index, "https://x/tr/p_creed-aventus-deodorant-75-ml_1", o).perfume_id, null);
});
