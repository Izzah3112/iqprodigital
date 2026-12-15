// IQ Pro Digital — menu dashboard affiliate (tab). Panel disembunyikan dengan kelas "tab-off"
// supaya logik "hidden" sedia ada (cth: amaran bank, kad KPI) tidak terganggu.
(() => {
  const nav = document.getElementById("affTabs"); if (!nav) return;
  const KEY = "iq_aff_tab";
  function show(t, scroll) {
    if (!nav.querySelector(`[data-tab="${t}"]`)) t = "home";
    nav.querySelectorAll("[data-tab]").forEach(b => b.classList.toggle("active", b.dataset.tab === t));
    document.querySelectorAll("#vDash [data-tabp]").forEach(p => p.classList.toggle("tab-off", p.dataset.tabp !== t));
    try { sessionStorage.setItem(KEY, t); } catch {}
    if (scroll) { const y = nav.getBoundingClientRect().top + scrollY - 70; if (scrollY > y) scrollTo({ top: y, behavior: "smooth" }); }
  }
  nav.addEventListener("click", e => { const b = e.target.closest("[data-tab]"); if (b) show(b.dataset.tab, true); });
  // pautan dalam halaman (cth: notifikasi "Kemas kini akaun bank") → buka tab yang betul
  document.addEventListener("click", e => {
    const a = e.target.closest('a[href^="#"]'); if (!a) return;
    const el = document.querySelector(a.getAttribute("href")); const p = el && el.closest("[data-tabp]");
    if (p && p.classList.contains("tab-off")) show(p.dataset.tabp);
  });
  window.showAffTab = show;
  let t = "home"; try { t = sessionStorage.getItem(KEY) || "home"; } catch {}
  show(t);
})();
