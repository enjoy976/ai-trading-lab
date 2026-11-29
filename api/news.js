// Vercel function: /api/news — ForexFactory-ийн USD улаан мэдээг серверээс татаж, 15 минут кэшлэнэ
export default async function handler(req, res) {
  try {
    const r = await fetch("https://nfs.faireconomy.media/ff_calendar_thisweek.json", {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return res.status(502).json({ error: "upstream " + r.status });
    const all = await r.json();
    const events = (Array.isArray(all) ? all : [])
      .filter(e => e.country === "USD" && e.impact === "High")
      .map(e => ({ title: e.title, country: e.country, impact: e.impact, date: e.date, forecast: e.forecast, previous: e.previous }));
    res.setHeader("Cache-Control", "s-maxage=900, stale-while-revalidate=3600");
    return res.status(200).json(events);
  } catch (e) {
    return res.status(502).json({ error: "news fetch failed" });
  }
}
