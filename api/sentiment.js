// Vercel function: /api/sentiment — Myfxbook Community Outlook (XAUUSD)
// Env: MYFXBOOK_EMAIL, MYFXBOOK_PASSWORD  (Myfxbook-ийн үнэгүй бүртгэл)
// Үнэгүй хязгаар: 24 цагт 100 хүсэлт, 15 минутаас бага давтамжгүй -> 20 минут кэшлэнэ.
// Session нь IP-д холбогддог тул login + outlook + logout-ийг нэг дуудлагад хийнэ.

let cache = { t: 0, data: null };
const TTL = 20 * 60 * 1000;

async function getJson(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { "User-Agent": "Mozilla/5.0" } });
  return r.json();
}

async function fetchOutlook() {
  const email = process.env.MYFXBOOK_EMAIL, password = process.env.MYFXBOOK_PASSWORD;
  if (!email || !password) throw new Error("Vercel дээр MYFXBOOK_EMAIL / MYFXBOOK_PASSWORD дутуу");

  const login = await getJson("https://www.myfxbook.com/api/login.json?email=" + encodeURIComponent(email) + "&password=" + encodeURIComponent(password));
  if (login.error || !login.session) throw new Error("Myfxbook login: " + (login.message || "амжилтгүй"));
  const session = login.session;

  try {
    const o = await getJson("https://www.myfxbook.com/api/get-community-outlook.json?session=" + encodeURIComponent(session));
    if (o.error) throw new Error("Myfxbook outlook: " + (o.message || "алдаа"));
    const s = (o.symbols || []).find(x => String(x.name).toUpperCase() === "XAUUSD");
    if (!s) throw new Error("XAUUSD жагсаалтад олдсонгүй");
    return {
      long: Number(s.longPercentage), short: Number(s.shortPercentage),
      longVolume: Number(s.longVolume), shortVolume: Number(s.shortVolume),
      longPositions: Number(s.longPositions), shortPositions: Number(s.shortPositions),
      source: "Myfxbook", updated: Date.now(),
    };
  } finally {
    try { await getJson("https://www.myfxbook.com/api/logout.json?session=" + encodeURIComponent(session)); } catch (e) {}
  }
}

export default async function handler(req, res) {
  const now = Date.now();
  if (cache.data && now - cache.t < TTL) {
    res.setHeader("Cache-Control", "s-maxage=900, stale-while-revalidate=1800");
    return res.status(200).json(cache.data);
  }
  try {
    const data = await fetchOutlook();
    cache = { t: now, data };
    res.setHeader("Cache-Control", "s-maxage=900, stale-while-revalidate=1800");
    return res.status(200).json(data);
  } catch (e) {
    if (cache.data) return res.status(200).json({ ...cache.data, stale: true }); // унавал сүүлийн мэдэгдэж буй утга
    return res.status(502).json({ error: String(e && e.message || e) });
  }
}
