// ---------- Admin: aduan pelanggan ----------
(() => {
  let rows = [], seg = "todo", openId = null;
  const live = c => ["open", "referred"].includes(c.status);
  // aduan dikira "belum selesai" (perlu tindakan) sehingga admin tekan "Aduan selesai" atau tutup aduan
  const todo = c => !["resolved", "closed"].includes(c.status);
  const MATCH = { todo, referred: c => c.status === "referred", answered: c => c.status === "answered", done: c => ["resolved", "closed"].includes(c.status), all: () => true };

  async function refreshCpBadge() {
    try { rows = await arpc("admin_complaints"); } catch { return; }
    const n = rows.filter(todo).length;
    $("#cpBadge").hidden = !n; $("#cpBadge").textContent = n; window.applyTaskBadges?.();
    $("#cpTodo").hidden = !n; $("#cpTodo").textContent = n;
  }
  window.refreshCpBadge = refreshCpBadge;

  function paint() {
    const q = $("#cpSearch").value.trim().toLowerCase();
    const list = rows.filter(MATCH[seg]).filter(c => !q || [c.ref_no, c.product_title, c.order_no, c.store_name, c.customer?.name, c.customer?.email].join(" ").toLowerCase().includes(q));
    $("#cpRows").innerHTML = list.length ? list.map(c => `<tr class="click${c.late ? " row-late" : ""}" data-cpa="${esc(c.id)}">
      <td><b>${esc(c.ref_no)}</b><div class="hint">${esc(c.order_no || "")}</div></td>
      <td>${esc(c.customer?.name || "—")}<div class="hint">${esc(c.customer?.email || "")}</div></td>
      <td>${esc(c.product_title)}<div class="hint">${c.store_name ? "Seller · " + esc(c.store_name) : "Produk IQ Pro Digital"}</div></td>
      <td>${esc(c.type_label)}</td>
      <td>${Aduan.pill(c)}${c.status === "referred" ? "<div>" + Aduan.due(c) + "</div>" : ""}</td>
      <td>${DATETIME.format(new Date(c.updated_at))}</td></tr>`).join("")
      : `<tr><td colspan="6" class="muted" style="text-align:center;padding:28px">${seg === "todo" ? "Tiada aduan yang perlu tindakan. 👍" : "Tiada aduan."}</td></tr>`;
  }

  // Tetapan: rujuk aduan produk seller kepada seller secara automatik
  const auto = $("#cpAuto");
  async function loadAuto() { try { const s = await arpc("admin_complaint_settings", {}); if (auto) auto.checked = !!s.auto_refer; } catch {} }
  if (auto) auto.addEventListener("change", async () => {
    try {
      const s = await arpc("admin_complaint_settings", { p_auto_refer: auto.checked }); auto.checked = !!s.auto_refer;
      toast(s.auto_refer ? "Aduan baharu bagi produk seller kini dirujuk kepada seller secara automatik (dengan e-mel)." : "Rujukan automatik dimatikan. Admin rujuk aduan kepada seller secara manual.", "good");
    } catch (err) { toast(err.message, "bad"); auto.checked = !auto.checked; }
  });
  loaders.complaints = async () => {
    $("#cpRows").innerHTML = '<tr><td colspan="6" class="muted">Memuatkan…</td></tr>';
    loadAuto();
    await refreshCpBadge(); paint();
    if (openId && $("#cpAdmin").open) openComplaint(openId);
  };

  function openComplaint(id) {
    const c = rows.find(x => x.id === id); if (!c) return; openId = id; window.markAlertsRead?.({ ref: id });
    $("#cpaTitle").textContent = "Aduan " + c.ref_no;
    const closed = c.status === "closed", finished = ["resolved", "closed"].includes(c.status);
    const acts = [
      c.seller_id && !finished && c.status !== "referred" ? `<button class="btn-sm solid" type="button" data-cpact="refer">Rujuk kepada seller</button>` : "",
      c.seller_id && c.status === "referred" && c.late ? `<button class="btn-sm" type="button" data-cpact="refer">Rujuk semula (tarikh akhir baharu)</button>` : "",
      !finished ? `<button class="btn-sm solid ok" type="button" data-cpact="resolve">✅ Aduan selesai</button>` : "",
      !closed ? `<button class="btn-sm" type="button" data-cpact="close">Tutup aduan</button>` : "",
      finished ? `<button class="btn-sm" type="button" data-cpact="reopen">Buka semula</button>` : "",
    ].join("");
    $("#cpaBody").innerHTML = `<div class="cp-head">${Aduan.pill(c)}<b>${esc(c.product_title)}</b><span class="muted">${esc(c.type_label)}</span>${Aduan.due(c)}</div>
      <div class="info-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;font-size:13.5px">
        <div><div class="hint">Pelanggan</div><b>${esc(c.customer?.name || "—")}</b><div class="hint">${esc(c.customer?.email || "")}</div></div>
        <div><div class="hint">Pesanan</div><b>${esc(c.order_no || "—")}</b><div class="hint">Dibuat ${DATETIME.format(new Date(c.created_at))}</div></div>
        <div><div class="hint">Pemilik produk</div><b>${c.store_name ? esc(c.store_name) : "IQ Pro Digital"}</b><div class="hint">${c.referred_at ? "Dirujuk " + DATETIME.format(new Date(c.referred_at)) : c.seller_id ? "Belum dirujuk" : "Admin uruskan terus"}</div></div>
      </div>
      <div class="cp-order" id="cpaOrder"><p class="muted" style="margin:0">Memuatkan pesanan…</p></div>
      ${c.resolution ? `<p class="cp-note" style="margin:0"><b>Penyelesaian:</b> ${esc(c.resolution)}</p>` : ""}
      ${Aduan.thread(c, "admin")}
      ${closed ? "" : `<form class="cp-reply" id="cpaReply"><label class="field"><span>Balasan admin</span><textarea name="body" required maxlength="3000" placeholder="Balasan kepada pelanggan, atau nota dalaman kepada seller…"></textarea></label>
        ${Aduan.shareFields(c)}
        <div class="row">${c.seller_id && c.referred_at ? `<label class="check" style="font-size:13px"><input type="checkbox" name="internal"> Nota dalaman kepada seller (pelanggan tidak nampak)</label>` : ""}<input type="file" name="files" accept="image/*,application/pdf" multiple aria-label="Lampiran"><button class="button primary" type="submit">Hantar balasan</button></div></form>`}
      <label class="field"><span>Nota tindakan <span class="hint">pilihan · dicatat bersama tindakan di bawah (cth: sebab tutup, cara diselesaikan)</span></span><input id="cpaNote" maxlength="300"></label>
      <div class="toolbar" style="flex-wrap:wrap;gap:8px">${acts}</div>
      ${c.seller_id && !c.referred_at && !finished ? `<p class="hint" style="margin:0">Produk ini milik seller. Rujuk kepada seller supaya mereka boleh membalas dan membetulkan masalah — tarikh akhir 2 hari bekerja dikira secara automatik.</p>` : ""}`;
    if (!$("#cpAdmin").open) $("#cpAdmin").showModal();
    const t = $("#cpaBody .cp-thread"); if (t) t.scrollTop = t.scrollHeight;
    loadOrderBox(c);
  }

  // Pesanan berkaitan dipaparkan terus dalam aduan
  async function loadOrderBox(c) {
    const box = $("#cpaOrder"); if (!box) return;
    const [{ data: o, error }, { data: lic }] = await Promise.all([
      sb.from("orders").select("*,order_items(product_id,title,price_sen,kind)").eq("id", c.order_id).single(),
      sb.from("licenses").select("id,license_key,status,product_id,products(title)").eq("order_id", c.order_id),
    ]);
    if (openId !== c.id || !$("#cpaOrder")) return;
    if (error || !o) { box.innerHTML = `<p class="flag" style="margin:0">Pesanan tidak dapat dimuatkan.</p>`; return; }
    const keys = (lic || []).filter(l => !l.product_id || l.product_id === c.product_id || l.products?.title === c.product_title);
    box.innerHTML = `<div class="cp-order-head"><b>Pesanan ${esc(o.order_no)}</b><span class="pill ${o.status}">${STATUS[o.status] || o.status}</span>
        <span class="muted">${o.paid_at ? "Dibayar " + DATETIME.format(new Date(o.paid_at)) : "Dibuat " + DATETIME.format(new Date(o.created_at))}</span>
        ${o.payment_ref ? `<span class="muted">Ruj. bayaran ${esc(o.payment_ref)}</span>` : ""}</div>
      <table class="atable"><tbody>${(o.order_items || []).map(i => `<tr class="${i.title === c.product_title ? "cp-hit" : ""}"><td>${esc(i.title)}${i.title === c.product_title ? ' <span class="pill pending">Diadukan</span>' : ""}</td><td>${KIND[i.kind] || i.kind || ""}</td><td class="num">${rm(i.price_sen)}</td></tr>`).join("")}
        <tr><td colspan="2"><b>Jumlah dibayar</b>${o.discount_sen ? ` <span class="hint">(diskaun ${rm(o.discount_sen)})</span>` : ""}</td><td class="num"><b>${rm(o.total_sen)}</b></td></tr></tbody></table>
      ${keys.length ? `<div class="cp-keys">${keys.map(l => `<span>License key: <code>${esc(l.license_key)}</code> <span class="pill ${l.status === "active" ? "paid" : "failed"}">${l.status === "active" ? "Aktif" : "Dibatalkan"}</span></span>`).join("")}</div>` : ""}
      <div class="toolbar" style="flex-wrap:wrap;gap:8px">
        ${["paid", "refunded"].includes(o.status) ? `<a class="btn-sm" href="resit.html?order=${esc(o.id)}" target="_blank" rel="noopener">Lihat resit</a>` : ""}
        <button class="btn-sm" type="button" data-cpfull="${esc(o.id)}">${o.status === "paid" ? "Urus pesanan · refund / reset license / hantar semula e-mel" : "Urus pesanan"}</button>
      </div>`;
  }
  window.openComplaintAdmin = async id => { if (!rows.some(c => c.id === id)) await refreshCpBadge(); paint(); openComplaint(id); };

  $("#cpSeg").addEventListener("click", e => { const b = e.target.closest("[data-cps]"); if (!b) return; seg = b.dataset.cps; $$("#cpSeg button").forEach(x => x.classList.toggle("active", x === b)); paint(); });
  $("#cpSearch").addEventListener("input", paint);
  $("#cpRows").addEventListener("click", e => { const r = e.target.closest("[data-cpa]"); if (r) openComplaint(r.dataset.cpa); });
  $("#cpAdmin").addEventListener("close", () => { openId = null; });
  // selepas urus pesanan (cth. refund), kemas kini kotak pesanan dalam aduan
  $("#orderDialog").addEventListener("close", () => { const c = rows.find(x => x.id === openId); if (c && $("#cpAdmin").open) loadOrderBox(c); });
  $("#cpaBody").addEventListener("submit", async e => {
    if (e.target.id !== "cpaReply") return;
    e.preventDefault(); const f = e.target, b = f.querySelector("[type=submit]"); b.disabled = true;
    try {
      const links = Aduan.readLinks(f), files = await Aduan.upload(f.files);
      await arpc("complaint_reply", { p_id: openId, p_body: f.body.value, p_files: files, p_internal: !!f.internal?.checked, p_links: links });
      toast(links.length ? "Balasan & pautan dihantar kepada pelanggan." : "Balasan dihantar.", "good"); await loaders.complaints();
    }
    catch (err) { toast(err.message, "bad"); b.disabled = false; }
  });
  $("#cpaBody").addEventListener("click", async e => {
    const o = e.target.closest("[data-cpfull]");
    if (o) { await openOrder(o.dataset.cpfull); return; }
    const a = e.target.closest("[data-cpact]"); if (!a) return;
    const act = a.dataset.cpact, note = $("#cpaNote").value.trim();
    if (act === "close" && !(await confirmBox("Tutup aduan ini? Pelanggan tidak boleh membalas lagi (mereka boleh buat aduan baharu).", "Tutup aduan"))) return;
    a.disabled = true;
    try {
      const id = openId, r = await arpc("admin_complaint_action", { p_id: id, p_action: act, p_note: note || null });
      let msg = r.message;
      if (act === "refer") { try { const m = await BD.api("complaint-notify", { id }); if (m.sent) msg += " E-mel makluman dihantar kepada seller."; } catch {} }
      toast(msg, "good"); $("#cpAdmin").close(); openId = null; await loaders.complaints(); window.refreshAdminTasks?.();
    }
    catch (err) { toast(err.message, "bad"); a.disabled = false; }
  });

  // muat lencana selepas admin log masuk
  const start = window.startAdminAlerts; let started = false;
  window.startAdminAlerts = id => { started = true; refreshCpBadge(); return start?.(id); };
  // jika log masuk selesai sebelum skrip ini dimuatkan, mulakan sekarang
  if (!$("#shell").hidden) BD.session().then(s => { if (s && !started) window.startAdminAlerts(s.user.id); });
})();
