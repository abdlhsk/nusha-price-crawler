import assert from "node:assert/strict";
import test from "node:test";
import { buildSlugIndex, matchSlug } from "./lib.mjs";

const P = [
  [1, "dior sauvage", "Dior"], [2, "dior sauvage eau de parfum", "Dior"], [3, "dior sauvage parfum", "Dior"], [4, "dior eau sauvage", "Dior"],
  [5, "chanel chance", "Chanel"], [6, "chanel chance eau de parfum", "Chanel"], [7, "chanel chance eau tendre", "Chanel"],
  [8, "prada luna rossa", "Prada"], [9, "prada luna rossa carbon eau de toilette", "Prada"],
  [10, "elie saab le parfum", "Elie Saab"], [11, "versace eros", "Versace"], [12, "bottega veneta bottega veneta", "Bottega Veneta"],
  [13, "rabanne invictus parfum", "Rabanne"], [14, "rabanne invictus", "Rabanne"], [15, "hermes voyage d hermes", "Hermes"], [16, "hermes voyage d hermes parfum", "Hermes"],
  [17, "jean paul gaultier le male", "Jean Paul Gaultier"], [18, "jean paul gaultier le male le parfum", "Jean Paul Gaultier"],
  [19, "gucci gucci guilty pour homme parfum", "Gucci"], [20, "gucci guilty pour homme", "Gucci"], [21, "guerlain l heure bleue 2026", "Guerlain"], [22, "guerlain l heure bleue eau de parfum", "Guerlain"],
  [23, "giorgio armani acqua di gio profondo", "Giorgio Armani"], [24, "giorgio armani acqua di gio profondo eau de parfum 2024", "Giorgio Armani"],
  [25, "chloe chloe l eau de parfum lumineuse", "Chloe"], [26, "chloe l eau de chloe", "Chloe"], [27, "narciso rodriguez narciso rodriguez for her", "Narciso Rodriguez"],
].map(([id, search_text, name]) => ({ id, search_text, brands: { name } }));
const index = buildSlugIndex(P);
const cases = {
  "dior-sauvage-edp-100-ml": 2, "dior-sauvage-eau-de-parfum": 2, "dior-sauvage-edt": 1, "dior-sauvage": 1, "dior-sauvage-parfum": 3, "dior-eau-sauvage-edt": 4,
  "chanel-chance-edp": 6, "chanel-chance-eau-tendre-edp": 7, // adı daha uzun eşleşen, "Chance Eau de Parfum"a yapışmaz
  "prada-luna-rossa-carbon-edt": 9, "prada-luna-rossa-carbon": 9, "prada-luna-rossa-carbon-edp": 9, // EDP/EDT farkı sayılmaz
  "elie-saab-le-parfum-edp": 10, "elie-saab-le-parfum-absolu": null, "versace-eros-edp": 11, "bottega-veneta-knot-edp": null,
  "paco-rabanne-invictus-parfum": 13, "paco-rabanne-invictus-edt": 14, "hermes-voyage-d-hermes-parfum-edp": 16, "hermes-voyage-d-hermes-edt": 15,
  "jean-paul-gaultier-le-male-parfum": 18, "jean-paul-gaultier-le-male-le-parfum": 18, "jean-paul-gaultier-le-male-edt": 17, "gucci-guilty-pour-homme-parfum-5-ml-deluxe": 19,
  "gucci-guilty-parfum-pour-homme": 19, "elie-saab-le-parfum-edp-10-ml-deluxe": 10,
  "guerlain-l-heure-bleue-edp-2026": 21, "guerlain-l-heure-bleue-edp": 22, "giorgio-armani-acqua-di-gio-profondo-edp-2020": 23, "giorgio-armani-acqua-di-gio-profondo-edp-2024": 24,
  "chloe-l-eau-de-parfum-lumineuse-edp-1-2-ml-sample": 25, "narciso-rodriguez-for-her-forever-edp": null,
};
for (const [slug, id] of Object.entries(cases)) test(slug, () => assert.equal(matchSlug(index, slug).perfume_id, id));
