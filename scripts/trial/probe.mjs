// GEÇİCİ: hangi mağaza tarayıcımıza izin veriyor? Mağaza başına en çok 4 istek: robots.txt, ana sayfa, site haritası, bir alt harita. Veritabanı yok.
import { Fetcher, parseRobots, parseSitemap } from "../prices/lib.mjs";
const S = { DE: ["https://de.primor.eu", "https://www.parfumdreams.de", "https://www.easycosmetic.de", "https://www.parfum-zentrum.de", "https://www.mueller.de", "https://www.parfuemerie-pieper.de", "https://www.beautywelt.de", "https://www.parfimo.de", "https://www.galeria.de", "https://www.rossmann.de", "https://www.dm.de", "https://www.parfumgroup.de"],
  FR: ["https://fr.primor.eu", "https://www.marionnaud.fr", "https://www.my-origines.com", "https://www.parfumdo.com", "https://www.beautysuccess.fr", "https://www.news-parfums.com", "https://www.parfumsmoinscher.com", "https://www.tendance-parfums.com", "https://www.galerieslafayette.com", "https://www.parfimo.fr", "https://www.printemps.com"],
  IT: ["https://it.primor.eu", "https://www.marionnaud.it", "https://www.pinalli.it", "https://www.sabbioni.it", "https://www.profumeriaweb.com", "https://www.ethos.it", "https://www.naima.it", "https://www.rossoprofumi.it", "https://www.parfimo.it", "https://www.rinascente.it", "https://www.coin.it"],
  GB: ["https://uk.primor.eu", "https://www.theperfumeshop.com", "https://www.thefragranceshop.co.uk", "https://www.fragrancedirect.co.uk", "https://www.allbeauty.com", "https://www.perfume-click.co.uk", "https://www.beautybase.com", "https://www.boots.com", "https://www.superdrug.com", "https://www.escentual.com", "https://www.lookfantastic.com"],
  ES: ["https://www.primor.eu"], PT: ["https://pt.primor.eu"] };
await Promise.all(Object.entries(S).flatMap(([c, l]) => l.map(async (o) => {
  const f = new Fetcher({ useCache: false }), get = async (u) => { try { return await f.get(u, 5000); } catch (e) { return { status: `hata ${e.cause?.code ?? e.message}`.slice(0, 60), text: "" }; } };
  const r = await get(`${o}/robots.txt`), out = [`${c} ${o} robots ${r.status}`];
  if (r.status === 200) {
    const rb = parseRobots(r.text), maps = [...r.text.matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1]);
    out.push(`ana sayfa ${rb.allowed(`${o}/`) ? "serbest" : "YASAK"}, bekleme ${rb.crawlDelaySec ?? "-"}`);
    if (rb.allowed(`${o}/`)) { const h = await get(`${o}/`); out.push(`sayfa ${h.status} ${h.text.length}`); 
      if (h.status === 200) { const m = maps[0] ?? `${o}/sitemap.xml`, x = await get(m); let sm = { isIndex: false, locs: [] }; try { sm = parseSitemap(x.text); } catch {} out.push(`harita ${maps.length} adet, ${m} ${x.status} ${sm.isIndex ? "dizin" : "liste"} ${sm.locs.length}: ${sm.locs.slice(0, 6).join(" ")}`); out.push("diğer haritalar " + maps.slice(1, 8).join(" ")); 
        const alt = [...h.text.matchAll(/hreflang="([a-z-]+)"[^>]*href="([^"]+)"|href="([^"]+)"[^>]*hreflang="([a-z-]+)"/gi)].map((a) => a[2] ?? a[3]); if (o.includes("primor")) out.push("ülkeler " + [...new Set(alt)].slice(0, 12).join(" ") + " | " + [...new Set([...h.text.matchAll(/https:\/\/[a-z.]*primor\.eu\/[a-z]{2}_[a-z]{2}/g)].map((a) => a[0]))].join(" ")); } }
    out.push("engelli botlar " + [...r.text.matchAll(/user-agent:\s*(\S+)/gi)].map((a) => a[1]).slice(0, 15).join(","));
  }
  console.log("PROBE " + out.join(" | ").slice(0, 1500));
})));
