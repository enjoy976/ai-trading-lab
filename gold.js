let lastXau = 0;

async function loadGoldPrice() {
  const priceEl = document.getElementById("gold-price");
  const statusEl = document.getElementById("gold-status");
  let closed = false;
  try {
    closed = typeof window.stryxIsWeekend === "function" ? window.stryxIsWeekend() : false;

    // 1) Өөрийн /api/price (OANDA), 2) унавал gold-api.com
    let data = null;
    try {
      const r = await fetch("/api/price");
      if (r.ok) data = await r.json();
    } catch (e) {}
    if (!data || !Number(data.price)) {
      const r = await fetch("https://api.gold-api.com/price/XAU");
      const j = await r.json();
      data = { price: Number(j.price), source: "gold-api" };
    }

    const price = Number(data.price);
    if (!price || isNaN(price)) return;
    const src = data.source === "OANDA" ? "OANDA" : "SPOT";

    let color = "#FFFFFF";
    let statusTxt = "🟢 " + src + " • LIVE";

    if (closed) {
      statusTxt = "🔒 ЗАХ ЗЭЭЛ ХААЛТТАЙ • сүүлийн ханш (" + src + ")";
    } else if (lastXau > 0 && price > lastXau) {
      color = "#22C55E";
      statusTxt = "🟢 ▲ +$" + (price - lastXau).toFixed(2) + " • " + src;
    } else if (lastXau > 0 && price < lastXau) {
      color = "#EF4444";
      statusTxt = "🔴 ▼ -$" + (lastXau - price).toFixed(2) + " • " + src;
    }

    lastXau = price;

    if (priceEl) {
      priceEl.style.color = color;
      priceEl.style.transition = "color 0.3s";
      priceEl.textContent = "$" + price.toFixed(2);
    }
    if (statusEl) {
      statusEl.style.color = closed ? "#FBBF24" : (color === "#EF4444" ? "#EF4444" : "#22C55E");
      statusEl.textContent = statusTxt;
    }
  } catch (error) {
    console.log(error);
    if (statusEl) statusEl.textContent = "🔴 DATA ERROR";
  }
  // Амралтын өдөр хааяа л шалгана
  setTimeout(loadGoldPrice, closed ? 30000 : 4000);
}

loadGoldPrice();
