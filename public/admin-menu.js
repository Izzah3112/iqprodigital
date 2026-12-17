// IQ Pro Digital — menu admin untuk telefon (≤820px): butang "☰ <bahagian semasa>" di bar atas,
// bila ditekan keluar semua bahagian dalam grid besar (ikon + nama + bilangan tugasan).
(() => {
  const side = document.querySelector(".admin-side"), nav = side && side.querySelector(".admin-nav");
  if (!nav) return;
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "mnav-btn"; btn.setAttribute("aria-expanded", "false"); btn.setAttribute("aria-label", "Buka menu admin");
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg><span class="mnav-label">Menu</span>' +
    '<em class="mnav-badge" hidden></em><svg class="mnav-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
  side.insertBefore(btn, nav);
  const back = document.createElement("div"); back.className = "mnav-back"; document.body.appendChild(back);
  const label = btn.querySelector(".mnav-label"), badge = btn.querySelector(".mnav-badge");

  const sync = () => {
    const a = nav.querySelector("button.active span");
    const t = a ? a.textContent.trim() : "Menu";
    if (label.textContent !== t) label.textContent = t;
    let n = 0; nav.querySelectorAll(".nav-badge").forEach(b => { if (!b.hidden) n += parseInt(b.textContent, 10) || 0; });
    const s = n ? (n > 99 ? "99+" : String(n)) : "";
    if (badge.textContent !== s) badge.textContent = s;
    badge.hidden = !n;
  };
  new MutationObserver(sync).observe(nav, { subtree: true, attributes: true, attributeFilter: ["class", "hidden"], childList: true, characterData: true });
  sync();

  const place = () => { // letak menu betul-betul di bawah bar atas (ambil kira zoom panel)
    const z = parseFloat(getComputedStyle(nav).zoom) || 1;
    nav.style.top = (side.getBoundingClientRect().bottom + 8) / z + "px";
  };
  const set = open => {
    side.classList.toggle("mnav-open", open);
    document.body.classList.toggle("mnav-lock", open);
    btn.setAttribute("aria-expanded", String(open));
    if (open) place(); else nav.style.top = "";
  };
  btn.addEventListener("click", () => set(!side.classList.contains("mnav-open")));
  back.addEventListener("click", () => set(false));
  nav.addEventListener("click", e => { if (e.target.closest("button[data-view]") && side.classList.contains("mnav-open")) { set(false); scrollTo({ top: 0, behavior: "smooth" }); } });
  addEventListener("keydown", e => { if (e.key === "Escape") set(false); });
  addEventListener("resize", () => { if (innerWidth > 820) set(false); else if (side.classList.contains("mnav-open")) place(); });
})();
