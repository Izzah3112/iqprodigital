// IQ Pro Digital — "Tambah produk ke akses anda" untuk affiliate (halaman Akaun & dashboard Affiliate)
// Produk kedai yang ditambah selepas bayaran keahlian + produk seller → boleh dibeli terus ke troli.
(() => {
  const box = document.getElementById("affAddons");
  if (!box || !BD.ready) return;
  const { esc, rm, iconSvg, imageUrl, priceOf, cart, toast } = BD;
  const DATE = new Intl.DateTimeFormat("ms-MY", { day: "numeric", month: "short", year: "numeric" });

  async function load() {
    const s = await BD.session(); if (!s) { box.hidden = true; return; }
    const { data: d, error } = await BD.sb.rpc("affiliate_addon_products");
    if (error || !d || !d.is_affiliate) { box.hidden = true; return; }
    const inCart = new Set(cart.get().map(i => i.id));
    const list = d.products || [], disc = d.member_discount_pct || 0;
    const neu = list.filter(p => p.reason === "new").length, sel = list.length - neu;
    box.innerHTML = '<div class="head-row"><div><h2>Tambah produk ke akses anda</h2><p class="muted" style="margin:0">' +
      (d.active ? "Keahlian anda merangkumi " + d.access_count + " produk IQ Pro Digital yang sedia ada pada " + DATE.format(new Date(d.access_cutoff)) + ". " : "Keahlian anda tidak aktif — produk keahlian tidak boleh diakses. ") +
      "Produk di bawah belum ada dalam akaun anda — beli satu-satu jika perlu." +
      (disc ? ' <b class="member-price">Anda dapat diskaun ahli ' + disc + "% secara automatik semasa checkout.</b>" : "") + "</p></div>" +
      '<a class="btn-sm solid" href="index.html#checkout" id="addonCheckout"' + (inCart.size ? "" : " hidden") + ">Bayar troli (" + inCart.size + ") →</a></div>" +
      (list.length ? '<div class="addon-tabs seg"><button class="active" data-f="all">Semua (' + list.length + ')</button><button data-f="new">Baharu (' + neu + ')</button><button data-f="seller">Produk seller (' + sel + ")</button></div>" +
        '<div class="addon-list">' + list.map(p => {
          const img = imageUrl(p.image_path), here = inCart.has(p.id);
          const tag = p.reason === "new" ? '<span class="pill pending">Baharu · ' + DATE.format(new Date(p.created_at)) + "</span>" : '<span class="pill approved">Seller: ' + esc(p.seller_name) + "</span>";
          return '<div class="addon" data-kind="' + p.reason + '"><div class="lib-thumb" style="--c:' + esc(p.color) + '">' + (img ? BD.photoHtml(img, p.title) : iconSvg(p.icon)) + "</div>" +
            "<div><h3>" + esc(p.title) + "</h3>" + tag + (p.aff_open && p.reason === "seller" ? ' <span class="pill paid">anda boleh promosi · ' + p.aff_rate_pct + "%</span>" : "") +
            '<div class="muted" style="margin-top:4px">' + (disc ? '<b class="member-price">' + rm(Math.round(priceOf(p) * (100 - disc) / 100)) + "</b> harga ahli <s>" + rm(priceOf(p)) + "</s>"
              : rm(priceOf(p)) + (BD.onSale(p) ? ' <s class="muted">' + rm(p.price_sen) + "</s>" : "")) + "</div></div>" +
            '<button class="btn-sm' + (here ? "" : " solid") + '" type="button" data-addon="' + esc(p.id) + '"' + (here ? " disabled" : "") + ">" + (here ? "✓ Dalam troli" : "+ Tambah") + "</button></div>";
        }).join("") + "</div>" +
        '<p class="hint" style="margin:12px 0 0">Semasa checkout guna kod anda sendiri atau kod kedai. Pembelian sendiri tidak memberi komisen. ' +
        (disc ? "Diskaun ahli tidak boleh digabung dengan kod diskaun lain — yang lebih jimat digunakan. " : "") +
        (d.active ? "Produk IQ Pro Digital baharu juga dimasukkan secara automatik bila anda renew keahlian." : "") + "</p>"
      : '<div class="empty-box">Anda sudah mempunyai semua produk yang ada sekarang. 🎉</div>');
    box.hidden = false;
    box.onclick = e => {
      const f = e.target.closest("[data-f]");
      if (f) { box.querySelectorAll("[data-f]").forEach(x => x.classList.toggle("active", x === f));
        box.querySelectorAll(".addon").forEach(r => (r.hidden = f.dataset.f !== "all" && r.dataset.kind !== f.dataset.f)); return; }
      const b = e.target.closest("[data-addon]"); if (!b) return;
      const p = list.find(x => x.id === b.dataset.addon), items = cart.get();
      if (!items.some(i => i.id === p.id)) { items.push({ id: p.id, title: p.title, price_sen: priceOf(p) }); cart.set(items); }
      b.textContent = "✓ Dalam troli"; b.disabled = true; b.classList.remove("solid");
      const c = document.getElementById("addonCheckout"); c.hidden = false; c.textContent = "Bayar troli (" + items.length + ") →";
      toast(p.title + " ditambah ke troli.", "good");
    };
  }
  load();
})();
