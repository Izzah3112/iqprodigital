// ---------- Admin: ulasan & testimoni ----------
(() => {
  let rows = [], seg = "pending";
  const MATCH = { pending: r => r.status === "pending", approved: r => r.status === "approved", featured: r => r.status === "approved" && r.featured, hidden: r => r.status === "hidden", all: () => true };
  const ST = { pending: '<span class="pill pending">Menunggu</span>', approved: '<span class="pill paid">Dipaparkan</span>', hidden: '<span class="pill refunded">Disembunyikan</span>' };

  async function refreshRvBadge() {
    try { rows = await arpc("admin_reviews"); } catch { return; }
    const n = rows.filter(r => r.status === "pending").length;
    $("#rvBadge").hidden = !n; $("#rvBadge").textContent = n; window.applyTaskBadges?.();
    $("#rvTodo").hidden = !n; $("#rvTodo").textContent = n;
  }

  function paint() {
    const list = rows.filter(MATCH[seg]);
    $("#rvRows").innerHTML = list.length ? list.map(r => `<article class="rv-admin" data-rid="${esc(r.id)}">
      <div class="rv-admin-main">
        <div class="rv-head">${BD.stars(r.rating)}<b>${esc(r.name)}</b>${r.verified ? '<span class="rv-ok">✓ Pembeli disahkan</span>' : `<span class="rv-src">Testimoni melalui ${esc(r.source_note || "WhatsApp")}</span>`}
          ${ST[r.status] || ""}${r.featured && r.status === "approved" ? '<span class="pill approved">⭐ Homepage</span>' : ""}<small>${DATETIME.format(new Date(r.at))}</small></div>
        <div class="hint">${r.product_title ? esc(r.product_title) + (r.store_name ? " · Seller " + esc(r.store_name) : " · IQ Pro Digital") : "Testimoni umum"}${r.email ? " · " + esc(r.email) : ""}</div>
        <p class="rv-body">${esc(r.body).replace(/\n/g, "<br>")}</p>
        ${r.reply ? `<div class="rv-reply"><b>Balasan ${r.reply_role === "seller" ? "seller" : "admin"}:</b> ${esc(r.reply)}</div>` : ""}
        <form class="rv-reply-form" hidden><input name="reply" maxlength="600" placeholder="Tulis balasan awam…" value="${esc(r.reply || "")}"><button class="btn-sm solid" type="submit">Simpan balasan</button></form>
      </div>
      <div class="rv-admin-acts">
        ${r.status !== "approved" ? `<button class="btn-sm solid" type="button" data-rva="approve">Luluskan</button>` : ""}
        ${r.status === "approved" ? (r.featured ? `<button class="btn-sm" type="button" data-rva="unfeature">Buang dari homepage</button>` : `<button class="btn-sm" type="button" data-rva="feature">⭐ Pilih untuk homepage</button>`) : ""}
        <button class="btn-sm" type="button" data-rvreply>${r.reply ? "Edit balasan" : "Balas"}</button>
        ${r.status !== "hidden" ? `<button class="btn-sm" type="button" data-rva="hide">Sembunyikan</button>` : ""}
        <button class="link-btn danger" type="button" data-rva="delete">Padam</button>
      </div></article>`).join("")
      : `<div class="empty-box">${seg === "pending" ? "Tiada ulasan yang menunggu kelulusan. 👍" : "Tiada ulasan dalam senarai ini."}</div>`;
  }

  loaders.reviews = async () => { $("#rvRows").innerHTML = '<div class="empty-box">Memuatkan…</div>'; await refreshRvBadge(); paint(); };

  $("#rvSeg").addEventListener("click", e => { const b = e.target.closest("[data-rvs]"); if (!b) return; seg = b.dataset.rvs; $$("#rvSeg button").forEach(x => x.classList.toggle("active", x === b)); paint(); });
  $("#rvRows").addEventListener("click", async e => {
    const card = e.target.closest("[data-rid]"); if (!card) return;
    if (e.target.closest("[data-rvreply]")) { const f = card.querySelector(".rv-reply-form"); f.hidden = !f.hidden; if (!f.hidden) f.reply.focus(); return; }
    const a = e.target.closest("[data-rva]"); if (!a) return;
    if (a.dataset.rva === "delete" && !(await confirmBox("Padam ulasan ini secara kekal?", "Padam"))) return;
    a.disabled = true;
    try { const r = await arpc("admin_review_action", { p_id: card.dataset.rid, p_action: a.dataset.rva, p_reply: null }); toast(r.message, "good"); await loaders.reviews(); }
    catch (err) { fail(err); a.disabled = false; }
  });
  $("#rvRows").addEventListener("submit", async e => {
    e.preventDefault(); const f = e.target, card = f.closest("[data-rid]");
    try { const r = await arpc("admin_review_action", { p_id: card.dataset.rid, p_action: "reply", p_reply: f.reply.value }); toast(r.message, "good"); await loaders.reviews(); }
    catch (err) { fail(err); }
  });

  // Testimoni luar (dengan izin pelanggan)
  $("#rvAddBtn").addEventListener("click", async () => {
    const f = $("#rvAddForm"); f.reset();
    const { data } = await sb.from("products").select("id,title").eq("active", true).order("title");
    f.product.innerHTML = '<option value="">— Umum (tiada produk tertentu) —</option>' + (data || []).map(p => `<option value="${esc(p.id)}">${esc(p.title)}</option>`).join("");
    $("#rvAdd").showModal();
  });
  $("#rvAddForm").addEventListener("submit", async e => {
    e.preventDefault(); const f = e.target, b = f.querySelector("[type=submit]"); b.disabled = true;
    try {
      const r = await arpc("admin_testimonial_add", { p_name: f.cname.value, p_body: f.body.value, p_rating: Number(f.querySelector("[name=rating]:checked").value), p_product: f.product.value || null, p_source: f.source.value });
      $("#rvAdd").close(); toast(r.message, "good"); seg = "featured"; $$("#rvSeg button").forEach(x => x.classList.toggle("active", x.dataset.rvs === "featured")); await loaders.reviews();
    } catch (err) { fail(err); }
    b.disabled = false;
  });

  // lencana selepas log masuk (sama seperti aduan)
  const start = window.startAdminAlerts; let started = false;
  window.startAdminAlerts = id => { started = true; refreshRvBadge(); return start?.(id); };
  if (!$("#shell").hidden) BD.session().then(s => { if (s && !started) refreshRvBadge(); });
})();
