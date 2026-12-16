// IQ Pro Digital — halaman kedai seller (kedai.html?s=slug)
(async () => {
  const { sb, ready, esc, rm, $, imageUrl, onSale, priceOf, cart, toast, iconSvg } = BD;
  const MONTH = new Intl.DateTimeFormat("ms-MY", { month: "short", year: "numeric" });
  const slug = new URLSearchParams(location.search).get("s") || "";
  const SOCIAL = {
    facebook: ["Facebook", '<path d="M14 8h3V4h-3a4 4 0 0 0-4 4v2H8v4h2v6h4v-6h3l1-4h-4V8z"/>'],
    instagram: ["Instagram", '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1"/>'],
    tiktok: ["TikTok", '<path d="M14 3v11a3.5 3.5 0 1 1-3.5-3.5M14 3c.5 2.5 2.3 4 5 4"/>'],
    youtube: ["YouTube", '<rect x="2" y="5" width="20" height="14" rx="4"/><path d="M10 9l5 3-5 3z"/>'],
    website: ["Laman web", '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>'],
  };
  let st, list = [], cat = "Semua", lvl = "", subj = "", ratingMap = {};
  const inkFor = hex => { const n = parseInt(String(hex).slice(1), 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
    const L = c => { c /= 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
    return .2126 * L(r) + .7152 * L(g) + .0722 * L(b) > .45 ? "#1b1640" : "#ffffff"; };


  const syncCart = () => {
    const items = cart.get(), n = items.length, tot = items.reduce((x, i) => x + i.price_sen, 0);
    $("#cartCount").textContent = n; $("#cartCount").hidden = !n; $("#cartBar").hidden = !n;
    $("#cartTxt").innerHTML = "<b>" + n + " produk</b> dalam troli · " + rm(tot);
  };
  BD.syncAccountLink(); syncCart();

  if (!ready) return;
  const { data } = await sb.rpc("public_store", { p_slug: slug });
  if (!data) { $("#notFound").hidden = false; document.querySelector(".st-main").hidden = true; $("#cover").hidden = true; return; }
  st = data.store; list = data.products || [];
  const { data: rs } = await sb.rpc("review_stats"); ratingMap = rs || {};
  // Kod referral seller diisi automatik — kecuali pelanggan datang melalui link affiliate (?ref=…)
  // atau sudah ada kod affiliate tersimpan (30 hari): kod affiliate tidak ditimpa oleh kod seller
  if (st.seller_code && !new URLSearchParams(location.search).get("ref") && BD.ref.source() !== "link") BD.ref.set(st.seller_code, "store");
  if (st.store_slug && st.store_slug !== slug) { try { const u = new URL(location.href); u.searchParams.set("s", st.store_slug); history.replaceState(null, "", u); } catch {} }
  const color = st.banner_color || "#9b7bff";
  document.title = st.store_name + " | IQ Pro Digital";
  document.documentElement.style.setProperty("--store", color);
  document.documentElement.style.setProperty("--store-ink", inkFor(color));
  // Gambar banner kedai (pilihan) — jika tiada, latar warna kedai digunakan
  if (st.banner_path) { const cov = $("#cover"); cov.classList.add("has-img"); cov.style.setProperty("--banner", 'url("' + imageUrl(st.banner_path).replace(/"/g, "%22") + '")'); }

  // ---------- Profil ----------
  $("#sLogo").innerHTML = st.logo_path ? '<img src="' + esc(imageUrl(st.logo_path)) + '" alt="Logo ' + esc(st.store_name) + '">' : "<span>" + esc(st.store_name.trim()[0] || "?") + "</span>";
  $("#sName").innerHTML = esc(st.store_name) + (st.featured ? ' <span class="st-badge" title="Dipilih oleh IQ Pro Digital">★ Seller Pilihan</span>' : "");
  $("#sTag").textContent = st.tagline || ""; $("#sTag").hidden = !st.tagline;
  if (st.about) { $("#sAbout").textContent = st.about; $("#sAbout").hidden = false; }
  const cats = BD.CATEGORIES.filter(c => list.some(p => BD.catOf(p) === c));
  $("#sStats").innerHTML = [
    ["Produk", list.length], ["Terjual", st.units_sold || 0], ["Seller sejak", MONTH.format(new Date(st.since))],
  ].map(([k, v]) => "<div><b>" + esc(v) + "</b><span>" + k + "</span></div>").join("");
  $("#sSocials").innerHTML = Object.entries(st.socials || {}).filter(([k]) => SOCIAL[k]).map(([k, url]) =>
    '<a href="' + esc(url) + '" target="_blank" rel="noopener nofollow" title="' + SOCIAL[k][0] + '" aria-label="' + SOCIAL[k][0] + '"><svg viewBox="0 0 24 24">' + SOCIAL[k][1] + "</svg></a>").join("");

  // Pendedahan penjual (Peraturan Perlindungan Pengguna (Urus Niaga Perdagangan Elektronik) 2024)
  $("#sLegal").innerHTML = "<b>Maklumat penjual</b><span>" + esc(st.store_name) + " · " + esc(st.seller_type || "") + (st.ssm_no ? " · SSM " + esc(st.ssm_no) : "") + (st.address ? " · " + esc(st.address) : "") +
    "</span><span>Jualan diuruskan oleh IQ Pro Digital — bayaran, license key dan sokongan pelanggan.</span>";
  $("#sLegal").hidden = false;

  // ---------- Kad produk ----------
  const maxSold = Math.max(0, ...list.map(p => p.sold || 0));
  const art = (p, cls = "") => {
    const img = imageUrl(p.image_path);
    return '<div class="st-art ' + cls + (img ? " has-photo" : "") + '" data-detail="' + esc(p.id) + '" role="button" tabindex="0" aria-label="Lihat butiran ' + esc(BD.pT(p)) + '" style="--c:' + esc(p.color || color) + '">' +
      (img ? BD.photoHtml(img, p.title) : '<span class="st-art-glow"></span><span class="st-art-icon">' + iconSvg(p.icon) + "</span>") + "</div>";
  };
  const addBtn = (p, inCart) => '<button class="st-add" data-add="' + esc(p.id) + '"' + (inCart ? " data-in" : "") + ">" + (inCart ? "✓ Dalam troli" : '🛒 <span data-noi18n>Add to cart</span>') + "</button>";
  const priceHtml = p => '<span class="st-price">' + rm(priceOf(p)) + (onSale(p) ? " <s>" + rm(p.price_sen) + "</s>" : "") + "</span>";

  function renderBest() {
    const best = maxSold > 0 ? [...list].sort((a, b) => (b.sold || 0) - (a.sold || 0))[0] : null;
    const box = $("#bestBox");
    if (!best || list.length < 2) { box.hidden = true; return; }
    const inCart = cart.get().some(i => i.id === best.id);
    box.innerHTML = art(best, "big") + '<div class="st-hero-body"><span class="st-kicker">🔥 Paling laris di kedai ini</span><h2>' + esc(BD.pT(best)) + "</h2><p>" + esc(BD.pD(best)) + "</p>" +
      '<div class="st-hero-meta"><span>' + esc(BD.catOf(best)) + "</span><span>" + (best.kind === "license" ? "App / kursus berlesen" : "Fail muat turun") + "</span><span>" + best.sold + " terjual</span></div>" +
      '<div class="st-hero-buy">' + priceHtml(best) + addBtn(best, inCart) + "</div>" +
      (best.licence_note ? '<small class="st-lic">Lesen: ' + esc(best.licence_note) + "</small>" : "") + "</div>";
    box.hidden = false;
  }

  function renderLvl() {
    const inCat = list.filter(p => cat === "Semua" || BD.catOf(p) === cat);
    const lv = BD.LEVELS.map(x => ({ ...x, n: inCat.filter(p => BD.levelsOf(p).includes(x.k)).length })).filter(x => x.n);
    const subs = BD.SUBJECTS.filter(s => inCat.some(p => p.subject === s && (!lvl || BD.levelsOf(p).includes(lvl))));
    if (subj && !subs.includes(subj)) subj = "";
    $("#lvlFilter").hidden = lv.length < 2 && subs.length < 2;
    $("#lvlChips").innerHTML = '<button type="button" data-level=""' + (!lvl ? ' class="on"' : "") + ">Semua</button>" +
      lv.map(x => '<button type="button" data-level="' + x.k + '"' + (lvl === x.k ? ' class="on"' : "") + ">" + esc(x.l) + " <span>" + x.n + "</span></button>").join("");
    $("#subjectSel").innerHTML = '<option value="">Semua subjek</option>' + subs.map(s => "<option" + (s === subj ? " selected" : "") + ">" + esc(s) + "</option>").join("");
    $("#subjectSel").hidden = subs.length < 2;
  }
  function render() {
    const q = $("#q").value.trim().toLowerCase(), sort = $("#sort").value, inCart = new Set(cart.get().map(i => i.id));
    renderLvl();
    let rows = list.filter(p => (cat === "Semua" || BD.catOf(p) === cat) && (!lvl || BD.levelsOf(p).includes(lvl)) && (!subj || p.subject === subj) &&
      (p.title + " " + p.description + " " + (p.subject || "")).toLowerCase().includes(q));
    rows.sort({ new: (a, b) => new Date(b.created_at) - new Date(a.created_at), best: (a, b) => (b.sold || 0) - (a.sold || 0),
      low: (a, b) => priceOf(a) - priceOf(b), high: (a, b) => priceOf(b) - priceOf(a) }[sort]);
    $("#sCount").innerHTML = "Semua produk <span>" + list.length + "</span>";
    $("#sGrid").innerHTML = rows.map(p => {
      const tags = [p.sold && p.sold === maxSold ? '<span class="st-tag hot">Terlaris</span>' : "",
        Date.now() - new Date(p.created_at) < 21 * 864e5 ? '<span class="st-tag new">Baharu</span>' : "",
        onSale(p) ? '<span class="st-tag sale">Promosi</span>' : ""].join("");
      return '<article class="st-card">' + art(p) + '<div class="st-tags">' + tags + "</div>" +
        '<div class="st-card-body"><span class="st-cat">' + esc(BD.catOf(p)) + (p.subject ? " · " + esc(p.subject) : " · " + (p.kind === "license" ? "App / kursus" : "Muat turun")) + "</span>" +
        '<h3 data-detail="' + esc(p.id) + '">' + esc(BD.pT(p)) + "</h3>" + BD.ratingBadge(ratingMap[p.id]) + (BD.levelTags(p).length ? '<div class="lvl-tags">' + BD.levelTags(p).map(t => "<span>" + esc(t) + "</span>").join("") + "</div>" : "") + '<p class="cap5">' + esc(BD.cap(BD.pD(p))) + "</p>" +
        '<button type="button" class="detail-link" data-detail="' + esc(p.id) + '">Lihat butiran penuh →</button>' +
        (p.sold ? '<span class="st-sold">' + p.sold + " terjual</span>" : "") +
        '<div class="st-card-foot">' + priceHtml(p) + addBtn(p, inCart.has(p.id)) + "</div></div></article>";
    }).join("");
    $("#sEmpty").hidden = rows.length > 0;
  }

  $("#cats").innerHTML = cats.length > 1 ? ["Semua", ...cats].map(c => '<button type="button" data-cat="' + esc(c) + '"' + (c === cat ? ' class="on"' : "") + ">" + esc(c) +
    " <span>" + (c === "Semua" ? list.length : list.filter(p => BD.catOf(p) === c).length) + "</span></button>").join("") : "";
  $("#lvlChips").addEventListener("click", e => { const b = e.target.closest("[data-level]"); if (!b) return; lvl = b.dataset.level; render(); });
  $("#subjectSel").addEventListener("change", e => { subj = e.target.value; render(); });
  $("#cats").addEventListener("click", e => {
    const b = e.target.closest("[data-cat]"); if (!b) return;
    cat = b.dataset.cat; document.querySelectorAll("#cats button").forEach(x => x.classList.toggle("on", x === b)); render();
  });
  $("#q").addEventListener("input", render); $("#sort").addEventListener("change", render);
  renderBest(); render();

  const addItem = id => {
    const p = list.find(x => x.id === id), items = cart.get(); if (!p) return;
    if (!items.some(i => i.id === p.id)) { items.push({ id: p.id, title: p.title, price_sen: priceOf(p) }); cart.set(items); toast(p.title + " ditambah ke troli.", "good"); }
    renderBest(); render(); syncCart();
  };
  const showDetail = id => {
    const p = list.find(x => x.id === id); if (!p) return;
    BD.showProduct(p, { inCart: cart.get().some(i => i.id === id), onAdd: addItem, onCart: () => { location.href = "index.html#checkout"; }, seller: st.store_name, all: list });
  };
  document.addEventListener("click", e => {
    if (e.target.closest(".pd-dialog")) return;
    const b = e.target.closest("[data-add]"); if (b) { addItem(b.dataset.add); return; }
    const d = e.target.closest("[data-detail]"); if (d) showDetail(d.dataset.detail);
  });
  document.addEventListener("keydown", e => { const d = e.target.closest?.("[data-detail]"); if (d && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); showDetail(d.dataset.detail); } });

  $("#shareBtn").addEventListener("click", async () => {
    const url = location.href.split("#")[0];
    try { if (navigator.share) { await navigator.share({ title: st.store_name, text: st.tagline || "Kedai " + st.store_name + " di IQ Pro Digital", url }); return; } } catch {}
    toast((await BD.copyText(url)) ? "Pautan kedai disalin." : url, "good");
  });
})();
