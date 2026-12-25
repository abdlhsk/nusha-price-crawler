import assert from "node:assert/strict";
import test from "node:test";
import { buildSlugIndex, matchSlug } from "./lib.mjs";

const P = [
  [1, "dior sauvage", "Dior"], [2, "dior sauvage eau de parfum", "Dior"], [3, "dior sauvage parfum", "Dior"], [4, "dior eau sauvage", "Dior"],
  [5, "chanel chance", "Chanel"], [6, "chanel chance eau de parfum", "Chanel"], [7, "chanel chance eau tendre", "Chanel"],
  [8, "prada luna rossa", "Prada"], [9, "prada luna rossa carbon eau de toilette", "Prada"],
  [10, "elie saab le parfum", "Elie Saab"], [11, "versace eros", "Versace"], [12, "bottega veneta bottega veneta", "Bottega Veneta"],
].map(([id, search_text, name]) => ({ id, search_text, brands: { name } }));
const index = buildSlugIndex(P);
const cases = {
  "dior-sauvage-edp-100-ml": 2, "dior-sauvage-eau-de-parfum": 2, "dior-sauvage-edt": 1, "dior-sauvage": 1, "dior-sauvage-parfum": 3, "dior-eau-sauvage-edt": 4,
  "chanel-chance-edp": 6, "chanel-chance-eau-tendre-edp": 7, // adı daha uzun eşleşen, "Chance Eau de Parfum"a yapışmaz
  "prada-luna-rossa-carbon-edt": 9, "prada-luna-rossa-carbon": null, "prada-luna-rossa-carbon-edp": null,
  "elie-saab-le-parfum-edp": 10, "elie-saab-le-parfum-absolu": null, "versace-eros-edp": 11, "bottega-veneta-knot-edp": null,
};
for (const [slug, id] of Object.entries(cases)) test(slug, () => assert.equal(matchSlug(index, slug).perfume_id, id));
