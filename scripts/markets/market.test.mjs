import assert from "node:assert/strict";
import { test } from "node:test";
import { marketHits, marketIndex, marketOf, marketQuery } from "./market-match.mjs";
import { desiredRows, pickNext } from "./market-crawl.mjs";

const P = [
  [1, "Lattafa Perfumes", "Khamrah"], [2, "Lattafa Perfumes", "Khamrah Qahwa"], [3, "Creed", "Aventus", "Erkek"], [4, "Creed", "Aventus for Her", "Kadın"],
  [5, "Dior", "Sauvage", "Erkek"], [6, "Dior", "Sauvage Elixir", "Erkek"], [7, "MAD", "MAD A115"], [8, "Lattafa Perfumes", "Qaa'ed Intense"], [9, "Gucci", "Flora by Gucci Gracious Tuberose", "Kadın"],
  [10, "Dior", "Homme Parfum", "Erkek"], [11, "Azzaro", "The Most Wanted", "Erkek"], [12, "Rabanne", "1 Million Parfum", "Erkek"],
  [13, "Rasasi", "Rasasi"], [14, "Rasasi", "Hawas Ice"], [15, "Dior", "Eau Sauvage Parfum", "Erkek"], [16, "Chanel", "No 5 L'Eau", "Kadın"], [17, "Chanel", "No 5", "Kadın"], [18, "Michael Kors", "Michael", "Kadın"], [19, "Louis Vuitton", "Symphony"], [20, "Dior", "Eau Sauvage", "Erkek"], [21, "Giorgio Armani", "Armani Mania", "Erkek"], [22, "Afnan", "9pm", "Erkek"],
].map(([id, brand, name, gender = null]) => ({ id, name, gender, search_text: name.startsWith(brand) ? name.toLowerCase() : `${brand} ${name}`.toLowerCase(), brands: { name: brand, slug: brand.toLowerCase() } }));
const index = marketIndex(P);
const of = (id, url, title = "") => marketOf(index, id, { url, title });

test("ürün sayfası doğru mağaza ve parfüme gider", () => {
  assert.equal(of(3, "https://www.trendyol.com/creed/aventus-edp-100-ml-erkek-parfum-3508441001114-p-4443649", "Creed Aventus Parfüm EDP 100 ml Erkek"), "trendyol");
  assert.equal(of(3, "https://www.hepsiburada.com/creed-aventus-edp-100-ml-pm-HBC00007AQCSL"), "hepsiburada");
  assert.equal(of(3, "https://www.n11.com/urun/creed-aventus-erkek-parfum-edp-100-ml-2311625"), "n11");
  assert.equal(of(1, "https://www.amazon.com.tr/Lattafa-Khamrah-Unisex-Parf%C3%BCm/dp/B0CN9PWGGL"), "amazon");
  assert.equal(of(7, "https://www.hepsiburada.com/mad-a115-selective-100-ml-erkek-parfum-pm-HBC00003N5X2H-yorumlari"), "hepsiburada");
  assert.equal(of(8, "https://www.trendyol.com/lattafa/qaaed-intense-edp-100-ml-p-335515258"), "trendyol");
  assert.equal(of(9, "https://www.hepsiburada.com/gucci/flora-gracious-tuberose-edt-100-ml-kadin-parfumu-p-HBV01", "Gucci Flora Gracious Tuberose EDT"), "hepsiburada");
});
test("kardeş parfüm, başka sürüm ve başka cinsiyet sayılmaz", () => {
  assert.equal(of(1, "https://www.trendyol.com/lattafa/khamrah-qahwa-eau-de-parfum-100-ml-p-1044783328"), null);
  assert.equal(of(2, "https://www.trendyol.com/lattafa/khamrah-qahwa-eau-de-parfum-100-ml-p-1044783328"), "trendyol");
  assert.equal(of(5, "https://www.trendyol.com/dior/sauvage-elixir-60-ml-p-1"), null);
  assert.equal(of(3, "https://www.trendyol.com/creed/aventus-for-her-75-ml-kadin-parfum-p-2"), null);
  assert.equal(of(11, "https://www.trendyol.com/azzaro/the-most-wanted-intense-edp-100-ml-erkek-parfum-p-839594949"), null);
});
test("kategori ve arama sayfası, taklit, dekant ve vücut spreyi sayılmaz", () => {
  for (const u of ["https://www.trendyol.com/creed-aventus-parfum-y-s92584", "https://www.trendyol.com/creed-parfum-x-b1-c86", "https://www.n11.com/arama?q=creed+aventus", "https://www.beymen.com/creed-aventus-p-1", "https://trendyol.com.sahte.net/creed/aventus-p-1"]) assert.equal(of(3, u), null, u);
  assert.equal(of(3, "https://www.n11.com/urun/blackwood-creed-aventus-muadilidir-erkek-parfum-163278263"), null);
  assert.equal(of(3, "https://www.trendyol.com/creed/aventus-dekant-5-ml-p-3"), null);
  assert.equal(of(3, "https://www.trendyol.com/creed/aventus-deodorant-75-ml-p-3"), null);
});
test("denemede görülen yanlışlar", () => {
  assert.equal(of(13, "https://www.trendyol.com/rasasi/hawas-ice-100-ml-p-1", "Rasasi Hawas Ice"), null);
  assert.equal(of(14, "https://www.trendyol.com/rasasi/hawas-ice-100-ml-p-1", "Rasasi Hawas Ice"), "trendyol");
  assert.equal(of(15, "https://www.amazon.com.tr/Dior-Sauvage-Eau-Parfum-100/dp/B0GYSJRYRM", "Dior Sauvage Eau de Parfum 100 ml"), null);
  assert.equal(of(5, "https://www.trendyol.com/dior/eau-sauvage-edt-100-ml-p-9"), null, "Eau Sauvage, Sauvage değildir");
  assert.equal(of(20, "https://www.trendyol.com/dior/eau-sauvage-edt-100-ml-p-9"), "trendyol");
  assert.equal(of(16, "https://www.trendyol.com/chanel/no-5-women-eau-de-parfum-100-ml-p-701515"), null);
  assert.equal(of(17, "https://www.trendyol.com/chanel/no-5-women-eau-de-parfum-100-ml-p-701515"), "trendyol");
  assert.equal(of(18, "https://www.amazon.com.tr/Michael-Kors-Amber-Kad%C4%B1n-Parf%C3%BCm/dp/B00H0MEH6Y", "Michael Kors Sexy Amber"), null);
  assert.equal(of(12, "https://www.trendyol.com/paco-rabanne/1-million-edt-100-ml-p-3"), null, "Parfum sürümü ayrıdır");
  assert.equal(of(12, "https://www.trendyol.com/paco-rabanne/1-million-parfum-100-ml-p-3"), "trendyol");
  assert.equal(of(19, "https://www.trendyol.com/en/dior/louis-vuitton-symphony-unisex-perfume-p-962412317"), null, "başka markanın sayfası");
  assert.equal(of(21, "https://www.amazon.com.tr/Giorgio-Armani-Acqua-Parfum-Parf%C3%BCm%C3%BC/dp/B0C5DMW8X4", "Giorgio Armani Acqua di Gio Parfum"), null);
  assert.equal(of(22, "https://www.trendyol.com/afnan/9-pm-edp-100-ml-p-5"), "trendyol");
  assert.equal(of(3, "https://www.n11.com/urun/darkblue-creed-aventus-erkek-parfum-edp-100-ml-126281416", "Darkblue Creed Aventus Erkek Parfüm"), null);
});
test("bir sonuç, aranmayan parfüme de kanıt olur", () => {
  assert.deepEqual(marketHits(index, { url: "https://www.trendyol.com/lattafa/khamrah-qahwa-edp-100-ml-p-1044783328", title: "" }), [{ id: 2, source: "trendyol" }]);
});
test("tek aramada dört site", () => assert.equal(marketQuery("Creed Aventus"), "Creed Aventus parfüm (site:trendyol.com OR site:hepsiburada.com OR site:amazon.com.tr OR site:n11.com)"));

test("sıra: önce bakılmamış ve öncelikli olanlar, sonra süresi dolanlar", () => {
  const now = 1e12, day = 864e5;
  const list = [{ id: 1, priority: 0, score: 5 }, { id: 2, priority: 1, score: 9 }, { id: 3, priority: 0, score: 7 }, { id: 4, priority: 0, score: 1 }, { id: 5, priority: 0, score: 99 }];
  const state = { 4: { at: now - 200 * day, s: "t" }, 5: { at: now - 3 * day, s: "" } };
  assert.deepEqual(pickNext(list, state, 9, now).map((p) => p.id), [3, 1, 2, 4]);
});
test("gösterilecek satırlar: bulunan mağazalar; bakılmamışta yalnızca Türkiye'de görülenlere tahmini Trendyol", () => {
  const stores = { trendyol: 1, hepsiburada: 2, amazon: 3, n11: 40 };
  const list = [{ id: 1, guess: true }, { id: 2, guess: true }, { id: 3, guess: false }];
  const rows = desiredRows(list, { 1: { at: 5, s: "hn" } }, stores);
  assert.deepEqual([...rows.keys()].sort(), ["1:2", "1:40", "2:1"]);
  assert.equal(rows.get("2:1").sure, false);
  assert.deepEqual([...desiredRows([{ id: 3, guess: false }], { 3: { at: 0, s: "a" } }, stores).keys()], ["3:3"], "başka aramada görülen de sayılır");
});
