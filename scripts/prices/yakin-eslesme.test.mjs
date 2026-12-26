import assert from "node:assert/strict";
import test from "node:test";
import { buildSlugIndex, matchSlug, resolveExtraits } from "./lib.mjs";

const P = [
  [1, "sospiro perfumes vibrato", "Sospiro Perfumes", "Unisex"], [2, "sospiro perfumes erba pura", "Sospiro Perfumes", "Unisex"],
  [3, "maison martin margiela jazz club", "Maison Martin Margiela", "Erkek"], [4, "bvlgari tygar", "Bvlgari", "Erkek"], [5, "bvlgari le gemme empyr", "Bvlgari", "Unisex"],
  [6, "by kilian vodka on the rocks", "By Kilian", "Unisex"], [7, "prada luna rossa carbon eau de toilette", "Prada", "Erkek"], [8, "hermes terre d hermes", "Hermes", "Erkek"],
  [9, "dolce gabbana light blue pour homme", "Dolce&Gabbana", "Erkek"], [10, "boadicea the victorious blue sapphire", "Boadicea the Victorious", "Unisex"],
  [11, "nishane tuberoza", "Nishane", "Unisex"], [12, "marc antoine barrois b683", "Marc Antoine Barrois", "Erkek"], [13, "mancera jardin exclusif", "Mancera", "Unisex"],
  [14, "armaf club de nuit intense man", "Armaf", "Erkek"], [15, "azzaro twin for men", "Azzaro", "Erkek"], [16, "kayali fragrances vanilla candy rock sugar 42", "Kayali Fragrances", "Kadın"],
  [17, "maison francis kurkdjian baccarat rouge 540", "Maison Francis Kurkdjian", "Unisex"], [18, "marc jacobs daisy wild", "Marc Jacobs", "Kadın"], [19, "lancome la vie est belle", "Lancome", "Kadın"],
].map(([id, search_text, name, gender]) => ({ id, search_text, gender, brands: { name } }));
const index = buildSlugIndex(P);
const cases = {
  // aynı parfüm, farklı yazım
  "sospiro-vibrato-edp-100-ml": 1, "sospiro-vibrato-2-ml-sample": 1, "xerjoff-sospiro-vibrato": 1, "maison-margiela-replica-jazz-club-edt": 3, "bvlgari-le-gemme-tygar-edp-1-5-ml-sample": 4, "bvlgari-le-gemme-men-tygar-10-ml-1": 4,
  "bvlgari-le-gemme-empyr-edp": 5, "kilian-votka-on-the-rocks": 6, "prada-luna-rossa-carbon-edp": 7, "hermes-terre-dhermes-edt": 8, "d-g-light-blue-edt-for-men": 9, "mancera-jardin-exclusive": 13,
  "kayali-vanilla-candy-rock-sugar-42-10-ml-1": 16, "maison-francis-kurkdjian-baccarat-rouge-edp": 17, "marc-jacibs-daisy-wild": 18,
  // adı benzeyen ama başka parfüm
  "sospiro-erba-pura-magica-2-ml-sample": null, "sospiro-erba-oud": null, "boadicea-the-victorious-fire-sapphire-edp": null, "armaf-club-de-nuit-intense-woman": null, "azzaro-twin-women-edt": null,
  "dolce-gabbana-light-blue-edt": null, "prada-luna-rossa-carbon-parfum": null, "lancome-la-vie-est-belle-iris-absolu": null, "lancome-la-vie-est-belle-rose": null,
};
for (const [slug, id] of Object.entries(cases)) test(`yakın: ${slug}`, () => assert.equal(matchSlug(index, slug).perfume_id, id));

test("extrait: mağaza yalnızca onu satıyorsa aynı parfüm, öbürünü de satıyorsa ayrı ürün", () => {
  const ids = (...slugs) => resolveExtraits(slugs.map((s) => matchSlug(index, s))).map((m) => m.perfume_id);
  assert.deepEqual(ids("nishane-tuberoza-extrait-de-parfum"), [11]);
  assert.deepEqual(ids("marc-antoine-barrois-b683-edp", "marc-antoine-barrois-b683-extrait"), [12, null]);
});
