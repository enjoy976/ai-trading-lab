// Vercel function: /api/price — XAUUSD ханш
// 1) TradingView scanner-ээс OANDA:XAUUSD (хэд хэдэн зах зээлээр оролдоно)
// 2) Амжилтгүй бол gold-api.com (spot). "source" талбар аль нь байгааг хэлнэ.
// Оношилгоо: /api/price?debug=1

async function tvQuote(market, debug) {
  try {
    const r = await fetch("https://scanner.tradingview.com/" + market + "/scan", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
        Origin: "https://www.tradingview.com",
        Referer: "https://www.tradingview.com/",
        Accept: "application/json",
      },
      body: JSON.stringify({ symbols: { tickers: ["OANDA:XAUUSD"], query: { types: [] } }, columns: ["close", "name"] }),
      signal: AbortSignal.timeout(5000),
    });
    const text = await r.text();
    if (debug) debug.push({ market, status: r.status, body: text.slice(0, 300) });
    if (!r.ok) return null;
    const j = JSON.parse(text);
    const v = Number(j && j.data && j.data[0] && j.data[0].d && j.data[0].d[0]);
    return v > 0 ? v : null;
  } catch (e) {
    if (debug) debug.push({ market, error: String(e && e.message || e) });
    return null;
  }
}

export default async function handler(req, res) {
  const debug = req.query && req.query.debug ? [] : null;
  let price = null, source = "";

  for (const market of ["cfd", "forex", "global"]) {
    const v = await tvQuote(market, debug);
    if (v) { price = v; source = "OANDA"; break; }
  }

  if (!price) {
    try {
      const r = await fetch("https://api.gold-api.com/price/XAU", { signal: AbortSignal.timeout(5000) });
      const j = await r.json();
      if (Number(j.price) > 0) { price = Number(j.price); source = "gold-api"; }
    } catch (e) {}
  }

  if (!price) return res.status(502).json({ error: "price unavailable", debug });
  res.setHeader("Cache-Control", debug ? "no-store" : "s-maxage=2, stale-while-revalidate=5");
  return res.status(200).json({ price, source, ts: Date.now(), ...(debug ? { debug } : {}) });
}
