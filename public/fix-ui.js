// IQ Pro Digital — pembetulan UI (seller & admin)
// 1) Notifikasi / toast sentiasa di DEPAN dialog (borang Produk baharu, dll.)
// 2) Bila borang tak lengkap, beritahu medan mana yang belum diisi (tak lagi "senyap")
// 3) Menu tab dashboard muat dalam skrin — tak terkeluar, termasuk di handphone
(() => {
  // ---------- 3. CSS menu tab ----------
  const css = `
  #tabs, .dash-tabs, .seller-tabs, .admin-tabs {
    display: flex !important; flex-wrap: wrap !important; gap: 6px !important;
    max-width: 100% !important; box-sizing: border-box !important;
    overflow: visible !important; height: auto !important;
  }
  #tabs > *, .dash-tabs > *, .seller-tabs > *, .admin-tabs > * {
    flex: 1 1 auto !important; justify-content: center !important;
    white-space: nowrap !important; padding: 9px 12px !important;
    font-size: 14px !important; min-width: 0 !important;
  }
  @media (max-width: 760px) {
    #tabs, .dash-tabs, .seller-tabs, .admin-tabs {
      display: grid !important; grid-template-columns: repeat(4, 1fr) !important; gap: 4px !important; padding: 6px !important;
    }
    #tabs > *, .dash-tabs > *, .seller-tabs > *, .admin-tabs > * {
      display: flex !important; flex-direction: column !important; align-items: center !important;
      gap: 2px !important; white-space: normal !important; text-align: center !important;
      font-size: 11px !important; line-height: 1.15 !important; padding: 8px 2px !important;
      border-radius: 12px !important; word-break: break-word !important;
    }
  }
  @media (max-width: 360px) {
    #tabs, .dash-tabs, .seller-tabs, .admin-tabs { grid-template-columns: repeat(3, 1fr) !important; }
  }
  .iq-formmsg {
    position: fixed; left: 50%; top: 18px; transform: translateX(-50%);
    z-index: 2147483647; max-width: min(92vw, 460px);
    background: #fff1f3; color: #9f1239; border: 1px solid #fecdd3;
    border-radius: 14px; padding: 12px 16px; font: 600 14px/1.4 inherit;
    box-shadow: 0 12px 30px rgba(27, 22, 64, .18);
  }
  .iq-badfield { outline: 2px solid #e11d48 !important; outline-offset: 2px; }`;
  const st = document.createElement("style");
  st.textContent = css;
  document.head.appendChild(st);

  // ---------- 1. Toast di depan dialog ----------
  // showModal() letak dialog dalam "top layer" — z-index apa pun tak boleh atasi.
  // Jadi bila dialog terbuka, toast dipindah MASUK ke dalam dialog itu.
  const openDialog = () => [...document.querySelectorAll("dialog[open]")].filter(d => d.matches(":modal")).pop();
  const SKIP = el => el.tagName === "DIALOG" || el.tagName === "SCRIPT" || el.tagName === "STYLE" ||
    el.classList.contains("progress") || el.classList.contains("fly-orb") || el.classList.contains("ripple");
  const isFloating = el => { const p = getComputedStyle(el).position; return p === "fixed" || p === "sticky"; };
  const moved = new Set();

  const TOASTY = /toast|notif|snack|alert|flash|popup/i;
  const NOT_TOAST = "header, nav, .site-header, #cartDrawer, #backdrop, .cart-drawer";
  const tagOf = el => (el.id || "") + " " + (typeof el.className === "string" ? el.className : "");

  function lift(node, fromAttr) {
    const dlg = openDialog();
    if (!dlg || !node) return;
    if (node.nodeType !== 1) node = node.parentElement; // teks toast ditukar
    if (!(node instanceof HTMLElement)) return;
    // cari elemen paling atas (anak terus <body>) yang membawa toast
    let top = node;
    while (top.parentElement && top.parentElement !== document.body) top = top.parentElement;
    if (top.parentElement !== document.body || SKIP(top) || top.matches(NOT_TOAST) || !isFloating(top)) return;
    // perubahan class/teks pada elemen sedia ada: hanya jika ia memang toast/notifikasi
    if (fromAttr && !TOASTY.test(tagOf(top) + " " + tagOf(node))) return;
    dlg.appendChild(top);
    moved.add(top);
  }
  new MutationObserver(list => list.forEach(m => {
    if (m.type === "attributes") return lift(m.target, true);
    m.addedNodes.forEach(n => lift(n, m.target !== document.body));
  })).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden", "style"] });

  // Bila dialog ditutup, pulangkan toast ke <body> supaya masih nampak
  document.addEventListener("close", e => {
    if (e.target.tagName !== "DIALOG") return;
    moved.forEach(el => { if (e.target.contains(el)) { document.body.appendChild(el); moved.delete(el); } });
  }, true);

  // ---------- 2. Borang tak lengkap: tunjuk medan yang belum diisi ----------
  let shown = false;
  function msg(text, field) {
    document.querySelectorAll(".iq-formmsg").forEach(x => x.remove());
    const box = document.createElement("div");
    box.className = "iq-formmsg";
    box.setAttribute("role", "alert");
    box.textContent = "⚠️ " + text;
    (openDialog() || document.body).appendChild(box);
    setTimeout(() => box.remove(), 5000);
    if (field) {
      const vis = field.offsetParent ? field : field.closest("label, .field, fieldset, details") || field.parentElement;
      vis.closest("details")?.setAttribute("open", "");
      vis.scrollIntoView({ behavior: "smooth", block: "center" });
      vis.classList.add("iq-badfield");
      setTimeout(() => vis.classList.remove("iq-badfield"), 3000);
      try { field.focus({ preventScroll: true }); } catch {}
    }
  }
  function labelOf(el) {
    const wrap = el.closest("label, .field");
    let t = wrap ? (wrap.querySelector("span, b, legend")?.textContent || wrap.textContent) : "";
    if (!t && el.id) t = document.querySelector('label[for="' + el.id + '"]')?.textContent || "";
    t = (t || el.getAttribute("aria-label") || el.placeholder || el.name || "Satu medan").replace(/\*/g, "").replace(/\s+/g, " ").trim();
    return t.split(" ").slice(0, 6).join(" ");
  }
  document.addEventListener("invalid", e => {
    e.preventDefault(); // gelembung asal browser kadang tak muncul dalam dialog / input tersembunyi
    if (shown) return;
    shown = true; setTimeout(() => (shown = false), 400);
    const el = e.target, name = labelOf(el);
    let why = "belum diisi";
    if (el.type === "file") why = "— sila pilih fail / gambar";
    else if (el.validity.patternMismatch) why = "— format salah" + (el.name === "slug" ? " (guna huruf kecil, nombor & sengkang sahaja, cth: buku-cerita-anak)" : "");
    else if (el.validity.rangeUnderflow) why = "— nilai terlalu rendah (minimum " + el.min + ")";
    else if (el.validity.rangeOverflow) why = "— nilai terlalu tinggi (maksimum " + el.max + ")";
    else if (el.validity.tooShort) why = "— terlalu pendek (minimum " + el.minLength + " aksara)";
    else if (el.validity.typeMismatch) why = "— format tidak sah";
    else if (el.type === "checkbox") why = "— perlu ditanda";
    msg("Belum boleh simpan: " + name + " " + why + ".", el);
  }, true);

  // Slug: tukar automatik ke huruf kecil & sengkang (borang admin)
  document.addEventListener("input", e => {
    const el = e.target;
    if (el.name === "title" && el.form?.slug && !el.form.slug.dataset.touched) {
      el.form.slug.value = el.value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
    }
    if (el.name === "slug") {
      el.dataset.touched = el.value ? "1" : "";
      const pos = el.selectionStart;
      el.value = el.value.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
      try { el.setSelectionRange(pos, pos); } catch {}
    }
  }, true);
})();
