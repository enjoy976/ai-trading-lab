// Vercel function: /api/price — XAUUSD ханш
// 1) TradingView scanner-ээс OANDA:XAUUSD (хүн бүрийн хардаг OANDA ханш)
// 2) Амжилтгүй бол gold-api.com (spot) руу шилжинэ. "source" талбар аль нь байгааг хэлнэ.
export default async function handler(req, res) {
  let price = null, source = "";

  try {
    const r = await fetch("https://scanner.tradingview.com/forex/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0" },
      body: JSON.stringify({ symbols: { tickers: ["OANDA:XAUUSD"] }, columns: ["close"] }),
      signal: AbortSignal.timeout(5000),
    });
    if (r.ok) {
      const j = await r.json();
      const v = Number(j && j.data && j.data[0] && j.data[0].d && j.data[0].d[0]);
      if (v > 0) { price = v; source = "OANDA"; }
    }
  } catch (e) {}

  if (!price) {
    try {
      const r = await fetch("https://api.gold-api.com/price/XAU", { signal: AbortSignal.timeout(5000) });
      const j = await r.json();
      if (Number(j.price) > 0) { price = Number(j.price); source = "gold-api"; }
    } catch (e) {}
  }

  if (!price) return res.status(502).json({ error: "price unavailable" });
  res.setHeader("Cache-Control", "s-maxage=2, stale-while-revalidate=5");
  return res.status(200).json({ price, source, ts: Date.now() });
}
