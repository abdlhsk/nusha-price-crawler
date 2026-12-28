// Geçici deneme: mağazaların robots.txt dosyası bizim kimliğimizle açılıyor mu, ne diyor? Veritabanı yok.
import { Fetcher, UA } from "../prices/lib.mjs";
const hosts = ["www.douglas.de", "www.douglas.it", "www.douglas.es", "www.douglas.pt", "www.flaconi.de", "www.notino.de", "www.notino.it", "www.sephora.it", "www.primor.eu", "www.druni.es", "www.perfumesecompanhia.pt", "www.elcorteingles.es", "www.elcorteingles.pt"];
console.log(UA);
const f = new Fetcher();
for (const h of hosts) {
  const r = await f.get(`https://${h}/robots.txt`, 3000);
  console.log(`\n##### ${h} HTTP ${r.status} ${r.text.length} bayt\n${r.text.slice(0, 7000)}`);
}
