// Shared browser helpers for every IQ Pro Digital page.
window.BD = (() => {
  const C = window.BD_CONFIG || {};
  const ready = !!(C.supabaseUrl && C.supabaseAnonKey && window.supabase);
  // ---- Log keluar automatik selepas 1 jam tiada aktiviti ----
  // Dibuat SEBELUM client Supabase dicipta supaya sesi lama tidak sempat digunakan oleh halaman.
  const IDLE_KEY = "iq_last_active", IDLE_MS = 60 * 60 * 1000;
  try {
    const last = +localStorage.getItem(IDLE_KEY) || 0;
    if (last && Date.now() - last > IDLE_MS) {
      const keys = Object.keys(localStorage).filter(k => /^sb-.*-auth-token/.test(k) || k === "mocksess");
      if (keys.length) { keys.forEach(k => localStorage.removeItem(k)); sessionStorage.setItem("iq_idle_out", "1"); }
    }
    localStorage.setItem(IDLE_KEY, String(Date.now()));
  } catch {}
  // Panel admin guna sesi berasingan bagi setiap tab (sessionStorage): tab admin tidak berkongsi log masuk
  // dengan tab kedai / affiliate / seller, dan tab admin baharu sentiasa bermula dengan log masuk semula.
  // Pautan "lupa kata laluan" dari e-mel: jika Supabase membawa pelanggan ke halaman lain (contohnya
  // halaman utama), hantar terus ke akaun.html supaya borang kata laluan baharu dipaparkan.
  const authHash = location.hash || "";
  window.__iqRecovery = /(^|[#&])type=recovery(&|$)/.test(authHash);
  window.__iqAuthError = /(^|[#&])error_code=/.test(authHash) ? new URLSearchParams(authHash.slice(1)) : null;
  if ((window.__iqRecovery || window.__iqAuthError) && !/\/akaun(\.html)?$/.test(location.pathname)) {
    location.replace("akaun.html" + location.search + authHash); return;
  }
  const isAdminPage = /\/admin(\.html)?$/.test(location.pathname);
  const sbOpts = isAdminPage ? { auth: { storage: window.sessionStorage, storageKey: "iq-admin-auth", persistSession: true } } : undefined;
  const sb = ready ? window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, sbOpts) : null;

  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const rm = sen => "RM" + ((sen || 0) / 100).toFixed(2);
  const $ = (s, el = document) => el.querySelector(s);

  async function session() {
    if (!sb) return null;
    const { data } = await sb.auth.getSession();
    return data.session;
  }

  // ---- Fail produk dalam Cloudflare R2 (melalui Worker) ----
  async function worker(name, body) {
    if (!C.workerUrl) throw new Error("Storan fail belum disambungkan.");
    const s = await session();
    if (!s) throw new Error("Sila log masuk dahulu.");
    let res;
    try {
      res = await fetch(C.workerUrl.replace(/\/+$/, "") + "/api/" + name, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer " + s.access_token },
        body: JSON.stringify(body || {}),
      });
    } catch { throw new Error("Ralat rangkaian. Sila cuba lagi."); }
    let data = {};
    try { data = await res.json(); } catch {}
    if (!res.ok) throw new Error(data.error || "Ralat rangkaian. Sila cuba lagi.");
    return data;
  }
  // Upload fail terus ke R2. path = laluan penuh (cth "sellers/<id>/<masa>-nama.pdf")
  async function r2Upload(path, file, onProgress) {
    const { uploadUrl } = await worker("upload-url", { path, size: file.size });
    await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", uploadUrl);
      if (file.type) xhr.setRequestHeader("content-type", file.type);
      xhr.upload.onprogress = e => { if (onProgress && e.lengthComputable) onProgress(Math.round(e.loaded / e.total * 100)); };
      xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error("Upload gagal (" + xhr.status + ")")));
      xhr.onerror = () => reject(new Error("Sambungan terputus semasa upload."));
      xhr.send(file);
    });
    return path;
  }

  async function api(name, body, method = "POST") {
    const s = await session();
    const q = method === "GET" && body ? "?" + new URLSearchParams(body) : "";
    const res = await fetch("/.netlify/functions/" + name + q, {
      method,
      headers: { "content-type": "application/json", ...(s ? { authorization: "Bearer " + s.access_token } : {}) },
      body: method === "GET" ? undefined : JSON.stringify(body || {}),
    });
    let data = {};
    try { data = await res.json(); } catch {}
    if (!res.ok) throw new Error(data.error || "Ralat rangkaian. Sila cuba lagi.");
    return data;
  }

  const imageUrl = path => !path ? "" : (window.__demoImageUrl && window.__demoImageUrl(path)) ||
    (C.supabaseUrl && !/demo\.supabase\.co/.test(C.supabaseUrl) ? C.supabaseUrl + "/storage/v1/object/public/product-images/" + path.split("/").map(encodeURIComponent).join("/") : "");

  // Gambar produk: penuh tanpa terpotong (contain) atas latar kabur gambar yang sama — cantik untuk semua saiz (potret, lebar, persegi)
  const photoHtml = (url, alt) => url
    ? '<span class="photo-bg" style="background-image:url(&quot;' + esc(url) + '&quot;)" aria-hidden="true"></span><img class="photo-fit" src="' + esc(url) + '" alt="' + esc(alt || "") + '" loading="lazy" decoding="async" onerror="this.parentNode.classList.add(\'photo-broken\')">'
    : "";

  // Borang produk (admin & seller): isi pilihan tahap & subjek, baca nilai
  function fillLevelPickers(form, p) {
    const box = form.querySelector("[data-lvl-pick]"), sel = form.querySelector("[data-subject-pick]"); if (!box) return;
    const on = new Set(levelsOf(p || {}));
    box.innerHTML = LEVELS.map(x => '<label class="check"><input type="checkbox" name="levels" value="' + x.k + '"' + (on.has(x.k) ? " checked" : "") + "> " + esc(x.l) + "</label>").join("");
    sel.innerHTML = '<option value="">— Tiada / tidak berkaitan —</option>' + SUBJECTS.map(s => "<option" + (p && p.subject === s ? " selected" : "") + ">" + esc(s) + "</option>").join("") +
      (p && p.subject && !SUBJECTS.includes(p.subject) ? "<option selected>" + esc(p.subject) + "</option>" : "");
  }
  const readLevels = form => [...form.querySelectorAll("[name=levels]:checked")].map(i => i.value);

  // ---- price helpers (display only; server recalculates at checkout) ----
  const onSale = p => p.sale_price_sen != null && p.sale_price_sen < p.price_sen && (!p.sale_ends_at || new Date(p.sale_ends_at) > new Date());
  const priceOf = p => (onSale(p) ? p.sale_price_sen : p.price_sen);

  // ---- cart (localStorage, digital = 1 unit per product) ----
  const CART_KEY = "bd_cart_v1";
  const cart = {
    get() { try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; } catch { return []; } },
    set(items) { try { localStorage.setItem(CART_KEY, JSON.stringify(items)); } catch {} syncCartBadge(); },
    clear() { this.set([]); },
  };

  // ---- ikon troli: bulatan bilangan item (semua halaman) ----
  function syncCartBadge() {
    const n = cart.get().length;
    document.querySelectorAll("[data-cart-count]").forEach(b => { b.textContent = n; b.hidden = !n; });
    document.querySelectorAll(".cart-ic").forEach(b => b.setAttribute("aria-label", n ? "Troli (" + n + " item)" : "Troli kosong"));
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", syncCartBadge); else setTimeout(syncCartBadge);
  window.addEventListener("storage", e => { if (e.key === CART_KEY) syncCartBadge(); });

  // ---- butang Kembali: balik ke halaman sebelum (dalam website), jika tiada → pautan asal ----
  document.addEventListener("click", e => {
    const a = e.target.closest("[data-goback]"); if (!a || a.hasAttribute("data-admin-back") && a.dataset.handled) return;
    if (e.defaultPrevented) return;
    try {
      const ref = document.referrer ? new URL(document.referrer) : null;
      if (ref && ref.origin === location.origin && ref.pathname !== location.pathname && history.length > 1) { e.preventDefault(); history.back(); }
    } catch {}
  });

  // ---- toast ----
  function toast(msg, type = "info") {
    let box = $("#toasts");
    if (!box) { box = document.createElement("div"); box.id = "toasts"; box.setAttribute("role", "status"); document.body.appendChild(box); }
    const t = document.createElement("div");
    t.className = "toast " + type;
    t.textContent = msg;
    box.appendChild(t);
    setTimeout(() => t.classList.add("out"), 3600);
    setTimeout(() => t.remove(), 4100);
  }

  // ---- header account link ----
  async function syncAccountLink() {
    const a = $("#accountLink");
    if (!a) return;
    const s = await session();
    a.textContent = s ? "Akaun saya" : "Log masuk";
  }
  if (sb) sb.auth.onAuthStateChange(() => syncAccountLink());

  // ---- product icons (animated SVG) ----
  const ICONS = {
    worksheet: '<rect x="9" y="6" width="24" height="33" rx="3.5"/><path d="M15 14h5M17.5 11.5v5M24 14h4M15 22h5M24 21h4M24 23.5h4"/><path class="ia ia-write" d="M15 31h11"/><path class="ia ia-pencil" d="M31 36l9-9 3.2 3.2-9 9-4.4 1.2z"/>',
    gamepad: '<path d="M14 17h20a8 8 0 0 1 8 8v3a6 6 0 0 1-10.7 3.7L29 29H19l-2.3 2.7A6 6 0 0 1 6 28v-3a8 8 0 0 1 8-8z"/><path d="M14 21v7M10.5 24.5h7"/><circle class="ia ia-blink" cx="31.5" cy="22.5" r="1.8" fill="currentColor"/><circle class="ia ia-blink ia-b2" cx="36" cy="27" r="1.8" fill="currentColor"/><path class="ia ia-spark" d="M24 5v5M17 7.5l2.2 3.2M31 7.5l-2.2 3.2"/>',
    calendar: '<rect x="6" y="10" width="36" height="31" rx="4.5"/><path d="M6 18h36M15 6v8M33 6v8"/><g fill="currentColor" stroke="none"><circle cx="14" cy="25" r="1.6"/><circle cx="21" cy="25" r="1.6"/><circle cx="28" cy="25" r="1.6"/><circle cx="35" cy="25" r="1.6"/><circle cx="14" cy="33" r="1.6"/><circle cx="21" cy="33" r="1.6"/></g><rect class="ia ia-pulse" x="25" y="29.5" width="12" height="7.5" rx="2.5" fill="currentColor" fill-opacity=".35"/>',
    book: '<path d="M24 16c-4.5-3-10.5-4-17-3v26c6.5-1 12.5 0 17 3 4.5-3 10.5-4 17-3V13c-6.5-1-12.5 0-17 3z"/><path d="M24 16v26M11 20c3-.4 6 0 8.5 1.3M11 26c3-.4 6 0 8.5 1.3M29 21.3c2.5-1.3 5.5-1.7 8.5-1.3"/><path class="ia ia-twinkle" d="M33 3.5l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6z" fill="currentColor" fill-opacity=".45"/>',
    cards: '<rect class="ia ia-back" x="15" y="6" width="23" height="30" rx="3.5" opacity=".45"/><g class="ia ia-flip"><rect x="9" y="12" width="23" height="30" rx="3.5"/><path d="M17.5 22l3-2.5V35M17 35h7"/></g>',
    phone: '<rect x="12" y="5" width="21" height="38" rx="4.5"/><path d="M19.5 9h6"/><rect x="16" y="14" width="13" height="13" rx="2.5"/><path d="M16 24l4-4 3.2 3.2 2-2L29 25"/><path d="M16 32h13M16 36.5h8"/><path class="ia ia-heart" d="M40.5 16.5c-1.3-2-4.6-1.3-4.2 1.4.3 2.1 4.2 4.3 4.2 4.3s3.9-2.2 4.2-4.3c.4-2.7-2.9-3.4-4.2-1.4z" fill="currentColor"/>',
    rocket: '<g class="ia ia-rocket"><path d="M24 4c6.5 4.5 9.5 12 8.5 21L28 29.5h-8L15.5 25C14.5 16 17.5 8.5 24 4z"/><circle cx="24" cy="16.5" r="3.2"/><path d="M15.8 23.5L10.5 28l1.2 6.5 6.3-4.3M32.2 23.5l5.3 4.5-1.2 6.5-6.3-4.3"/><path class="ia ia-flame" d="M20.5 32.5c0 4.5 3.5 9.5 3.5 9.5s3.5-5 3.5-9.5z" fill="currentColor" fill-opacity=".55"/></g>',
    checklist: '<rect x="7" y="9" width="25" height="32" rx="3.5"/><path d="M14.5 5.5h10v6h-10z"/><path class="ia ia-draw" d="M12.5 21l2.8 2.8 4.7-5"/><path d="M23 21h5"/><path class="ia ia-draw ia-d2" d="M12.5 30.5l2.8 2.8 4.7-5"/><path d="M23 30.5h5"/><circle cx="37.5" cy="35.5" r="7.5" fill="#0d0a2a"/><circle cx="37.5" cy="35.5" r="4"/><circle class="ia ia-pulse" cx="37.5" cy="35.5" r="1.6" fill="currentColor"/>',
    bundle: '<path d="M6 19h36v8H6z"/><path d="M9 27h30v15H9zM24 19v23"/><g class="ia ia-lid"><path d="M24 19c-3-6-11-9-11-3 0 3 5 3 11 3zM24 19c3-6 11-9 11-3 0 3-5 3-11 3z"/></g><path class="ia ia-spark" d="M10 9l2 3M38 9l-2 3M24 4v4"/>',
    story: '<path d="M10 7h22a4 4 0 0 1 4 4v30H14a4 4 0 0 1-4-4z"/><path d="M14 37a4 4 0 0 1 4-4h18"/><path class="ia ia-twinkle" d="M22 13l1.4 3.4 3.4 1.4-3.4 1.4L22 22.6l-1.4-3.4-3.4-1.4 3.4-1.4z" fill="currentColor" fill-opacity=".5"/><path d="M40 12v22" opacity=".5"/>',
  };
  const ICON_NAMES = { worksheet: "Lembaran kerja", gamepad: "Game", calendar: "Planner", book: "E-book", cards: "Kad imbas", phone: "Media sosial", rocket: "Misi / kuiz", checklist: "Checklist", bundle: "Pakej bundle", story: "Buku cerita" };
  const iconSvg = name => '<svg viewBox="0 0 48 48" aria-hidden="true">' + (ICONS[name] || ICONS.worksheet) + "</svg>";

  const KIND_TAG = { download: "FAIL DIGITAL", license: "APP + LICENSE", bundle: "PAKEJ BUNDLE" };
  // Kategori koleksi (satu senarai untuk kedai, seller & admin)
  const CATEGORIES = ["Game", "Pendidikan", "E-book", "Template", "Pakej Bundle"];
  // Tahap pendidikan (boleh lebih daripada satu) & subjek (ikut istilah buku teks KSSR/KSSM)
  const LEVELS = [
    { k: "prasekolah", l: "Prasekolah / Tadika", s: "Prasekolah" },
    { k: "rendah", l: "Sekolah Rendah", s: "Tahun 1–6" },
    { k: "menengah", l: "Sekolah Menengah", s: "Tingkatan 1–5" },
    { k: "prau", l: "Pra-U / Universiti", s: "Pra-U & IPT" },
    { k: "dewasa", l: "Dewasa / Umum", s: "Dewasa" },
  ];
  const SUBJECTS = ["Bahasa Melayu", "Bahasa Inggeris", "Matematik", "Sains", "Sejarah", "Geografi", "Pendidikan Islam", "Pendidikan Moral",
    "Bahasa Arab", "Bahasa Cina", "Bahasa Tamil", "Reka Bentuk dan Teknologi", "Teknologi Maklumat dan Komunikasi", "Asas Sains Komputer",
    "Pendidikan Jasmani dan Kesihatan", "Pendidikan Seni Visual", "Pendidikan Muzik", "Matematik Tambahan", "Fizik", "Kimia", "Biologi",
    "Prinsip Perakaunan", "Ekonomi", "Perniagaan", "Kemahiran Hidup", "Pelbagai subjek"];
  const levelsOf = p => (Array.isArray(p.levels) ? p.levels : []).filter(k => LEVELS.some(x => x.k === k));
  const levelTags = p => levelsOf(p).map(k => LEVELS.find(x => x.k === k).s);
  const catOf = p => p.kind === "bundle" ? "Pakej Bundle" : (CATEGORIES.includes(p.category) ? p.category : "Pendidikan");

  // ---- salin teks: Clipboard API, dengan sandaran untuk iOS lama / http ----
  async function copyText(text) {
    try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; } } catch {}
    try {
      const t = document.createElement("textarea");
      t.value = text; t.setAttribute("readonly", ""); t.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
      document.body.appendChild(t); t.select(); t.setSelectionRange(0, text.length);
      const ok = document.execCommand("copy"); t.remove(); return ok;
    } catch { return false; }
  }

  // ---- <dialog> sandaran untuk Safari < 15.4 / browser lama ----
  if (typeof HTMLDialogElement === "undefined" || !HTMLDialogElement.prototype.showModal) {
    document.documentElement.classList.add("no-dialog");
    document.addEventListener("DOMContentLoaded", () => document.querySelectorAll("dialog").forEach(d => {
      d.showModal = () => { d.setAttribute("open", ""); document.body.style.overflow = "hidden"; };
      d.close = () => { d.removeAttribute("open"); document.body.style.overflow = ""; };
    }));
  }

  // ---- referral (?ref=KOD) — disimpan 30 hari. Kod yang dimasukkan semasa checkout menentukan pemilik jualan. ----
  const REF_KEY = "bd_ref_v1";
  const cleanCode = c => String(c || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
  const ref = {
    read() { try { const r = JSON.parse(localStorage.getItem(REF_KEY)); if (r && r.code && Date.now() - r.at < 30 * 864e5) return r; } catch {} return null; },
    get() { const r = ref.read(); return r ? r.code : ""; },
    // src: "link" = pautan affiliate/kod yang dimasukkan sendiri (diutamakan); "store" = diisi automatik oleh halaman kedai seller
    source() { const r = ref.read(); return r ? (r.src || "link") : ""; },
    set(code, src) { try { localStorage.setItem(REF_KEY, JSON.stringify({ code: cleanCode(code), at: Date.now(), src: src === "store" ? "store" : "link" })); } catch {} },
  };
  (() => {
    const code = cleanCode(new URLSearchParams(location.search).get("ref"));
    if (!code) return;
    ref.set(code);
    let seen = null; try { seen = sessionStorage.getItem("bd_click_" + code); } catch {}
    if (!seen && sb) { sb.rpc("track_click", { p_code: code }); try { sessionStorage.setItem("bd_click_" + code, "1"); } catch {} }
  })();

  // ---- pecahan komisen affiliate setiap item (produk kedai vs produk seller) ----
  function comBreakdown(c) {
    if (!c || !Array.isArray(c.items) || !c.items.length || c.amount_sen < 0) return "";
    return '<div class="com-items">' + c.items.map(i => '<div class="ci' + (i.closed ? " off" : "") + '"><span>' + esc(i.title) +
      '<small>' + (i.seller_name ? "Seller: " + esc(i.seller_name) : "Produk IQ Pro Digital") + (i.closed ? " · tidak dibuka kepada affiliate" : "") + "</small></span><span class=\"ci-calc\">" +
      (i.closed ? rm(i.net_sen) + " × 0%" : rm(i.net_sen) + " × " + i.rate_pct + "%") + "</span><b>" + rm(i.amount_sen) + "</b></div>").join("") + "</div>";
  }

  return { comBreakdown, C, ready, sb, esc, rm, $, session, api, worker, r2Upload, imageUrl, photoHtml, onSale, priceOf, cart, toast, syncAccountLink, ICONS, ICON_NAMES, iconSvg, KIND_TAG, CATEGORIES, catOf, LEVELS, SUBJECTS, levelsOf, levelTags, fillLevelPickers, readLevels, ref, cleanCode, copyText };
})();

// ---- Animated brand logo: wrap header/footer/admin logos with shine + pixel sparks ----
document.querySelectorAll(".brand-logo > img, .logo-big > img").forEach(img => {
  if (img.parentElement.classList.contains("logo-anim")) return;
  const w = document.createElement("span"); w.className = "logo-anim";
  w.style.setProperty("--logo-src", 'url("' + img.getAttribute("src") + '")');
  img.replaceWith(w); w.appendChild(img);
  w.insertAdjacentHTML("beforeend", '<span class="logo-shine" aria-hidden="true"></span><span class="logo-px p1"></span><span class="logo-px p2"></span><span class="logo-px p3"></span>');
});

// ---- Splash intro (index only): once per browser session, click to skip ----
(() => {
  const sp = document.getElementById("splash"); if (!sp) return;
  let seen = false; try { seen = sessionStorage.getItem("iq_splash") === "1" && !/[?&]intro/.test(location.search); sessionStorage.setItem("iq_splash", "1"); } catch {}
  if (seen || matchMedia("(prefers-reduced-motion: reduce)").matches) { sp.remove(); return; }
  document.documentElement.classList.add("splash-on");
  const done = () => { sp.classList.add("out"); document.documentElement.classList.remove("splash-on"); setTimeout(() => sp.remove(), 700); };
  sp.addEventListener("click", done);
  setTimeout(done, 2600);
})();

// ---- Tanda * merah pada semua ruangan wajib (required) — automatik, termasuk borang yang dijana JavaScript ----
(() => {
  const SEL = "input[required]:not([type=hidden]),select[required],textarea[required]";
  const holder = el => {
    const lab = el.closest("label.check-line, label.check, label.doc-up, .field");
    if (!lab || lab.querySelector(".req-dot")) return null;
    if (lab.matches(".check-line, .check")) return lab.querySelector(":scope > span") || lab;
    return lab.querySelector(":scope > span, :scope > b");
  };
  function mark() {
    document.querySelectorAll(".req-star:not(.manual)").forEach(s => {
      if (s.closest(".req-legend")) return;
      const lab = s.closest("label.check-line, label.check, label.doc-up, .field");
      if (!lab || !lab.querySelector(SEL)) s.remove();
    });
    document.querySelectorAll(SEL).forEach(el => {
      if (el.type === "radio" || el.closest("[data-noreq]")) return;
      const h = holder(el); if (!h || h.querySelector(".req-star")) return;
      const st = document.createElement("b"); st.className = "req-star"; st.textContent = "*"; st.title = "Wajib diisi"; st.setAttribute("aria-hidden", "true");
      const hint = h.querySelector(":scope > .hint");
      if (hint) h.insertBefore(st, hint); else if (h.matches("label")) h.appendChild(st); else h.appendChild(st);
    });
    document.querySelectorAll("form").forEach(f => {
      if (f.querySelector(".req-legend") || f.querySelectorAll(SEL).length < 3 || f.closest("[data-noreq]")) return;
      const p = document.createElement("p"); p.className = "req-legend"; p.innerHTML = '<b class="req-star">*</b> Wajib diisi';
      const host = f.querySelector(".sheet-body") || f; host.insertBefore(p, host.firstChild);
    });
  }
  let q = 0; const run = () => { if (q) return; q = requestAnimationFrame(() => { q = 0; mark(); }); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run); else run();
  new MutationObserver(muts => { if (muts.some(m => !(m.target.classList && m.target.classList.contains("req-star")))) run(); })
    .observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["required"] });
})();

// ---- Kotak pengesahan (ganti confirm() pelayar) → Promise<boolean> ----
BD.confirmBox = (title, html, okLabel = "Ya", danger = true) => new Promise(res => {
  const d = document.createElement("dialog"); d.className = "sheet confirm-box"; d.style.width = "min(460px,calc(100% - 24px))";
  d.innerHTML = '<div class="sheet-head"><h2></h2><button type="button" data-x aria-label="Tutup">✕</button></div><div class="sheet-body"></div>' +
    '<div class="sheet-foot"><button class="btn-sm" type="button" data-x>Batal</button><button class="button ' + (danger ? "danger-solid" : "primary") + '" type="button" data-ok></button></div>';
  d.querySelector("h2").textContent = title; d.querySelector(".sheet-body").innerHTML = html; d.querySelector("[data-ok]").textContent = okLabel;
  let v = false;
  d.addEventListener("click", e => { if (e.target.closest("[data-ok]")) { v = true; d.close(); } else if (e.target.closest("[data-x]")) d.close(); });
  d.addEventListener("close", () => { d.remove(); res(v); });
  document.body.appendChild(d); d.showModal();
});

// ---- E-mel belum disahkan: amaran sebelum isi borang pendaftaran seller / affiliate ----
BD.checkEmailConfirmed = async form => {
  if (!form || form.dataset.emailChecked) return true;
  if (!(await BD.session())) return true;   // pelawat (daftar sekali jalan) — e-mel disahkan selepas mendaftar
  const { data, error } = await BD.sb.rpc("my_email_confirmed");
  if (error || data !== false) return true;
  form.dataset.emailChecked = "1";
  const w = document.createElement("div"); w.className = "warn-box"; w.style.marginBottom = "14px";
  w.innerHTML = "<b>E-mel anda belum disahkan.</b> Klik pautan pengesahan yang dihantar ke e-mel anda semasa mendaftar akaun, kemudian muat semula halaman ini. Pendaftaran tidak boleh dihantar sebelum e-mel disahkan.";
  form.prepend(w); form.querySelectorAll("[type=submit]").forEach(b => (b.disabled = true));
  return false;
};

// ---- Papar e-mel akaun (log masuk) dalam borang permohonan seller / affiliate ----
BD.fillAcctEmail = async () => {
  const s = await BD.session(); const em = s?.user?.email || "";
  document.querySelectorAll("[data-acct-email] input").forEach(i => (i.value = em));
};

// ---- Aktiviti pengguna (untuk log keluar automatik 1 jam) + "Log masuk sebagai …" ----
(() => {
  const KEY = "iq_last_active", LIMIT = 60 * 60 * 1000;
  let lastWrite = 0;
  const touch = () => { const n = Date.now(); if (n - lastWrite < 30000) return; lastWrite = n; try { localStorage.setItem(KEY, String(n)); } catch {} };
  ["click", "keydown", "scroll", "touchstart", "mousemove"].forEach(ev => addEventListener(ev, touch, { passive: true }));
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState !== "visible") return;
    let last = 0; try { last = +localStorage.getItem(KEY) || 0; } catch {}
    if (last && Date.now() - last > LIMIT && (await BD.session())) return idleOut();
    touch();
  });
  setInterval(async () => {
    let last = 0; try { last = +localStorage.getItem(KEY) || 0; } catch {}
    if (last && Date.now() - last > LIMIT && (await BD.session())) idleOut();
  }, 60000);
  async function idleOut() {
    try { await BD.sb.auth.signOut(); } catch {}
    try { localStorage.removeItem("mocksess"); sessionStorage.setItem("iq_idle_out", "1"); } catch {}
    location.reload();
  }
  const notice = () => { try { if (sessionStorage.getItem("iq_idle_out")) { sessionStorage.removeItem("iq_idle_out"); BD.toast("Anda telah dilog keluar secara automatik kerana tiada aktiviti selama 1 jam. Sila log masuk semula.", "bad"); } } catch {} };

  // Bar kecil "Log masuk sebagai …" supaya pengguna tahu akaun mana yang sedang digunakan pada peranti ini
  async function whoBar() {
    const boxes = document.querySelectorAll("[data-whobar]"); if (!boxes.length) return;
    const s = await BD.session();
    boxes.forEach(b => {
      if (!s) { b.hidden = true; return; }
      b.hidden = false;
      b.innerHTML = '<span>👤 Log masuk sebagai <b data-noi18n>' + BD.esc(s.user.email) + '</b></span><span class="wb-note">Bukan anda?</span><button class="btn-sm" type="button" data-wb-out>Log keluar</button>';
    });
  }
  document.addEventListener("click", async e => {
    if (!e.target.closest("[data-wb-out]")) return;
    try { await BD.sb.auth.signOut(); } catch {}
    try { localStorage.removeItem("mocksess"); } catch {}
    location.reload();
  });
  // E-mel "Pendaftaran berjaya" — dihantar sekali sahaja oleh server selepas e-mel pengguna disahkan
  async function welcomeOnce() {
    try {
      if (/\/admin(\.html)?$/.test(location.pathname)) return;
      const s = await BD.session(); if (!s || !s.user) return;
      const u = s.user, key = "iq_welcome_" + u.id;
      if (!(u.email_confirmed_at || u.confirmed_at) || localStorage.getItem(key)) return;
      const r = await BD.api("welcome-email", { kind: "customer" });
      if (r && (r.sent || r.already || r.reason === "old_account")) localStorage.setItem(key, "1");
    } catch {}
  }
  const init = () => { notice(); whoBar(); setTimeout(welcomeOnce, 1500); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
