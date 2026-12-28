const b = process.env.NEXT_PUBLIC_SUPABASE_URL, k = process.env.SUPABASE_SERVICE_ROLE_KEY;
const r = await fetch(`${b}/rest/v1/brands?select=slug,is_coded,perfumes(count)&order=slug&limit=1000`, { headers: { apikey: k, Authorization: `Bearer ${k}` } });
const x = await r.json(); console.log("BRANDS " + x.filter((y) => !y.is_coded).map((y) => `${y.slug}:${y.perfumes[0].count}`).join(" "));
