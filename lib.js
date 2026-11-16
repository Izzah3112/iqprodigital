// Shared browser helpers for every BijakDigital page.
window.BD = (() => {
  const C = window.BD_CONFIG || {};
  const ready = !!(C.supabaseUrl && C.supabaseAnonKey && window.supabase);
  const sb = ready ? window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey) : null;

  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const rm = sen => "RM" + ((sen || 0) / 100).toFixed(2);
  const $ = (s, el = document) => el.querySelector(s);

  async function session() {
    if (!sb) return null;
    const { data } = await sb.auth.getSession();
    return data.session;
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

  const imageUrl = path => path && C.supabaseUrl
    ? C.supabaseUrl + "/storage/v1/object/public/product-images/" + path.split("/").map(encodeURIComponent).join("/")
    : "";

  // ---- price helpers (display only; server recalculates at checkout) ----
  const onSale = p => p.sale_price_sen != null && p.sale_price_sen < p.price_sen && (!p.sale_ends_at || new Date(p.sale_ends_at) > new Date());
  const priceOf = p => (onSale(p) ? p.sale_price_sen : p.price_sen);

  // ---- cart (localStorage, digital = 1 unit per product) ----
  const CART_KEY = "bd_cart_v1";
  const cart = {
    get() { try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; } catch { return []; } },
    set(items) { try { localStorage.setItem(CART_KEY, JSON.stringify(items)); } catch {} },
    clear() { this.set([]); },
  };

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

  return { C, ready, sb, esc, rm, $, session, api, imageUrl, onSale, priceOf, cart, toast, syncAccountLink, ICONS, ICON_NAMES, iconSvg, KIND_TAG };
})();
