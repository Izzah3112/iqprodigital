// IQ Pro Digital — Admin: aktiviti affiliate & seller (aktif / kurang aktif / tidak aktif) + buang yang tidak aktif
(() => {
  const DT = new Intl.DateTimeFormat("ms-MY", { day: "numeric", month: "short", year: "numeric" });
  const d = x => (x ? DT.format(new Date(x)) : "—");
  const ago = x => { if (!x) return "tiada rekod"; const n = Math.floor((Date.now() - new Date(x)) / 864e5); return n <= 0 ? "hari ini" : n + " hari lalu"; };
  const LBL = { active: ["🟢 Aktif", "paid"], low: ["🟡 Kurang aktif", "pending"], inactive: ["🔴 Tidak aktif", "failed"], pending: ["⏳ Pending", "pending"], suspended: ["⛔ Digantung", "failed"], rejected: ["✕ Ditolak", "failed"] };
  let data = null, kind = "affiliates", filt = "", inited = false;

  // Affiliate tiada status "digantung" — affiliate yang ada rekod kewangan & dibuang dipaparkan sebagai "Dibuang"
  const lbl = k => (kind === "affiliates" && k === "suspended" ? ["🗑 Dibuang", "failed"] : LBL[k]);
  function render() {
    if (!data) return;
    const all = data[kind] || [], days = data.days;
    const cnt = k => all.filter(r => r.activity === k).length;
    $("#actSum").innerHTML = [["active", "Aktif"], ["low", "Kurang aktif"], ["inactive", "Tidak aktif"], ["suspended", kind === "affiliates" ? "Dibuang" : "Digantung"]]
      .map(([k, t]) => `<div class="act-box ${k}"><b>${cnt(k)}</b><span>${t}</span></div>`).join("");
    $("#actHint").innerHTML = kind === "affiliates"
      ? `<b>Affiliate</b> kekal aktif sepanjang keahlian 1 tahun. <b>Aktif</b> = ada jualan dalam ${days} hari · <b>Kurang aktif</b> = keahlian masih aktif tetapi tiada jualan · <b>Tidak aktif</b> = keahlian sudah tamat (boleh dibuang).`
      : `<b>Tidak aktif</b> = tiada jualan <b>dan</b> tiada log masuk selama <b>6 bulan berturut-turut</b> — sistem menanda secara automatik, memaparkannya dalam Tugasan dan menghantar e-mel kepada admin. <b>Aktif</b> = ada jualan dalam ${days} hari · <b>Kurang aktif</b> = tiada jualan tetapi masih log masuk.`;
    const list = all.filter(r => !filt || r.activity === filt);
    $("#actHead").innerHTML = `<tr><th><input type="checkbox" id="actAll" aria-label="Pilih semua"></th><th>${kind === "affiliates" ? "Affiliate" : "Kedai"}</th><th>Status</th><th>Log masuk terakhir</th><th>Jualan terakhir</th><th class="num">Jualan ${days} hari</th>${kind === "sellers" ? '<th class="num">Produk live</th>' : "<th>Keahlian</th>"}<th class="num">Baki</th><th></th></tr>`;
    $("#actRows").innerHTML = list.length ? list.map(r => {
      const [lb, cls] = lbl(r.activity) || [r.activity, ""];
      const canRemove = ["inactive", "rejected", "pending"].concat(kind === "sellers" ? ["suspended"] : []).includes(r.activity) && !(r.balance_sen > 0);
      return `<tr><td>${canRemove ? `<input type="checkbox" data-act-id="${r.id}">` : ""}</td>
        <td><b>${esc(r.name || "")}</b><br><small class="muted">${esc(r.code || "")}${r.code ? " · " : ""}${esc(r.email || "")}</small></td>
        <td><span class="pill ${cls}">${lb}</span></td>
        <td>${d(r.last_login)}<br><small class="muted">${ago(r.last_login)}</small></td>
        <td>${d(r.last_sale)}<br><small class="muted">${r.last_sale ? ago(r.last_sale) : "belum ada jualan"}</small></td>
        <td class="num">${r.sales_n || 0} · ${rm(r.sales_sen || 0)}</td>
        ${kind === "sellers" ? `<td class="num">${r.products_live || 0}</td>` : `<td>${r.membership_expires_at ? (new Date(r.membership_expires_at) > new Date() ? "aktif hingga " : "tamat ") + d(r.membership_expires_at) : "—"}</td>`}
        <td class="num">${r.balance_sen > 0 ? `<b title="Bayar baki dahulu sebelum buang">${rm(r.balance_sen)}</b>` : "—"}</td>
        <td>${canRemove ? `<button class="btn-sm danger" type="button" data-act-rm="${r.id}">${r.has_history && kind === "sellers" ? "Gantung" : "Buang"}</button>` : r.balance_sen > 0 ? '<small class="muted">ada baki</small>' : ""}</td></tr>`;
    }).join("") : `<tr><td colspan="9" class="empty">Tiada rekod.</td></tr>`;
    syncSel();
  }
  const syncSel = () => { const n = $$("[data-act-id]:checked").length; $("#actRemoveSel").disabled = !n; $("#actRemoveSel").textContent = n ? (kind === "sellers" ? `Buang / gantung ${n} yang dipilih` : `Buang ${n} yang dipilih`) : "Buang yang dipilih"; };

  async function remove(ids) {
    const rows = (data[kind] || []).filter(r => ids.includes(r.id));
    const del = rows.filter(r => !r.has_history).length, sus = rows.length - del;
    const what = kind === "affiliates" ? "affiliate" : "seller";
    const ok = await BD.confirmBox(`Buang ${rows.length} ${what}?`,
      `<ul style="margin:0 0 8px;padding-left:20px">${rows.slice(0, 8).map(r => `<li>${esc(r.name)}${r.has_history ? (kind === "sellers" ? " <small>(digantung)</small>" : " <small>(rekod disimpan)</small>") : ""}</li>`).join("")}${rows.length > 8 ? `<li>… dan ${rows.length - 8} lagi</li>` : ""}</ul>
       ${del ? `<p style="margin:0 0 6px">🗑 <b>${del}</b> tiada rekod kewangan — akan <b>dipadam</b>. Pengguna kekal sebagai pelanggan biasa dan boleh mendaftar semula.</p>` : ""}
       ${sus ? `<p style="margin:0">⛔ <b>${sus}</b> ada rekod jualan / komisen — ${kind === "sellers" ? "akan <b>digantung</b> sahaja (rekod disimpan untuk audit &amp; cukai), dan produknya disembunyikan" : "akan <b>dibuang</b> dari senarai aktif tetapi rekod komisen &amp; bayaran disimpan untuk audit &amp; cukai, dan kod referral tidak boleh digunakan lagi"}.</p>` : ""}`,
      "Teruskan", true);
    if (!ok) return;
    let done = 0;
    for (const r of rows) {
      try { await arpc("admin_remove_member", { p_kind: kind === "affiliates" ? "affiliate" : "seller", p_id: r.id, p_reason: "Tidak aktif" }); done++; }
      catch (err) { toast(r.name + ": " + err.message, "bad"); }
    }
    if (done) toast(done + " " + what + " diproses.", "good");
    load();
  }

  async function load() {
    try { data = await arpc("admin_member_activity", { p_days: +$("#actDays").value || 180 }); render(); }
    catch (err) { fail(err); }
  }
  function init() {
    if (inited) return; inited = true;
    $("#actKind").addEventListener("click", e => { const b = e.target.closest("[data-k]"); if (!b) return; kind = b.dataset.k; $$("#actKind [data-k]").forEach(x => x.classList.toggle("active", x === b)); render(); });
    $("#actFilter").addEventListener("click", e => { const b = e.target.closest("[data-f]"); if (!b) return; filt = b.dataset.f; $$("#actFilter [data-f]").forEach(x => x.classList.toggle("active", x === b)); render(); });
    $("#actDays").addEventListener("change", load);
    $("#actSum").addEventListener("click", e => { const b = e.target.closest(".act-box"); if (!b) return; const k = [...b.classList].find(c => LBL[c]); const btn = $(`#actFilter [data-f="${k}"]`); btn ? btn.click() : null; });
    $("#actRows").addEventListener("click", e => { const b = e.target.closest("[data-act-rm]"); if (b) remove([b.dataset.actRm]); });
    document.addEventListener("change", e => {
      if (e.target.id === "actAll") $$("[data-act-id]").forEach(c => (c.checked = e.target.checked));
      if (e.target.id === "actAll" || e.target.matches("[data-act-id]")) syncSel();
    });
    $("#actRemoveSel").addEventListener("click", () => remove($$("[data-act-id]:checked").map(c => c.dataset.actId)));
  }
  loaders.activity = () => { init(); load(); };
})();
