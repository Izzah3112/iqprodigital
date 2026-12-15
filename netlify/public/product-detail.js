// IQ Pro Digital — tetingkap butiran produk (homepage & kedai seller)
//   galeri gambar · video YouTube · pautan demo · ulasan pembeli
(function () {
  const { esc, rm, imageUrl, onSale, priceOf, iconSvg, catOf, levelTags, sb, ready } = BD;
  const GET = {
    download: ["📥", "Fail digital", "Muat turun serta-merta selepas bayaran, dan boleh dimuat turun semula bila-bila masa di Akaun saya."],
    license: ["🔑", "App + license key", "Anda terima license key unik melalui e-mel dan di Akaun saya. Satu license untuk satu peranti aktif pada satu masa."],
    bundle: ["🎁", "Pakej bundle", "Semua produk dalam pakej ini masuk ke Akaun saya sekali gus."],
  };
  const DT = new Intl.DateTimeFormat("ms-MY", { day: "numeric", month: "short", year: "numeric" });

  // ---------- pembantu yang dikongsi ----------
  // Nama & penerangan ikut bahasa pilihan (EN jika ada, jika tiada guna BM)
  const EN = !!(window.i18n && window.i18n.en);
  // Kapsyen kad produk: 5 patah perkataan pertama sahaja — penerangan penuh dalam "Lihat butiran penuh"
  BD.cap = (t, n = 5) => { const w = String(t || "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean); return w.length > n ? w.slice(0, n).join(" ").replace(/[,.;:!?—-]+$/, "") + "…" : w.join(" "); };
  BD.pT = p => (EN && p && p.title_en) || (p && p.title) || "";
  BD.pD = p => (EN && p && p.description_en) || (p && p.description) || "";
  BD.ytId = url => { const m = String(url || "").match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/))([A-Za-z0-9_-]{6,})/); return m ? m[1] : null; };
  BD.stars = (n, cls = "") => { const r = Math.round(Number(n) || 0); return '<span class="rstars ' + cls + '" aria-label="' + (Number(n) || 0) + ' daripada 5 bintang">' + "★".repeat(r) + '<i>' + "★".repeat(5 - r) + "</i></span>"; };
  BD.ratingBadge = st => st && st.count ? '<span class="rating-badge">' + BD.stars(st.avg) + "<b>" + Number(st.avg).toFixed(1) + "</b><small>(" + st.count + ")</small></span>" : "";
  BD.reviewCard = (r, opt = {}) => '<article class="rv-card">' +
    '<div class="rv-head">' + BD.stars(r.rating) + "<b>" + esc(r.name) + "</b>" +
      (r.verified ? '<span class="rv-ok">✓ Pembeli disahkan</span>' : '<span class="rv-src">Testimoni melalui ' + esc(r.source_note || "WhatsApp") + "</span>") +
      '<small>' + DT.format(new Date(r.at)) + "</small></div>" +
    (opt.product && r.product_title ? '<div class="rv-prod">' + esc(r.product_title) + "</div>" : "") +
    '<p class="rv-body">' + esc(r.body).replace(/\n/g, "<br>") + "</p>" +
    (r.reply ? '<div class="rv-reply"><b>Balasan ' + (r.reply_role === "seller" ? "seller" : "IQ Pro Digital") + ":</b> " + esc(r.reply) + "</div>" : "") + "</article>";

  let dlg, current, opts;

  function ensure() {
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.className = "pd-dialog"; dlg.setAttribute("aria-label", "Butiran produk");
    dlg.innerHTML = '<button type="button" class="pd-close" aria-label="Tutup">✕</button><div class="pd-body"></div>';
    document.body.appendChild(dlg);
    dlg.addEventListener("close", () => { const f = dlg.querySelector(".pd-stage iframe"); if (f) f.remove(); });
    dlg.addEventListener("click", e => {
      if (e.target === dlg || e.target.closest(".pd-close")) { dlg.close(); return; }
      const a = e.target.closest("[data-pd-add]");
      if (a && !a.disabled) { opts.onAdd?.(current.id); a.disabled = true; a.textContent = "✓ Dalam troli"; const go = dlg.querySelector("[data-pd-cart]"); if (go) go.hidden = false; }
      if (e.target.closest("[data-pd-cart]")) { dlg.close(); opts.onCart?.(); }
      const t = e.target.closest("[data-media]"); if (t) showMedia(Number(t.dataset.media));
      if (e.target.closest("[data-pd-reviews]")) dlg.querySelector(".pd-reviews")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return dlg;
  }

  // ---------- media: gambar utama + galeri + video ----------
  let media = [];
  function buildMedia(p) {
    media = [];
    const main = imageUrl(p.image_path); if (main) media.push({ type: "img", src: main });
    (p.gallery || []).forEach(g => { const u = imageUrl(g); if (u) media.push({ type: "img", src: u }); });
    const yt = BD.ytId(p.video_url); if (yt) media.push({ type: "video", id: yt });
  }
  function showMedia(i) {
    const m = media[i], stage = dlg.querySelector(".pd-stage"); if (!m || !stage) return;
    dlg.querySelectorAll("[data-media]").forEach(b => b.classList.toggle("on", Number(b.dataset.media) === i));
    stage.classList.add("has-photo");
    if (m.type === "img") stage.innerHTML = '<img src="' + esc(m.src) + '" alt="' + esc(current.title) + '">';
    else stage.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + esc(m.id) + '?autoplay=1&rel=0" title="Video ' + esc(current.title) +
      '" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>';
  }
  const thumbs = () => media.length > 1 ? '<div class="pd-thumbs">' + media.map((m, i) => '<button type="button" data-media="' + i + '" class="' + (i ? "" : "on") + (m.type === "video" ? " is-video" : "") + '" aria-label="' + (m.type === "video" ? "Main video" : "Gambar " + (i + 1)) + '">' +
    (m.type === "img" ? '<img src="' + esc(m.src) + '" alt="">' : '<img src="https://i.ytimg.com/vi/' + esc(m.id) + '/mqdefault.jpg" alt=""><span>▶</span>') + "</button>").join("") + "</div>" : "";

  // ---------- ulasan ----------
  async function loadReviews(p) {
    const box = dlg.querySelector(".pd-reviews"); if (!box) return;
    let rows = [];
    if (ready) { const { data } = await sb.rpc("product_reviews", { p_product: p.id, p_limit: 20 }); rows = data || []; }
    if (current !== p) return;
    const n = rows.length, avg = n ? rows.reduce((s, r) => s + r.rating, 0) / n : 0;
    const top = dlg.querySelector(".pd-rating");
    if (top) top.innerHTML = n ? '<button type="button" data-pd-reviews>' + BD.stars(avg) + " <b>" + avg.toFixed(1) + "</b> · " + n + " ulasan</button>" : '<span class="muted">Belum ada ulasan</span>';
    box.innerHTML = '<h3>Ulasan pembeli' + (n ? " <span>" + BD.stars(avg) + " " + avg.toFixed(1) + " · " + n + " ulasan</span>" : "") + "</h3>" +
      (n ? '<div class="rv-list">' + rows.map(r => BD.reviewCard(r)).join("") + "</div>"
         : '<p class="muted" style="margin:0">Belum ada ulasan untuk produk ini. Pembeli boleh memberi ulasan di <b>Akaun saya</b> selepas pembelian.</p>');
  }

  async function bundleList(p, all) {
    const box = dlg.querySelector(".pd-bundle"); if (!box) return;
    let ids = [];
    if (ready) { const { data } = await sb.from("bundle_items").select("product_id").eq("bundle_id", p.id); ids = (data || []).map(r => r.product_id); }
    const names = ids.map(id => (all || []).find(x => x.id === id)?.title).filter(Boolean);
    box.innerHTML = names.length ? "<b>Kandungan pakej (" + names.length + " produk):</b><ul>" + names.map(n => "<li>" + esc(n) + "</li>").join("") + "</ul>" : "";
  }

  BD.showProduct = function (p, o = {}) {
    if (!p) return;
    current = p; opts = o; ensure(); buildMedia(p);
    const sale = onSale(p), g = GET[p.kind] || GET.download, tags = levelTags(p);
    const desc = esc(BD.pD(p) || "Tiada penerangan.").replace(/\n/g, "<br>");
    const first = media[0];
    const stage = first && first.type === "img" ? '<img src="' + esc(first.src) + '" alt="' + esc(BD.pT(p)) + '">'
      : first && first.type === "video" ? '<button type="button" class="pd-play" data-media="0"><img src="https://i.ytimg.com/vi/' + esc(first.id) + '/hqdefault.jpg" alt=""><span>▶</span></button>'
      : '<span class="pd-icon">' + iconSvg(p.icon) + "</span>";
    const hasVideo = media.some(m => m.type === "video");
    dlg.querySelector(".pd-body").innerHTML =
      '<div class="pd-media">' +
        '<div class="pd-art pd-stage' + (first ? " has-photo" : "") + '" style="--c:' + esc(p.color || "#9b7bff") + '">' + stage +
          (sale ? '<span class="pd-sale">Promosi ' + Math.round(100 - (p.sale_price_sen / p.price_sen) * 100) + "%</span>" : "") + "</div>" +
        thumbs() +
        (hasVideo || p.demo_url ? '<div class="pd-try">' +
          (hasVideo ? '<button type="button" class="pd-try-btn" data-media="' + media.findIndex(m => m.type === "video") + '">▶ Tonton video</button>' : "") +
          (p.demo_url ? '<a class="pd-try-btn demo" href="' + esc(p.demo_url) + '" target="_blank" rel="noopener noreferrer">🎮 Cuba demo percuma ↗</a>' : "") + "</div>" : "") +
      "</div>" +
      '<div class="pd-info">' +
        '<span class="pd-cat">' + esc(catOf(p)) + (p.subject ? " · " + esc(p.subject) : "") + "</span>" +
        "<h2>" + esc(BD.pT(p)) + "</h2>" +
        '<div class="pd-rating"></div>' +
        (tags.length ? '<div class="lvl-tags">' + tags.map(t => "<span>" + esc(t) + "</span>").join("") + "</div>" : "") +
        (o.seller ? '<p class="pd-seller">Dijual oleh <b>' + esc(o.seller) + "</b></p>" : "") +
        '<div class="pd-price"><b>' + rm(priceOf(p)) + "</b>" + (sale ? "<s>" + rm(p.price_sen) + "</s>" : "") +
          (sale && p.sale_ends_at ? '<small>Promosi tamat ' + new Date(p.sale_ends_at).toLocaleDateString("ms-MY", { day: "numeric", month: "short" }) + "</small>" : "") + "</div>" +
        '<div class="pd-desc">' + desc + "</div>" +
        '<div class="pd-get"><span>' + g[0] + "</span><div><b>Apa yang anda dapat: " + g[1] + "</b><p>" + g[2] + "</p></div></div>" +
        (p.kind === "bundle" ? '<div class="pd-bundle"></div>' : "") +
        '<div class="pd-actions"><button type="button" class="button primary" data-pd-add' + (o.inCart ? " disabled" : "") + ">" + (o.inCart ? "✓ Dalam troli" : '🛒 <span data-noi18n>Add to cart</span>') + "</button>" +
          (o.onCart ? '<button type="button" class="button secondary" data-pd-cart' + (o.inCart ? "" : " hidden") + ">Lihat troli →</button>" : "") + "</div>" +
      "</div>" +
      '<section class="pd-reviews"><h3>Ulasan pembeli</h3><p class="muted" style="margin:0">Memuatkan…</p></section>';
    if (!dlg.open) dlg.showModal();
    dlg.querySelector(".pd-body").scrollTop = 0;
    if (p.kind === "bundle") bundleList(p, o.all);
    loadReviews(p);
  };
})();
