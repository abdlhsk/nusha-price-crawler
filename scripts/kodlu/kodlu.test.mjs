import assert from "node:assert/strict";
import { test } from "node:test";
import { STORES, codeOf, parseFredericPatric, parseLoris, readStore, toRows } from "./kodlu.mjs";

const L = STORES.loris, F = STORES["frederic-patric"];
let id = 0;
const product = (title, handle, price, available = true, compare = null) => ({ id: ++id, title, handle, variants: [{ id: ++id, title: "Default Title", price, compare_at_price: compare, available }] });
const perfume = (id, code) => ({ id, name: code, code });
// 30.12.2026'da lorisparfum.com'da görülen gerçek ürün adları ve fiyatları.
const loris = [
  product("E-13 Frequence Erkek Parfüm EDP 50 ML", "e-13-frequence-perfumes-50-ml", "599.90"), product("E-13 Frequence 10 ML Erkek Parfüm EDP", "e-13-frequence-10-ml-erkek-parfum-edp", "150.00", true, "0.00"),
  product("K-9 Frequence Kadın Parfüm EDP 50 ML", "k-9-secili-frequence-perfumes-50-ml", "350.00", true, "599.90"), product("U-014 Frequence Unisex Parfüm EDP 50 ML", "loris-u-014-frequence-unisex-edp-parfum-50ml", "599.90"),
  product("K-201 Frequence Kadın Parfüm 50 ML x 2 Adet", "x2", "1199.80"), product("2 Adet K-201 Frequence Kadın Parfüm 50 ML", "2x", "1199.80"), product("K-201 Frequence Kadın Parfüm 50 ML & K-201 Deodorant Set 150 ML", "deo", "794.90"),
  product("Vanilya Rüyası 13 | K-272 ve K-201 Kadın Parfüm Seti", "seti", "1199.80"), product("K-450 Sweet Marshmallow Frequence El Kremi 30 ML", "krem", "99.00", false), product("K-448 Amber Intense Hair & Body Mist 95 ML", "mist", "249.00"),
  product("Wild Horse Parfüm 50 ML", "wild-horse-parfum-50-ml", "890.00", false), product("Niche Vespara Parfüm 70 ML", "loris-niche-vespera-70-ml-parfum", "2250.00"), product("İstanbul Night Parfüm EDP 100 ML", "i̇stanbul-night-parfum-edp-100-ml", "1249.00"),
  product("Loris Leather Parfüm 100 ML", "loris-leather-parfum-100-ml", "1249.00", true, "1500.00"), product("Dmar Leather Parfüm EDP 50 ML", "dmar-leather-unisex-parfum-50-ml", "690.00"), product("Niche Special Edition Noctura Parfüm 70 ML", "noctura", "3250.00"),
  product("Sevgilinize Özel 5’li Kadın Parfüm Seti – Kırmızı Koleksiyon", "5li", "749.00"), product("Royal Parfüm EDP 80 ML", "royal-parfum-80-ml", "1450.00"),
];
const ours = ["E-13", "K-9", "U-14", "K-201", "WILD HORSE", "NICHE VESPARA", "ISTANBUL NIGHT", "LORIS LEATHER", "E-1", "NEXUS", "K-450"].map((c, i) => perfume(i + 1, c));

test("Loris: tek şişeler kodla ya da adla bağlanır; set, ikili paket, krem ve 10 ml deneme boyu alınmaz", () => {
  const { rows, ids } = parseLoris(JSON.stringify({ products: loris }), L.origin);
  assert.equal(ids.length, loris.length);
  assert.deepEqual(toRows(rows, ours, L.keyOf).map((r) => [r.perfume_id, r.size_ml, r.price, r.in_stock]), [[1, 50, 599.9, true], [2, 50, 350, true], [3, 50, 599.9, true], [5, 50, 890, false], [6, 70, 2250, true], [7, 100, 1249, true], [8, 100, 1249, true]]);
});
test("kod yazımları", () => {
  assert.deepEqual(["U-014 Frequence", "E-010", "K 9", "E-1", "E-13 X", "Earth Parfüm", "K-12a"].map(codeOf), ["U-14", "E-10", "K-9", "E-1", "E-13", null, null]);
});
test("aynı kod bizde iki parfümdeyse bağlanmaz", () => assert.deepEqual(toRows([{ key: "E-1", price: 1 }], [perfume(1, "E-1"), perfume(2, "E-01")], L.keyOf), []));

const card = (slug, name, price, old, soldOut) => `<div class="item">${soldOut ? `<a href="/${slug}"><span>Tükendi</span></a>` : ""}<a href="/${slug}" title="${name}"><img alt="${name}"></a><a href="/${slug}">${name}</a><span>&#8378;${price}</span>${old ? `<span>₺${old}</span>` : ""}<div>2. Ürüne %40, 3. Ürüne %60 İndirim</div></div>`;
const fpPage = (total, ...cards) => `<html><script>var x="Tükendi ₺1,00"</script><ul><li>${total} Ürün</li></ul>${cards.join("")}<footer>₺650 üzeri</footer></html>`;
const fp = fpPage(7,
  card("frederic-patric-a-5-50-ml-erkek-parfumu-431", "Frederic Patric A-5 50 ML Erkek Parfümü", "599,90", "899,90"), card("frederic-patric-a-5-50-ml-kadin-parfumu-628", "Frederic Patric A-5 50 ML Kadın Parfümü", "349,50", "599,90"),
  card("frederic-patric-a-6-50-ml-kadin-parfumu-656", "Frederic Patric A-6 50 ML Kadın Parfümü", "599,90", "899,90", true), card("frederic-patric-a-6-100-ml-kadin-parfumu-655", "Frederic Patric A-6 100 ML Kadın Parfümü", "899,90", "1.149,90"),
  card("frederic-patric-l-1-50-ml-erkek-parfumu-491", "Frederic Patric L-1 50 ML Erkek Parfümü", "599,90", "899,90"), card("frederic-patric-t-3-50-ml-erkek-parfumu-459", "Frederic Patric T-3 50 ML Erkek Parfümü", "599,90"),
  card("frederic-patric-s1-f1-50-ml-2li-kadin-parfumu", "Frederic Patric S1-F1 50 ML 2Li Kadın Parfümü", "1.199,90", "1.599,90"));

test("Frederic Patric: kadın ve erkek aynı koddaysa cinsiyeti tutan ürün bağlanır, ikili paket alınmaz", () => {
  const { rows, ids } = parseFredericPatric(fp, F.origin);
  assert.equal(ids.length, 7);
  const p = ["A-5", "A-6", "L-1", "T-3", "S-1"].map((c, i) => perfume(i + 1, c));
  assert.deepEqual(toRows(rows, p, F.keyOf).map((r) => [r.perfume_id, r.size_ml, r.price, r.in_stock]), [[1, 50, 599.9, true], [2, 50, 599.9, false], [2, 100, 899.9, true], [4, 50, 599.9, true]]);
});

const robots = "User-agent: *\nDisallow: /cart\nDisallow: *?filtre=";
test("sayfalar sonuna kadar okunur; robots kapalıysa, yapı bozuksa ya da çoğu tükenmiş görünüyorsa durur", async () => {
  const urls = [];
  const ok = await readStore(L, async (u) => { urls.push(u); return u.endsWith("robots.txt") ? robots : JSON.stringify({ products: u.includes("frequence") && u.endsWith("page=1") ? [...Array(250)].map((_, i) => ({ ...loris[0], id: 1000 + i })) : loris.slice(0, 4) }); });
  assert.equal(ok.complete, false); assert.equal(ok.items.length, 253); // 300'den az ürün: tam tur sayılmaz assert.equal(urls.length, 5);
  // Sepetteki "0 Ürün" yazısı okumayı ilk sayfada bitirmez; sayfa boyundan az ürün gelince biter.
  const fpUrls = [], letters = "abcdefghijklmnop";
  const fpRead = await readStore(F, async (u) => {
    fpUrls.push(u); if (u.endsWith("robots.txt")) return robots;
    const n = Number(u.match(/sayfa=(\d+)/)[1]);
    return fpPage(0, ...[...Array(n < 16 ? 24 : 5)].map((_, i) => card(`frederic-patric-${letters[n - 1]}-${i + 1}-50-ml-kadin-parfumu-${n * 100 + i}`, "x", "599,90", "899,90")));
  });
  assert.deepEqual([fpRead.items.length, fpRead.complete, fpUrls.length], [365, true, 17]);
  await assert.rejects(readStore(F, async (u) => (u.endsWith("robots.txt") ? "User-agent: *\nDisallow: /parfum" : fp)), /izin vermiyor/);
  await assert.rejects(readStore(F, async (u) => (u.endsWith("robots.txt") ? robots : "<html></html>")), /yapısı/);
  await assert.rejects(readStore(F, async (u) => (u.endsWith("robots.txt") ? robots : fp.replace(/<div class="item">/g, "$&").replaceAll("&#8378;", "Tükendi &#8378;"))), /şüpheli/);
});
