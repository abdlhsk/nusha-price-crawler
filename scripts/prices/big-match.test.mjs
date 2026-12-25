import assert from "node:assert/strict";
import test from "node:test";
import { buildSlugIndex } from "./lib.mjs";
import { matchBigStoreUrl } from "./big-match.mjs";

const P = [[1, "dior sauvage", "Dior"], [2, "dior sauvage eau de parfum", "Dior"], [3, "dior sauvage parfum", "Dior"], [4, "rabanne invictus", "Rabanne"], [5, "rabanne invictus victory elixir", "Rabanne"], [6, "creed aventus", "Creed"], [7, "creed aventus for her", "Creed"]];
const index = buildSlugIndex(P.map(([id, search_text, name]) => ({ id, search_text, brands: { name } })));
const cases = {
  "https://x/erkek-parfum/dior-sauvage-edt-erkek-parfum-100-ml-p-1": 1,
  "https://x/dior-sauvage-edp-erkek-parfum-100-ml-p-1": 2, // "erkek parfum" Parfum sürümü sayılmaz
  "https://x/dior-sauvage-parfum-100-ml-erkek-parfum-p-1": 3,
  "https://x/paco-rabanne-invictus-victory-elixir-erkek-parfum-50-ml-p-1": 5,
  "https://x/paco-rabanne-invictus-edt-erkek-parfum-100-ml-p-1": 4,
  "https://x/tr/p_creed-aventus-edp-100-ml-erkek-parfum_1756827": 6,
  "https://x/tr/p_creed-aventus-for-her-edp-75-ml-kadin-parfum_227099": 7,
  "https://x/dior-sauvage-edt-100-ml-deodorant-seti-p-1": null,
  "https://x/dior-sauvage-deodorant-150-ml-p-1": null,
  "https://x/dior-sauvage-elixir-erkek-parfum-60-ml-p-1": null,
};
for (const [url, id] of Object.entries(cases)) test(url, () => assert.equal(matchBigStoreUrl(index, url).perfume_id, id));
