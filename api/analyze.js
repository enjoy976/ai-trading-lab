// Vercel serverless function: /api/analyze
// Environment variables (Vercel -> Settings -> Environment Variables):
//   GEMINI_API_KEY, SUPABASE_URL, SUPABASE_ANON_KEY, VIP_EMAILS (таслалаар: a@x.com,b@y.com)

export const config = { api: { bodyParser: { sizeLimit: "4mb" } } };

const ASSETS = ["XAUUSD", "BTCUSDT", "EURUSD"];
const TFS = ["M5", "M15", "H1", "H4"];
const SESSIONS = ["asian", "london", "ny"];

const SYSTEM = `You are a strict SMC (Smart Money Concepts) chart analyst.
Rules:
- Read price levels ONLY from the chart's price axis in the image. Never invent levels.
- If the image is not a readable price chart, or no clear setup exists, return {"valid":false,"reason":"<short Mongolian reason>"}.
- direction must be BUY, SELL or NO_TRADE. Use NO_TRADE when structure is unclear.
- For BUY: sl < entry < tp1 < tp2. For SELL: tp2 < tp1 < entry < sl.
- confidence is an integer 0-100 reflecting how clean the setup is (be conservative).
- tags: 2-4 short labels (e.g. "Bullish BOS", "Sell-Side Sweep", "Demand OB").
- check1/check2: Mongolian explanation of liquidity sweep and OB/FVG actually visible on THIS chart.
Return ONLY JSON, no markdown:
{"valid":true,"direction":"BUY|SELL|NO_TRADE","confidence":0,"entry":0,"sl":0,"tp1":0,"tp2":0,"tags":[],"check1_title":"","check1_desc":"","check2_title":"","check2_desc":""}`;

function envCheck() {
  const miss = ["GEMINI_API_KEY", "SUPABASE_URL", "SUPABASE_ANON_KEY", "VIP_EMAILS"].filter(k => !process.env[k]);
  if (miss.length) return "Vercel дээр дутуу env: " + miss.join(", ");
  if (!/^https?:\/\//.test(process.env.SUPABASE_URL)) return "SUPABASE_URL нь https:// -ээр эхлэх ёстой";
  return "";
}

async function verifyVip(req) {
  const token = (req.headers.authorization || "").replace("Bearer ", "").trim();
  if (!token) return "Нэвтрэлтийн token олдсонгүй. Сайтаас гараад дахин нэвтэрнэ үү";
  const r = await fetch(new URL(process.env.SUPABASE_URL.trim()).origin + "/auth/v1/user", {
    headers: { Authorization: "Bearer " + token, apikey: process.env.SUPABASE_ANON_KEY },
  });
  if (!r.ok) return "Token хүчингүй (Supabase " + r.status + "). Дахин нэвтэрнэ үү";
  const u = await r.json();
  const email = String(u.email || "").toLowerCase().trim();
  const vip = (process.env.VIP_EMAILS || "").toLowerCase().split(",").map(s => s.trim()).filter(Boolean);
  if (!email) return "Token-д и-мэйл алга";
  if (!vip.includes(email)) return "Таны и-мэйл (" + email + ") VIP_EMAILS жагсаалтад алга";
  return "";
}

async function logAnalysis(req, asset) {
  // Амжилттай шинжилгээг хэрэглэгчийн өөрийн token-оор (RLS) бүртгэнэ. Алдаа гарвал шинжилгээний үр дүнд нөлөөлөхгүй.
  // Үр дүнг { logged, logError } хэлбэрээр буцаана (оношилгоонд).
  try {
    const token = (req.headers.authorization || "").replace("Bearer ", "").trim();
    const r = await fetch(new URL(process.env.SUPABASE_URL.trim()).origin + "/rest/v1/analysis_log", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: process.env.SUPABASE_ANON_KEY,
        Authorization: "Bearer " + token,
        Prefer: "return=minimal",
      },
      body: JSON.stringify({ asset }),
      signal: AbortSignal.timeout(4000),
    });
    if (r.ok) return { logged: true };
    let body = "";
    try { body = (await r.text()).slice(0, 200); } catch (e) {}
    return { logged: false, logError: "analysis_log " + r.status + " " + body };
  } catch (e) {
    return { logged: false, logError: "analysis_log fetch: " + String(e && e.message || e) };
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });

  try {
    const envErr = envCheck();
    if (envErr) return res.status(500).json({ error: envErr });
    const vipErr = await verifyVip(req);
    if (vipErr) return res.status(403).json({ error: vipErr });

    const { imageBase64, mediaType, timeframe, session, asset, livePrice } = req.body || {};
    if (!imageBase64 || !["image/png", "image/jpeg", "image/webp"].includes(mediaType))
      return res.status(400).json({ error: "Зураг буруу" });
    if (!ASSETS.includes(asset) || !TFS.includes(timeframe) || !SESSIONS.includes(session))
      return res.status(400).json({ error: "Параметр буруу" });

    const models = process.env.GEMINI_MODEL
      ? [process.env.GEMINI_MODEL]
      : ["gemini-3.5-flash-lite", "gemini-3.8-flash"];
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{
        role: "user",
        parts: [
          { inlineData: { mimeType: mediaType, data: imageBase64 } },
          { text: `Asset: ${asset}. Timeframe: ${timeframe}. Session: ${session}. Reference live price: ${livePrice} (use only to sanity-check the chart's axis).` },
        ],
      }],
      generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
    });

    let api, lastMsg = "";
    for (const MODEL of models) {
      try {
        api = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
          { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY }, body, signal: AbortSignal.timeout(28000) }
        );
      } catch (e) { lastMsg = "timeout " + MODEL; api = { status: 404, ok: false, json: async () => ({}) }; continue; }
      if (api.status !== 404) break;
      try { lastMsg = (await api.json()).error?.message || ""; } catch {}
    }

    if (api.status === 404 && /timeout/.test(lastMsg)) return res.status(504).json({ error: "AI хэт удаан хариуллаа, дахин оролдоно уу" });
    if (api.status === 429) return res.status(429).json({ error: "Үнэгүй лимит дууссан, 1 минутын дараа дахин оролдоно уу" });
    if (!api.ok) {
      let m = lastMsg;
      try { m = (await api.json()).error?.message || m; } catch {}
      return res.status(502).json({ error: "AI алдаа " + api.status + ": " + String(m).slice(0, 200) });
    }
    const data = await api.json();
    const text = ((data.candidates || [])[0]?.content?.parts || []).map(p => p.text || "").join("");
    let r;
    try { r = JSON.parse(text.replace(/```json|```/g, "").trim()); }
    catch { return res.status(502).json({ error: "AI хариу уншигдсангүй" }); }

    if (!r.valid) return res.status(200).json({ ok: false, reason: r.reason || "Тодорхой setup олдсонгүй" });

    // Серверийн талын баталгаажуулалт
    const n = k => Number(r[k]);
    const dir = String(r.direction).toUpperCase();
    if (dir === "NO_TRADE") { const lg = await logAnalysis(req, asset); return res.status(200).json({ ok: true, ...lg, result: { direction: "NO_TRADE", confidence: Math.round(n("confidence")) || 0, tags: r.tags || [], check1_title: r.check1_title, check1_desc: r.check1_desc, check2_title: r.check2_title, check2_desc: r.check2_desc } }); }

    const [entry, sl, tp1, tp2] = ["entry", "sl", "tp1", "tp2"].map(n);
    if ([entry, sl, tp1, tp2].some(v => !isFinite(v) || v <= 0))
      return res.status(200).json({ ok: false, reason: "Түвшин уншигдсангүй" });
    const okBuy = dir === "BUY" && sl < entry && entry < tp1 && tp1 < tp2;
    const okSell = dir === "SELL" && tp2 < tp1 && tp1 < entry && entry < sl;
    if (!okBuy && !okSell) return res.status(200).json({ ok: false, reason: "AI-ийн түвшин логикгүй байна, дахин оролдоно уу" });

    const rr = (Math.abs(tp1 - entry) / Math.abs(entry - sl)).toFixed(2);
    const lg = await logAnalysis(req, asset);
    return res.status(200).json({
      ok: true,
      ...lg,
      result: {
        direction: dir,
        confidence: Math.max(0, Math.min(100, Math.round(n("confidence")))),
        entry, sl, tp1, tp2,
        rr: "1 : " + rr,
        tags: (r.tags || []).slice(0, 4),
        check1_title: r.check1_title, check1_desc: r.check1_desc,
        check2_title: r.check2_title, check2_desc: r.check2_desc,
      },
    });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: "Серверийн алдаа: " + (e && e.message ? e.message : e) });
  }
}
