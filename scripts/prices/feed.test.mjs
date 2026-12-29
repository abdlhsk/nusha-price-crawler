// Örnek listeler elle yazıldı (gerçek noon verisi değildir); alan adları Admitad'ın belgelerindeki biçimlerdir.
import assert from "node:assert/strict";
import test from "node:test";
import { cheapestPerSize, feedName, feedRecords, feedRow } from "./feed-parse.mjs";

const read = async (text, size) => { const out = []; for await (const r of feedRecords((function* () { for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size); })())) out.push(r); return out; };
const CSV = 'id;available;currencyId;name;price;url;vendor\r\nA1;true;SAR;"Sauvage; ""EDT"" 100ml";350.50;https://x.example/a;Dior\r\nA2;false;SAR;Eros EDT 50ml;200;https://x.example/b;Versace\r\n';
const YML = '<?xml version="1.0"?><yml_catalog><shop><categories><category id="7">Fragrance</category></categories><offers><offer id="B1" available="true"><url>https://x.example/c?a=1&amp;b=2</url><price>99</price><currencyId>AED</currencyId><categoryId>7</categoryId><name><![CDATA[Khamrah EDP 100ml]]></name><vendor>Lattafa</vendor><barcode>6291108730515</barcode></offer></offers></shop></yml_catalog>';
const GM = '<rss><channel><item><g:id>C1</g:id><g:title>Lattafa Khamrah EDP 100ml</g:title><g:link>https://x.example/d</g:link><g:price>120.00 AED</g:price><g:sale_price>99.00 AED</g:sale_price><g:availability>out of stock</g:availability></item></channel></rss>';

for (const size of [1, 7, 5000]) test(`üç liste biçimi, ${size} karakterlik parçalarla`, async () => {
  const [a, b] = (await read(CSV, size)).map((r) => feedRow(r, "SAR"));
  assert.deepEqual([a.title_raw, a.price, a.size_ml, a.in_stock], ['Dior Sauvage; "EDT" 100ml', 350.5, 100, true]);
  assert.equal(b.in_stock, false);
  const [y] = await read(YML, size);
  assert.equal(y.category, "Fragrance");
  assert.deepEqual(feedRow(y, "AED"), { product_url: "https://x.example/c?a=1&b=2", external_id: "B1", gtin: "6291108730515", title_raw: "Lattafa Khamrah EDP 100ml", size_ml: 100, price: 99, currency: "AED", in_stock: true });
  const g = feedRow((await read(GM, size))[0], "AED");
  assert.deepEqual([g.price, g.in_stock], [99, false]);
});
test("başka ülkenin para birimi yazılmaz", async () => assert.equal(feedRow((await read(YML, 99))[0], "SAR"), null));
test("cinsiyet yalnızca konsantrasyondan sonra ayrılır", () => {
  assert.equal(feedName("Paco Rabanne 1 Million EDT For Men 100ml"), "Paco Rabanne 1 Million EDT erkek 100ml");
  assert.equal(feedName("Calvin Klein Eternity For Men EDT 100ml"), "Calvin Klein Eternity For Men EDT 100ml");
});
test("parfüm ve boy başına stoktaki en ucuz satır", () => {
  const r = (perfume_id, size_ml, price, in_stock = true) => ({ perfume_id, size_ml, price, in_stock });
  assert.deepEqual(cheapestPerSize([r(1, 100, 90), r(1, 100, 80), r(1, 50, 60), r(1, 100, 10, false)]).map((x) => x.price), [80, 60]);
});
