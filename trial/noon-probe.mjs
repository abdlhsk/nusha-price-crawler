// Deneme 2: aynı ad, aynı istek; cevap gecikmesi geçici mi? Tek istek robots.txt'e, bir istek de robots.txt'teki site haritası adresine.
import { UA } from "../scripts/prices/lib.mjs";
const go = async (u) => { const t = Date.now(); try { const r = await fetch(u, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(50_000) }); const b = await r.text(); console.log(u, "HTTP", r.status, b.length, Date.now() - t, "ms", b.slice(0, 200).replace(/\s+/g, " ")); } catch (e) { console.log(u, "CEVAP YOK", e.name, e.cause?.code ?? "", Date.now() - t, "ms"); } };
await Promise.all([go("https://www.noon.com/robots.txt"), go("https://noon-sitemap.storage.googleapis.com/sitemap-index.xml")]);
