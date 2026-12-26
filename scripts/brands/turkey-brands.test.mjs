import assert from "node:assert/strict";
import { test } from "node:test";
import { brandsFromOffers, foundOnSite, pickPairs } from "./turkey-brands.mjs";

test("markalar en son görülme zamanıyla toplanır, kodlular atlanır", () => {
  const row = (slug, last_seen_at, is_coded = false) => ({ last_seen_at, perfumes: { brands: { slug, is_coded } } });
  const m = brandsFromOffers([row("dior", "2026-12-01"), row("dior", "2026-12-20"), row("dior", "2026-12-05"), row("bargello", "2026-12-20", true), { last_seen_at: "2026-12-20", perfumes: null }]);
  assert.deepEqual([...m], [["dior", "2026-12-20"]]);
});

test("arama sonucu yalnızca o mağazanın, markayı anan parfüm sayfasıysa sayılır", () => {
  const hit = (url, title, brand = "Lattafa Perfumes") => foundOnSite([{ url, title }], "trendyol.com", brand);
  assert.equal(hit("https://www.trendyol.com/lattafa-parfum-x-b166675-c86", "Lattafa Parfüm Modelleri"), true);
  assert.equal(hit("https://www.trendyol.com/lattafa-x", "Lattafa Çanta"), false);
  assert.equal(hit("https://www.trendyol.com/x-parfum", "Armaf Parfüm"), false);
  assert.equal(hit("https://sahte-trendyol.com/lattafa-parfum", "Lattafa Parfüm"), false);
});

test("aranacaklar: pazaryerinde teklifsiz, Sephora'da teklifli marka; hiç aranmamış ve çok parfümlü önce", () => {
  const b = (slug, count, is_coded = false) => ({ slug, name: slug, count, is_coded });
  const got = pickPairs([b("dior", 100), b("orientica", 50), b("creed", 90), b("mad", 500, true)], new Map([["dior", "x"]]), new Map([["trendyol:orientica", "2026-12-01"]]), new Set(["creed"]), 10);
  assert.deepEqual(got.map((p) => `${p.source}:${p.slug}`), ["sephora:dior", "hepsiburada:orientica", "amazon:orientica", "trendyol:orientica"]);
});
