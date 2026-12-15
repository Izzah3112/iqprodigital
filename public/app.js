// IQ Pro Digital — halaman kedai (produk, troli, checkout)
const { sb, ready, esc, rm, $, api, imageUrl, onSale, priceOf, cart, toast, iconSvg, KIND_TAG, CATEGORIES, catOf, ref, cleanCode } = BD;

// Demo products are shown only when Supabase is not configured yet (config.js empty)
const DEMO = [
  ["Matematik Tahun 1 — Lembaran Latihan", "Pendidikan", "Latihan asas nombor dan operasi untuk aktiviti belajar di rumah.", 3000, 2000, "Bahan belajar", "worksheet", "#f3a17d", "download"],
  ["Game Interaktif Matematik", "Game", "Aktiviti kuiz ringkas untuk menjadikan ulang kaji lebih menyeronokkan.", 3000, null, "Interaktif", "gamepad", "#54b995", "license"],
  ["Planner Mingguan Minimal", "Template", "Template perancangan mingguan untuk menyusun tugasan dan rutin.", 3000, null, "Mudah guna", "calendar", "#7863d9", "download"],
  ["E-book Idea Aktiviti Anak", "E-book", "Koleksi idea aktiviti ringkas untuk masa belajar dan bermain.", 3000, null, "Pilihan keluarga", "book", "#e7b74f", "download"],
  ["Kad Imbas Nombor", "Pendidikan", "Kad digital untuk membantu kanak-kanak mengenal dan mengulang nombor.", 3000, null, "Asas pembelajaran", "cards", "#dc789b", "download"],
  ["Template Media Sosial", "Template", "Susun atur asas untuk membantu anda menyediakan kandungan yang kemas.", 3000, null, "Kreatif", "phone", "#649cdb", "download"],
  ["Kuiz Misi Nombor", "Game", "Contoh aktiviti berasaskan misi untuk latihan kemahiran nombor.", 3000, null, "Belajar sambil bermain", "rocket", "#bd82d7", "license"],
  ["Checklist Matlamat Bulanan", "Template", "Template ringkas untuk merancang matlamat dan menjejak kemajuan.", 3000, null, "Ringkas", "checklist", "#65b6a0", "download"],
].map((d, i) => ({ id: "demo-" + i, title: d[0], category: d[1], description: d[2], price_sen: d[3], sale_price_sen: d[4], badge: d[5], icon: d[6], color: d[7], kind: d[8], featured: false, sort: i }));

let sellerMap = {}, ratingMap = {};
let products = [], bundleCount = {}, activeCategory = "Semua", activeLevel = "", activeSubject = "", quote = null, profile = null, refTouched = false;
// Checkout dibenarkan hanya jika kod dalam kotak sama dengan kod yang disahkan oleh server
const refOk = () => { const r = quote?.referral, typed = cleanCode($("#refInput").value); return !!(r?.valid && (r.type === "direct" ? !typed : r.code === typed)); };
const grid = $("#productGrid"), search = $("#searchInput"), sort = $("#sortSelect");

async function loadProducts() {
  if (!ready) { products = DEMO; $("#demoNote").hidden = false; return; }
  const { data, error } = await sb.from("products")
    .select("id,slug,title,description,category,levels,subject,kind,price_sen,sale_price_sen,sale_ends_at,badge,icon,color,image_path,gallery,video_url,demo_url,file_name,featured,sort,created_at,seller_id,seller_name,featured_until")
    .eq("active", true)   // admin juga nampak kedai seperti pelanggan (draf & produk menunggu semakan tidak dipaparkan)
    .order("featured", { ascending: false }).order("sort").order("created_at", { ascending: false });
  if (error) { grid.innerHTML = '<p class="empty-state">Produk tidak dapat dimuatkan. Muat semula halaman.</p>'; return; }
  products = data;
  const { data: sl } = await sb.rpc("public_sellers");
  sellerMap = {}; (sl || []).forEach(x => (sellerMap[x.id] = x));
  const { data: rs } = await sb.rpc("review_stats"); ratingMap = rs || {};
  const { data: bi } = await sb.from("bundle_items").select("bundle_id");
  bundleCount = {};
  (bi || []).forEach(r => (bundleCount[r.bundle_id] = (bundleCount[r.bundle_id] || 0) + 1));
}

function soldBy(p) {
  if (!p.seller_name) return "";
  const sl = sellerMap[p.seller_id] || {};
  const name = sl.store_slug ? '<a href="kedai.html?s=' + encodeURIComponent(sl.store_slug) + '">' + esc(p.seller_name) + "</a>" : "<b>" + esc(p.seller_name) + "</b>";
  return '<span class="sold-by">Dijual oleh ' + name + (sl.featured ? ' <span class="star-badge" title="Seller Pilihan">⭐ Seller Pilihan</span>' : "") + "</span>";
}

function tagFor(p) {
  if (p.kind === "download" && p.file_name) { const ext = p.file_name.split(".").pop().toUpperCase(); if (ext.length <= 5) return ext + " DIGITAL"; }
  if (p.kind === "bundle" && bundleCount[p.id]) return bundleCount[p.id] + " PRODUK";
  return KIND_TAG[p.kind] || "DIGITAL";
}

// ---------- Kad terapung hero: kategori berputar + peluang seller/affiliate ----------
const HERO_CAT = {
  "Game": { ic: "♟", cls: "mint", sub: "Belajar sambil bermain" },
  "Pendidikan": { ic: "✎", cls: "pink", sub: "Latihan & bahan mengajar" },
  "E-book": { ic: "❒", cls: "yellow", sub: "Cerita, panduan & bacaan" },
  "Template": { ic: "▤", cls: "sky", sub: "Planner, reka bentuk & dokumen" },
  "Pakej Bundle": { ic: "❖", cls: "rose", sub: "Lebih banyak, lebih jimat" },
};
const HERO_OPP = [
  { ic: "🏪", cls: "yellow", t: "Jual produk anda di sini", s: "Daftar seller percuma", href: "seller.html" },
  { ic: "🔗", cls: "mint", t: "Kongsi link, dapat komisen", s: "Sertai program affiliate", href: "affiliate.html" },
];
let heroTimer = null, heroIdx = 0, heroPaused = false;
function setHeroCard(el, d) {
  el.classList.add("swap");
  setTimeout(() => {
    el.querySelector(".mini-icon").className = "mini-icon " + d.cls; el.querySelector(".mini-icon").textContent = d.ic;
    el.querySelector("b").textContent = d.t; el.querySelector("small").textContent = d.s;
    el.setAttribute("href", d.href); el.dataset.cat = d.cat || ""; el.setAttribute("aria-label", d.t + " — " + d.s);
    el.classList.remove("swap");
  }, 260);
}
function startHeroCards() {
  const top = document.getElementById("fcTop"), bot = document.getElementById("fcBottom"); if (!top || !bot) return;
  const cats = CATEGORIES.map(c => ({ c, n: products.filter(p => catOf(p) === c).length })).filter(x => x.n)
    .map(({ c, n }) => ({ ...HERO_CAT[c], cat: c, t: c + " · " + n + " produk", s: HERO_CAT[c].sub, href: "#produk" }));
  if (!cats.length) return;
  heroIdx = 0; setHeroCard(top, cats[0]); setHeroCard(bot, HERO_OPP[0]);
  clearInterval(heroTimer);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  heroTimer = setInterval(() => {
    if (heroPaused || document.hidden) return;
    heroIdx++; setHeroCard(top, cats[heroIdx % cats.length]);
    if (heroIdx % 2 === 0) setHeroCard(bot, HERO_OPP[(heroIdx / 2) % HERO_OPP.length]);
  }, 3200);
  if (!top.dataset.bound) {
    top.dataset.bound = 1;
    [top, bot].forEach(el => { el.addEventListener("mouseenter", () => (heroPaused = true)); el.addEventListener("mouseleave", () => (heroPaused = false)); });
    top.addEventListener("click", e => {
      const c = top.dataset.cat; if (!c) return; e.preventDefault();
      document.querySelector('.category-tile[data-category="' + c + '"]')?.click();
    });
  }
}

// Penapis tahap & subjek (mengikut kategori yang sedang dipilih)
function renderLevelFilter() {
  const inCat = products.filter(p => activeCategory === "Semua" || catOf(p) === activeCategory);
  const box = $("#lvlFilter"); if (!box) return;
  const lv = BD.LEVELS.map(x => ({ ...x, n: inCat.filter(p => BD.levelsOf(p).includes(x.k)).length })).filter(x => x.n);
  const subs = BD.SUBJECTS.filter(s => inCat.some(p => p.subject === s && (!activeLevel || BD.levelsOf(p).includes(activeLevel))));
  box.hidden = !lv.length && !subs.length;
  $("#lvlChips").innerHTML = '<button type="button" data-level=""' + (!activeLevel ? ' class="on"' : "") + ">Semua</button>" +
    lv.map(x => '<button type="button" data-level="' + x.k + '"' + (activeLevel === x.k ? ' class="on"' : "") + ' title="' + esc(x.l) + '">' + esc(x.l) + " <span>" + x.n + "</span></button>").join("");
  if (activeSubject && !subs.includes(activeSubject)) activeSubject = "";
  const sel = $("#subjectSel");
  sel.innerHTML = '<option value="">Semua subjek</option>' + subs.map(s => '<option' + (s === activeSubject ? " selected" : "") + ">" + esc(s) + "</option>").join("");
  sel.hidden = !subs.length;
}

let shownN = 0, lastSig = null;
const PAGE = () => (innerWidth < 640 ? 10 : innerWidth < 1200 ? 16 : 20);
function renderProducts() {
  const term = search.value.trim().toLowerCase();
  document.querySelectorAll("[data-cat-count]").forEach(el => { const k = el.dataset.catCount, n = k === "Semua" ? products.length : products.filter(p => catOf(p) === k).length; el.textContent = n ? n + " produk" : "Akan datang"; if (el.parentElement.classList.contains("cat-chip")) el.textContent = n; });
  renderLevelFilter();
  let list = products.filter(p => (activeCategory === "Semua" || catOf(p) === activeCategory) &&
    (!activeLevel || BD.levelsOf(p).includes(activeLevel)) && (!activeSubject || p.subject === activeSubject) &&
    (p.title + " " + p.description + " " + catOf(p) + " " + (p.subject || "") + " " + BD.levelTags(p).join(" ") + " " + (p.seller_name || "")).toLowerCase().includes(term));
  if (sort.value === "low") list = [...list].sort((a, b) => priceOf(a) - priceOf(b));
  if (sort.value === "high") list = [...list].sort((a, b) => priceOf(b) - priceOf(a));
  const inCart = new Set(cart.get().map(i => i.id));
  // Paparan berperingkat: produk banyak → tunjuk sebahagian dahulu, butang "Lihat lagi"
  const sig = [term, sort.value, activeCategory, activeLevel, activeSubject].join("|");
  if (sig !== lastSig) { shownN = PAGE(); lastSig = sig; }
  grid.innerHTML = list.slice(0, shownN).map(cardHtml).join("");
  let more = $("#moreBox");
  if (!more) { more = document.createElement("div"); more.id = "moreBox"; more.className = "more-box"; grid.after(more);
    more.addEventListener("click", e => { if (e.target.closest("[data-more]")) { shownN += PAGE(); renderProducts(); } }); }
  const left = list.length - Math.min(shownN, list.length);
  more.innerHTML = left > 0 ? `<p>Memaparkan ${Math.min(shownN, list.length)} daripada ${list.length} produk</p><button type="button" class="more-btn" data-more>Lihat lagi produk (${left})</button>` : "";
  $("#emptyState").hidden = list.length > 0;
  renderWeek(inCart);
}

// Pilihan minggu ini: produk seller yang dipilih admin (featured_until masih aktif)
function renderWeek(inCart) {
  const box = $("#pilihan"); if (!box) return;
  const list = products.filter(p => p.seller_id && p.featured_until && new Date(p.featured_until) > new Date());
  box.hidden = !list.length;
  $("#weekGrid").innerHTML = list.map(cardHtml).join("");
}

function cardHtml(p) {
  const inCart = new Set(cart.get().map(i => i.id));
  {
    const img = imageUrl(p.image_path);
    const sale = onSale(p);
    const badge = sale ? "Promosi " + Math.round(100 - (p.sale_price_sen / p.price_sen) * 100) + "%" : p.badge;
    return '<article class="product-card' + (p.kind === "bundle" ? " is-bundle" : "") + '" id="p-' + esc(p.slug || p.id) + '">' +
      '<div class="product-art' + (img ? " has-photo" : "") + '" data-detail="' + esc(p.id) + '" role="button" tabindex="0" aria-label="Lihat butiran ' + esc(BD.pT(p)) + '" style="--c:' + esc(p.color || "#9b7bff") + '">' +
      (badge ? '<span class="product-badge' + (sale ? " sale" : "") + '">' + esc(badge) + "</span>" : "") +
      (img ? BD.photoHtml(img, p.title)
           : '<span class="art-ring"></span><div class="art-shape"><span class="art-icon">' + iconSvg(p.icon) + '</span><span class="art-tag">' + esc(tagFor(p)) + "</span></div>") +
      '</div><div class="product-info"><span class="product-category">' + esc(catOf(p)) + (p.subject ? " · " + esc(p.subject) : "") + "</span>" +
      '<h3 data-detail="' + esc(p.id) + '">' + esc(BD.pT(p)) + "</h3>" + BD.ratingBadge(ratingMap[p.id]) + (p.video_url || p.demo_url ? '<span class="try-tags">' + (p.video_url ? "<span>▶ Video</span>" : "") + (p.demo_url ? "<span>🎮 Demo</span>" : "") + "</span>" : "") + (BD.levelTags(p).length ? '<div class="lvl-tags">' + BD.levelTags(p).map(t => "<span>" + esc(t) + "</span>").join("") + "</div>" : "") + soldBy(p) + '<p class="cap5">' + esc(BD.cap(BD.pD(p))) + "</p>" +
      '<button type="button" class="detail-link" data-detail="' + esc(p.id) + '">Lihat butiran penuh →</button>' +
      '<div class="product-bottom"><span class="price-wrap"><span class="price">' + rm(priceOf(p)) + "</span>" +
      (sale ? '<s class="was">' + rm(p.price_sen) + "</s>" : "") + "</span>" +
      '<button class="add-button" data-add="' + esc(p.id) + '"' + (inCart.has(p.id) ? " data-in" : "") + ">" + (inCart.has(p.id) ? "✓ Dalam troli" : '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2.5 3.5h3l2.4 11.2a1.5 1.5 0 0 0 1.5 1.2h8.3a1.5 1.5 0 0 0 1.5-1.1l1.6-6.8H6.6"/></svg><span data-noi18n>Add to cart</span>') + "</button>" +
      "</div></div></article>";
  }
}

// ---------------- Cart ----------------
async function refreshQuote() {
  const items = cart.get();
  quote = null;
  if (ready && items.length) {
    try {
      quote = await api("quote", { items: items.map(i => i.id), code: $("#codeInput").value, ref: cleanCode($("#refInput").value) });
      // keep cart titles/prices in sync with the server
      cart.set(quote.items.map(q => ({ id: q.id, title: q.title, price_sen: q.price_sen })));
      $("#codeMsg").textContent = quote.code_message || "";
      $("#codeMsg").className = "code-msg " + (quote.code ? "ok" : quote.code_message ? "bad" : "");
      const r = quote.referral || {}, typed = cleanCode($("#refInput").value);
      $("#refMsg").textContent = typed || refTouched ? r.message || "" : "";
      $("#refMsg").className = "code-msg " + (r.valid ? "ok" : typed || refTouched ? "bad" : "");
      if (r.valid) ref.set(r.code);
      if (quote.store_code) { $("#useStore").textContent = quote.store_code; $("#refHint").hidden = !quote.ref_required; }
      const req = quote.ref_required !== false; $("#refReq").textContent = req ? "Wajib" : "Pilihan"; $("#refReq").classList.toggle("opt", !req);
      $("#payBlock").textContent = req ? "Masukkan dan sahkan kod referral untuk meneruskan pembayaran." : "Sahkan kod referral yang anda taip, atau kosongkan ruangan untuk beli tanpa kod.";
    } catch (e) {
      if (/tiada/.test(e.message)) { cart.set(items.filter(i => products.some(p => p.id === i.id))); }
      $("#codeMsg").textContent = e.message; $("#codeMsg").className = "code-msg bad";
    }
  }
  renderCart();
}

function renderCart() {
  const items = cart.get();
  $("#cartCount").textContent = items.length; $("#cartCount").hidden = !items.length;
  $("#cartItems").innerHTML = items.length
    ? '<p class="cart-count-note">' + items.length + " produk dalam troli</p>" + items.map(i => {
        const p = products.find(x => x.id === i.id) || {}, img = imageUrl(p.image_path);
        return '<div class="cart-line">' +
          '<button type="button" class="cart-thumb" data-detail="' + esc(i.id) + '" style="--c:' + esc(p.color || "#9b7bff") + '" aria-label="Lihat butiran">' + (img ? '<img src="' + esc(img) + '" alt="">' : '<span>' + iconSvg(p.icon) + "</span>") + "</button>" +
          '<div class="cart-meta"><button type="button" class="cart-title" data-detail="' + esc(i.id) + '">' + esc(p.id ? BD.pT(p) : i.title) + "</button>" +
          "<small>" + esc(p.id ? catOf(p) : "Produk digital") + (p.kind ? " · " + esc((KIND_TAG[p.kind] || "").toLowerCase()) : "") + "</small>" +
          (p.seller_name ? '<small>Oleh ' + esc(p.seller_name) + "</small>" : "") + "</div>" +
          '<div class="cart-price"><b>' + rm(i.price_sen) + "</b>" + (p.id && onSale(p) ? "<s>" + rm(p.price_sen) + "</s>" : "") + '<button type="button" data-remove="' + esc(i.id) + '">Buang</button></div></div>';
      }).join("")
    : '<p class="cart-empty">Troli anda masih kosong.</p>';
  const subtotal = quote ? quote.subtotal_sen : items.reduce((s, i) => s + i.price_sen, 0);
  const discount = quote ? quote.discount_sen : 0;
  $("#cartSubtotal").textContent = rm(subtotal);
  $("#discountRow").hidden = !discount;
  $("#discountLabel").textContent = quote?.member_discount ? "Diskaun ahli affiliate " + quote.member_discount.pct + "%" : "Diskaun";
  $("#cartDiscount").textContent = "-" + rm(discount);
  $("#cartTotal").textContent = rm(subtotal - discount);
  $("#checkoutBox").hidden = !items.length;
  $("#refBox").hidden = !items.length;
  const r = quote?.referral, ok = refOk();
  $("#refRow").hidden = !ok;
  $("#cartRef").textContent = ok && r.type === "direct" ? "Tiada (beli terus)" : ok ? r.code + (r.type === "store" ? " (kedai)" : r.type === "seller" ? " (" + (r.store_name || "kedai seller") + ")" : "") : "";
  $("#payBlock").hidden = ok;
  $("#checkoutButton").disabled = !ok;
  renderProducts();
}

function addToCart(id) {
  const p = products.find(x => x.id === id);
  if (!p) return;
  const items = cart.get();
  if (items.some(i => i.id === id)) { toast("Produk ini sudah ada dalam troli."); return; }
  items.push({ id: p.id, title: p.title, price_sen: priceOf(p) });
  cart.set(items);
  refreshQuote();
}

async function setupCheckout() {
  const s = await BD.session();
  $("#loginToPay").hidden = !!s;
  $("#payForm").hidden = !s;
  if (s && !profile) {
    const { data } = await sb.from("profiles").select("full_name,phone").eq("id", s.user.id).maybeSingle();
    profile = data || {};
    $("#payName").value = profile.full_name || "";
    $("#payPhone").value = profile.phone || "";
  }
}

function openCart() { $("#cartDrawer").classList.add("open"); $("#cartDrawer").setAttribute("aria-hidden", "false"); $("#backdrop").hidden = false; setupCheckout(); }
function closeCart() { $("#cartDrawer").classList.remove("open"); $("#cartDrawer").setAttribute("aria-hidden", "true"); $("#backdrop").hidden = true; }

function showDetail(id) {
  const p = products.find(x => x.id === id); if (!p) return;
  BD.showProduct(p, { inCart: cart.get().some(i => i.id === id), onAdd: addToCart, onCart: openCart, seller: p.seller_name, all: products });
}
const gridClick = e => {
  const b = e.target.closest("[data-add]"); if (b) { addToCart(b.dataset.add); return; }
  const d = e.target.closest("[data-detail]"); if (d && !e.target.closest("a")) showDetail(d.dataset.detail);
};
const gridKey = e => { const d = e.target.closest("[data-detail]"); if (d && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); showDetail(d.dataset.detail); } };
grid.addEventListener("click", gridClick); grid.addEventListener("keydown", gridKey);
$("#weekGrid")?.addEventListener("click", gridClick); $("#weekGrid")?.addEventListener("keydown", gridKey);
$("#cartItems").addEventListener("click", e => {
  const d = e.target.closest("[data-detail]"); if (d) { showDetail(d.dataset.detail); return; }
  const b = e.target.closest("[data-remove]"); if (!b) return;
  cart.set(cart.get().filter(i => i.id !== b.dataset.remove)); refreshQuote();
});
$("#refInput").value = ref.get();
$("#lvlChips").addEventListener("click", e => { const b = e.target.closest("[data-level]"); if (!b) return; activeLevel = b.dataset.level; renderProducts(); });
$("#subjectSel").addEventListener("change", e => { activeSubject = e.target.value; renderProducts(); });
$("#refForm").addEventListener("submit", e => { e.preventDefault(); refTouched = true; if (!ready) { toast("Kod referral disahkan selepas kedai disambungkan."); return; } refreshQuote(); });
$("#refInput").addEventListener("input", () => { $("#refMsg").textContent = ""; renderCart(); if (!cleanCode($("#refInput").value) && quote?.ref_required === false) refreshQuote(); });
$("#useStore").addEventListener("click", () => { $("#refInput").value = $("#useStore").textContent; refTouched = true; refreshQuote(); });
$("#codeForm").addEventListener("submit", e => { e.preventDefault(); if (!ready) { toast("Kod diskaun berfungsi selepas kedai disambungkan."); return; } refreshQuote(); });
$("#loginToPay").addEventListener("click", () => {
  if (!ready) { toast("Mod demo: sambungkan Supabase dalam config.js untuk membolehkan pembayaran.", "bad"); return; }
  location.href = "akaun.html?next=checkout";
});
$("#payForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (!refOk()) { refTouched = true; $("#refInput").focus(); toast("Sila masukkan kod referral yang sah sebelum membayar.", "bad"); return; }
  const btn = $("#checkoutButton");
  btn.disabled = true; btn.textContent = "Menyediakan bayaran…";
  try {
    const r = await api("create-order", { items: cart.get().map(i => i.id), code: quote?.code || "", ref: quote.referral.code, full_name: $("#payName").value, phone: $("#payPhone").value });
    location.href = r.redirect;
  } catch (err) {
    toast(err.message, "bad");
    btn.disabled = false; btn.textContent = "Bayar sekarang (FPX / kad)";
    refreshQuote();
  }
});

document.querySelectorAll("[data-category]").forEach(b => b.addEventListener("click", () => {
  activeCategory = b.dataset.category;
  document.querySelectorAll("[data-category]").forEach(x => x.classList.toggle("active", x.dataset.category === activeCategory));
  if (b.classList.contains("category-tile")) document.getElementById("produk")?.scrollIntoView({ behavior: "smooth", block: "start" });
  renderProducts(); $("#produk").scrollIntoView({ behavior: "smooth" });
}));
search.addEventListener("input", renderProducts); sort.addEventListener("change", renderProducts);
$("#cartToggle").addEventListener("click", openCart); $("#closeCart").addEventListener("click", closeCart); $("#backdrop").addEventListener("click", closeCart);
addEventListener("keydown", e => { if (e.key === "Escape") closeCart(); });
$("#year").textContent = new Date().getFullYear();

// Panduan "Cara membeli": ikut tetapan sebenar (kod wajib / pilihan, kod rasmi kedai)
async function syncHowTo() {
  let q = null;
  try { q = ready ? await api("quote", { items: [] }) : null; } catch {}
  const req = q ? q.ref_required !== false : true, code = q && q.store_code;
  const badge = $("#howRefReq"); if (!badge) return;
  badge.textContent = req ? "Wajib" : "Pilihan"; badge.classList.toggle("opt", !req);
  document.querySelectorAll(".store-code").forEach(el => { if (code) el.textContent = code; });
  $("#howRefTip").innerHTML = req
    ? "Tiada kod? Guna kod rasmi kedai <b class=\"store-code\">" + esc(code || "STORE2026") + "</b> di troli."
    : "Tiada kod? Tidak mengapa — biarkan kosong dan terus bayar.";
}

// ---------- Testimoni pelanggan (homepage) — hanya ulasan sebenar yang diluluskan admin ----------
async function loadTestimonials() {
  const sec = $("#testimoni"); if (!sec || !ready) return;
  const { data } = await sb.rpc("featured_reviews", { p_limit: 9 });
  const rows = data || [];
  if (!rows.length) { sec.hidden = true; return; }
  const avg = rows.reduce((s, r) => s + r.rating, 0) / rows.length;
  $("#testimoniSum").innerHTML = BD.stars(avg) + " <b>" + avg.toFixed(1) + "</b> daripada " + rows.length + " testimoni pilihan";
  $("#testimoniList").innerHTML = rows.map(r => BD.reviewCard(r, { product: true })).join("");
  sec.hidden = false;
}
$("#testimoniList")?.addEventListener("click", e => {
  const c = e.target.closest(".rv-prod"); if (!c) return;
  const p = products.find(x => x.title === c.textContent); if (p) showDetail(p.id);
});

(async () => {
  renderCart(); syncHowTo();
  await loadProducts(); startHeroCards(); loadTestimonials();
  await refreshQuote();
  BD.syncAccountLink();
  if (location.hash === "#checkout") { history.replaceState(null, "", location.pathname); openCart(); }
  // Pautan produk affiliate: index.html?ref=KOD&p=slug-produk
  const slug = new URLSearchParams(location.search).get("p");
  const card = slug && document.getElementById("p-" + slug);
  if (card) { card.scrollIntoView({ behavior: "smooth", block: "center" }); card.classList.add("spot"); setTimeout(() => card.classList.remove("spot"), 3200); }
})();

// Hero slate tilts toward the pointer (desktop only, respects reduced motion)
(()=>{const s=document.getElementById("stage")||document.getElementById("slate"),art=document.querySelector(".hero-art");if(!s||matchMedia("(prefers-reduced-motion: reduce)").matches||!matchMedia("(hover:hover)").matches)return;
art.addEventListener("pointermove",e=>{const r=art.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;s.style.setProperty("--rx",(-y*14)+"deg");s.style.setProperty("--ry",(x*18)+"deg");s.style.setProperty("--gx",(x*100+50)+"%")});
art.addEventListener("pointerleave",()=>{s.style.removeProperty("--rx");s.style.removeProperty("--ry");s.style.removeProperty("--gx")});})();

// ===== Animations =====
(()=>{const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
// twinkling stars in hero
const st=document.getElementById("stars");if(st&&!reduce){let h="";for(let i=0;i<40;i++)h+='<i style="left:'+(Math.random()*100)+'%;top:'+(Math.random()*85)+'%;--t:'+(2+Math.random()*4).toFixed(1)+'s;--d:'+(Math.random()*4).toFixed(1)+'s"></i>';st.innerHTML=h}
// scroll reveal with stagger
const io="IntersectionObserver" in window&&!reduce?new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add("in");io.unobserve(e.target)}}),{threshold:.12,rootMargin:"0px 0px -40px 0px"}):null;
function reveal(list){list.forEach((el,i)=>{if(!io){el.classList.add("in");return}el.classList.add("reveal");el.style.setProperty("--rd",(i%4*0.08)+"s");io.observe(el)})}
const groups=[".section-heading",".benefits>div",".category-tile",".steps article",".notice",".about-section",".faq-list details",".newsletter>*",".contact-section>*",".catalog-note"];
groups.forEach(g=>reveal([...document.querySelectorAll(g)]));
const steps=document.querySelector(".steps");if(steps){io?io.observe(steps):steps.classList.add("in")}
// product cards (re-rendered on filter/search) + pointer spotlight
const grid=document.getElementById("productGrid");
const cards=()=>reveal([...grid.querySelectorAll(".product-card")]);cards();
new MutationObserver(cards).observe(grid,{childList:true});
grid.addEventListener("pointermove",e=>{const c=e.target.closest(".product-card");if(!c)return;const r=c.getBoundingClientRect();c.style.setProperty("--mx",(e.clientX-r.left)+"px");c.style.setProperty("--my",(e.clientY-r.top)+"px")});
// cart button bump when count changes
const cb=document.getElementById("cartToggle"),cc=document.getElementById("cartCount");let last=cc.textContent;
new MutationObserver(()=>{if(cc.textContent!==last&&+cc.textContent>+last){cb.classList.remove("bump");void cb.offsetWidth;cb.classList.add("bump");setTimeout(()=>cb.classList.remove("bump"),700)}last=cc.textContent}).observe(cc,{childList:true});
})();

// ===== Extra motion =====
(()=>{const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;if(reduce)return;
// scroll progress + header shrink
const bar=document.createElement("div");bar.className="progress";document.body.prepend(bar);
const hd=document.querySelector(".site-header");
const onScroll=()=>{const m=document.documentElement.scrollHeight-innerHeight;bar.style.transform="scaleX("+(m>0?scrollY/m:0)+")";hd.classList.toggle("scrolled",scrollY>40)};
addEventListener("scroll",onScroll,{passive:true});onScroll();
// ripple on click
document.addEventListener("pointerdown",e=>{const t=e.target.closest(".button,.category-tile,.add-button,.cart-button");if(!t)return;const r=t.getBoundingClientRect(),s=Math.max(r.width,r.height)*2,d=document.createElement("span");d.className="ripple";d.style.cssText="width:"+s+"px;height:"+s+"px;left:"+(e.clientX-r.left-s/2)+"px;top:"+(e.clientY-r.top-s/2)+"px";t.appendChild(d);setTimeout(()=>d.remove(),650)});
// fly-to-cart orb
document.getElementById("productGrid").addEventListener("click",e=>{const b=e.target.closest("[data-add]");if(!b)return;const a=b.getBoundingClientRect(),c=document.getElementById("cartToggle").getBoundingClientRect();const o=document.createElement("div");o.className="fly-orb";o.style.left=(a.left+a.width/2-9)+"px";o.style.top=(a.top+a.height/2-9)+"px";document.body.appendChild(o);
const dx=c.left+c.width-24-(a.left+a.width/2),dy=c.top+c.height/2-(a.top+a.height/2);
o.animate([{transform:"translate(0,0) scale(1)",opacity:1},{transform:"translate("+dx*.5+"px,"+(dy*.5-120)+"px) scale(1.3)",opacity:1,offset:.5},{transform:"translate("+dx+"px,"+dy+"px) scale(.4)",opacity:.6}],{duration:750,easing:"cubic-bezier(.5,0,.3,1)"}).onfinish=()=>o.remove()},true);
// price count-up when cards appear
const countUp=el=>{if(el.dataset.done)return;el.dataset.done=1;const v=parseFloat(el.textContent.replace(/[^\d.]/g,""));const t0=performance.now();const f=t=>{const k=Math.min(1,(t-t0)/700),e=1-Math.pow(1-k,3);el.textContent="RM"+(v*e).toFixed(2);if(k<1)requestAnimationFrame(f)};requestAnimationFrame(f)};
const pio=new IntersectionObserver(es=>es.forEach(x=>{if(x.isIntersecting){countUp(x.target);pio.unobserve(x.target)}}),{threshold:.6});
const watchPrices=()=>document.querySelectorAll("#productGrid .price").forEach(p=>pio.observe(p));watchPrices();
new MutationObserver(watchPrices).observe(document.getElementById("productGrid"),{childList:true});
// magnetic primary buttons
document.querySelectorAll(".button.primary,.button.light").forEach(b=>{b.addEventListener("pointermove",e=>{const r=b.getBoundingClientRect();b.style.translate=((e.clientX-r.left-r.width/2)*.18)+"px "+((e.clientY-r.top-r.height/2)*.25)+"px"});b.addEventListener("pointerleave",()=>b.style.translate="")});
})();
