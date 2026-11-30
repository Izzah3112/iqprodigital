// IQ Pro Digital — daftar service worker & butang "Pasang app"
(function () {
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  if ("serviceWorker" in navigator && (location.protocol === "https:" || local)) {
    window.addEventListener("load", () => { navigator.serviceWorker.register("sw.js").catch(() => {}); });
  }
  const KEY = "iq_pwa_dismiss";
  let deferred = null;
  const en = !!(window.i18n && window.i18n.en);
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  const dismissed = () => { try { return Date.now() - Number(localStorage.getItem(KEY) || 0) < 14 * 864e5; } catch { return false; } };
  function chip(html, onGo) {
    if (standalone || dismissed() || document.querySelector(".pwa-chip")) return;
    const el = document.createElement("div");
    el.className = "pwa-chip"; el.setAttribute("data-noi18n", "");
    el.innerHTML = '<img src="img/icons/icon-192.png" alt=""><span>' + html + '</span>' + (onGo ? '<button type="button" class="pwa-go">' + (en ? "Install" : "Pasang") + "</button>" : "") +
      '<button type="button" class="pwa-x" aria-label="' + (en ? "Close" : "Tutup") + '">✕</button>';
    el.addEventListener("click", async e => {
      if (e.target.closest(".pwa-x")) { try { localStorage.setItem(KEY, Date.now()); } catch {} el.remove(); }
      if (e.target.closest(".pwa-go") && onGo) { await onGo(); el.remove(); }
    });
    document.body.appendChild(el);
  }
  // Android / Chrome / Edge: butang pasang
  window.addEventListener("beforeinstallprompt", e => {
    e.preventDefault(); deferred = e;
    setTimeout(() => chip(en ? "<b>Install the IQ Pro app</b> — open the store faster from your home screen." : "<b>Pasang app IQ Pro</b> — buka kedai dengan lebih pantas dari skrin utama.",
      async () => { deferred.prompt(); await deferred.userChoice.catch(() => null); deferred = null; }), 4000);
  });
  // iPhone / iPad (Safari): tiada butang pasang automatik — tunjuk cara
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && /safari/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent);
  if (ios && !standalone) window.addEventListener("load", () => setTimeout(() => chip(en
    ? "<b>Install the IQ Pro app:</b> tap <b>Share</b> ⬆️ then <b>Add to Home Screen</b>."
    : "<b>Pasang app IQ Pro:</b> tekan <b>Kongsi</b> ⬆️ kemudian <b>Add to Home Screen</b>.", null), 6000));
  window.addEventListener("appinstalled", () => { document.querySelector(".pwa-chip")?.remove(); });
})();
