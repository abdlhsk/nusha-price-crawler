#!/usr/bin/env node
// Veritabanındaki teklifleri (store_offers) bugünkü eşleştirme kurallarıyla yeniden parfümlere bağlar. Mağazalara istek atmaz.
// Varsayılan kuru çalıştırma: yalnızca sayıları ve değişecekleri yazar. --apply ile perfume_id / match_method / match_score güncellenir.
// Elle ya da barkodla yapılmış eşleşmelere (manual, gtin) dokunulmaz. Satır silinmez, fiyat değişmez.
import { buildSlugIndex, matchSlug, resolveExtraits, slugOfUrl } from "./lib.mjs";
import { STORES } from "./stores.mjs";

const APPLY = process.argv.includes("--apply");
const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!base || !key) { console.error("NEXT_PUBLIC_SUPABASE_URL ve SUPABASE_SERVICE_ROLE_KEY gerekir."); process.exit(1); }
const h = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };

async function readAll(path) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const res = await fetch(`${base}/rest/v1/${path}`, { headers: { ...h, Range: `${from}-${from + 999}` } });
    if (!res.ok) throw new Error(`${path.split("?")[0]} okunamadı: HTTP ${res.status}`);
    const page = await res.json();
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

const perfumes = await readAll("perfumes?select=id,search_text,gender,brands(name)&order=id");
if (!perfumes.length) throw new Error("Parfüm listesi boş geldi; hiçbir şey değiştirilmedi.");
const index = buildSlugIndex(perfumes);
const nameOf = new Map(perfumes.map((p) => [p.id, p.search_text]));
const dayAgo = Date.now() - 86_400_000;

for (const store of STORES) {
  const rows = await readAll(`store_offers?select=id,perfume_id,product_url,in_stock,last_seen_at,match_method,match_score&store_id=eq.${store.id}&order=id`);
  const live = rows.filter((r) => r.perfume_id && r.in_stock);
  console.log(`${store.name}: ${rows.length} satır, ${live.length} eşleşmiş ve stokta (${new Set(live.map((r) => r.perfume_id)).size} parfüm), son 24 saatte görülen ${rows.filter((r) => Date.parse(r.last_seen_at) > dayAgo).length}`);

  const groups = new Map(); // aynı yeni değere giden satırlar tek istekte
  const examples = new Map();
  let moved = 0, unlinked = 0, linked = 0;
  const results = resolveExtraits(rows.map((r) => matchSlug(index, slugOfUrl(r.product_url))));
  for (const [i, r] of rows.entries()) {
    if (r.match_method === "manual" || r.match_method === "gtin") continue;
    const m = results[i];
    if (m.perfume_id === r.perfume_id) continue;
    if (!m.perfume_id) unlinked++; else if (!r.perfume_id) linked++; else moved++;
    const k = JSON.stringify([m.perfume_id, m.match_method, m.match_score]);
    groups.set(k, [...(groups.get(k) ?? []), r.id]);
    examples.set(slugOfUrl(r.product_url), `${nameOf.get(r.perfume_id) ?? "yok"} → ${nameOf.get(m.perfume_id) ?? `yok (${m.reason})`}`);
  }
  console.log(`  değişecek: ${moved} satır başka parfüme, ${linked} satır yeni bağlanacak, ${unlinked} satır bağsız kalacak`);
  for (const [slug, e] of [...examples].slice(0, 400)) console.log(`    ${slug}: ${e}`);
  if (!APPLY) continue;
  for (const [k, ids] of groups) {
    const [perfume_id, match_method, match_score] = JSON.parse(k);
    for (let i = 0; i < ids.length; i += 100) {
      const res = await fetch(`${base}/rest/v1/store_offers?id=in.(${ids.slice(i, i + 100).join(",")})`, { method: "PATCH", headers: { ...h, Prefer: "return=minimal" }, body: JSON.stringify({ perfume_id, match_method, match_score }) });
      if (!res.ok) throw new Error(`güncelleme başarısız: HTTP ${res.status}`);
    }
  }
  console.log(`  güncellendi: ${moved + linked + unlinked} satır`);
}
if (!APPLY) console.log("Kuru çalıştırma: hiçbir satır değiştirilmedi.");
