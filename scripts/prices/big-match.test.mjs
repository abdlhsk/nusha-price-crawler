import assert from "node:assert/strict";
import test from "node:test";
import { buildSlugIndex } from "./lib.mjs";
import { dropPriceOutliers, matchBigStoreUrl } from "./big-match.mjs";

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

import { parseBeymenListing, parseBoynerListing } from "./big-listing.mjs";
test("Beymen listesi: koşulsuz sepet indirimi fiyat olur ve işaretlenir, koşullusu yok sayılır", () => {
  const item = (id, extra) => JSON.stringify({ productId: id, displayName: "Oud Wood 50 ml \"Erkek\" {x} Parfüm", brandName: "Tom Ford", productUrl: `/tr/p_tom-ford-oud-wood_${id}`, actualPrice: 21100, productStatus: "in_stock", isOutOfStock: false, productPromotions: [], ...extra });
  const promo = (t) => ({ productPromotions: [{ campaignTitle: t, promotedPrice: 14770, showPrice: true }] });
  const { rows, total } = parseBeymenListing(`<script>{"totalCount":5072,"products":[${item(1)},${item(1)},${item(2, promo("Sepette %30"))},${item(3, promo("Sepette 2. ürüne %30"))},${item(4, { productStatus: "out_of_stock" })}]}</script>`, "https://www.beymen.com");
  assert.equal(total, 5072);
  assert.deepEqual(rows.map((r) => [r.price, r.basket, r.in_stock]), [[21100, false, true], [14770, true, true], [21100, false, true], [21100, false, false]]);
  assert.equal(rows[0].size_ml, 50);
});
test("Boyner listesi: bestOffer = sepette, eski fiyat yazılmaz", () => {
  const p = (id, PriceInfo) => ({ Title: "Versace Crystal Noir Edt 90 ml Parfüm", Stock: 129, Colors: [{ Url: `versace-crystal-noir-edt-90-ml-parfum-p-${id}` }], PriceInfo });
  const data = { a: { TotalCount: 3666, Products: [p(1, { Price: "5.295,50", OldPrice: "7.565", CampaignType: "bestOffer" }), p(2, { Price: "7.565", OldPrice: null, CampaignType: null })] } };
  const { rows, total } = parseBoynerListing(`<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>`, "https://www.boyner.com.tr");
  assert.equal(total, 3666);
  assert.deepEqual(rows.map((r) => [r.price, r.basket, r.size_ml, r.product_url]), [[5295.5, true, 90, "https://www.boyner.com.tr/versace-crystal-noir-edt-90-ml-parfum-p-1"], [7565, false, 90, "https://www.boyner.com.tr/versace-crystal-noir-edt-90-ml-parfum-p-2"]]);
});
test("parfüm kategorisinden gelen adreste edp/parfum yazmasa da eşleşir, deodorant elenir", () => {
  const o = { inPerfumeCategory: true };
  assert.equal(matchBigStoreUrl(index, "https://x/tr/p_creed-millesime-aventus-100ml_304349", o).perfume_id, 6);
  assert.equal(matchBigStoreUrl(index, "https://x/tr/p_creed-aventus-deodorant-75-ml_1", o).perfume_id, null);
});
test("başlıktaki gerçek Parfum sürümü ana parfüme yapışmaz, ürün türü 'Parfüm' eşleşmeyi bozmaz", () => {
  const go = (slug, title) => matchBigStoreUrl(index, `https://x/tr/p_${slug}_1`, { inPerfumeCategory: true, title }).perfume_id;
  assert.equal(go("creed-aventus-parfum-90-ml-erkek-parfum", "Creed Aventus Parfum 90 ml Erkek Parfüm"), null);
  assert.equal(go("creed-aventus-parfum-90-ml", "Creed Aventus Parfüm 90 ml"), 6);
  assert.equal(go("dior-sauvage-parfum-100-ml", "Dior Sauvage Parfum 100 ml"), 3);
  assert.equal(go("dior-sauvage-eau-de-parfum-100-ml", "Dior Sauvage Eau de Parfum 100 ml"), 2);
  assert.equal(go("creed-aventus-edp-3x10ml", "Creed Aventus EDP 3*10ml"), null);
});
test("aynı adlı vücut spreyi (ml'ye göre aşırı ucuz) atılır, küçük ve büyük şişe kalır", () => {
  const r = (size_ml, price) => ({ perfume_id: 1, size_ml, price });
  assert.deepEqual(dropPriceOutliers([r(50, 13715), r(30, 9800), r(150, 3932.5)]).map((x) => x.size_ml), [50, 30]);
  assert.equal(dropPriceOutliers([r(10, 3433), r(50, 9761), r(100, 14609)]).length, 3);
});
