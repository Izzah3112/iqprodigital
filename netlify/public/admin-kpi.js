// IQ Pro Digital — Admin: KPI jualan bulanan affiliate & bonus
(() => {
  const MON = new Intl.DateTimeFormat("ms-MY", { month: "long", year: "numeric" });
  const myt = () => new Date(Date.now() + 8 * 3600e3);
  const ym = d => d.toISOString().slice(0, 7);
  const thisMonth = () => ym(myt());
  const lastMonth = () => { const d = myt(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return ym(d); };
  let data = null, inited = false;

  function tierRow(t = {}) {
    return `<div class="kpi-tier"><label class="field"><span>Sasaran jualan (RM)</span><input type="number" min="1" step="1" data-t="min" value="${t.min_sen ? t.min_sen / 100 : ""}" required></label>
      <label class="field"><span>Bonus (%)</span><input type="number" min="1" max="50" step="1" data-t="pct" value="${t.pct || ""}" required></label>
      <button class="btn-sm danger" type="button" data-tier-del aria-label="Buang peringkat">✕</button></div>`;
  }
  function fillSettings(st) {
    const f = $("#kpiSetForm");
    f.kpi_enabled.checked = st.kpi_enabled !== false;
    f.kpi_count_membership.checked = !!st.kpi_count_membership;
    $("#kpiTiers").innerHTML = (st.kpi_tiers || []).map(tierRow).join("");
  }
  function render() {
    const p = data.period, cur = p >= thisMonth(), cm = data.settings.kpi_count_membership;
    $("#kpiHint").innerHTML = cur
      ? `Bulan <b>${esc(MON.format(new Date(p + "-01T00:00:00")))}</b> belum tamat — angka masih berubah. Bonus boleh diluluskan mulai 1 haribulan seterusnya.`
      : `Bonus untuk <b>${esc(MON.format(new Date(p + "-01T00:00:00")))}</b>. Bonus yang diluluskan masuk ke baki affiliate dan dibayar bersama payout seterusnya.`;
    $("#kpiApprove").disabled = cur;
    const rows = data.rows || [];
    $("#kpiRows").innerHTML = rows.length ? rows.map(r => {
      const done = r.bonus && r.bonus.status === "approved", can = !cur && !done && r.bonus_sen > 0;
      return `<tr><td>${can ? `<input type="checkbox" data-kpi-id="${r.affiliate_id}" checked>` : ""}</td>
        <td><b>${esc(r.name)}</b><br><small class="muted">${esc(r.code || "")}${r.invited_count ? ` · ${r.invited_count} jemputan` : ""}</small></td>
        <td class="num">${rm(r.sales_sen)}</td><td class="num">${cm ? rm(r.membership_sen) : '<small class="muted">tidak dikira</small>'}</td>
        <td class="num"><b>${rm(r.total_sen)}</b></td><td>${r.pct ? r.pct + "%" : '<small class="muted">belum capai</small>'}</td>
        <td class="num">${done ? `<b>${rm(r.bonus.amount_sen)}</b>` : r.bonus_sen ? rm(r.bonus_sen) : "—"}</td>
        <td>${done ? '<span class="pill paid">Diluluskan</span>' : r.bonus_sen ? (cur ? '<span class="pill">Anggaran</span>' : '<span class="pill pending">Belum diluluskan</span>') : '<span class="pill">Tiada bonus</span>'}</td></tr>`;
    }).join("") : `<tr><td colspan="8" class="empty">Tiada jualan affiliate untuk bulan ini.</td></tr>`;
    $("#kpiAll").checked = true;
  }
  async function load() {
    try { data = await arpc("admin_kpi_month", { p_period: $("#kpiMonth").value || lastMonth() }); fillSettings(data.settings); render(); }
    catch (err) { fail(err); }
  }
  function init() {
    if (inited) return; inited = true;
    $("#kpiMonth").value = lastMonth(); $("#kpiMonth").max = thisMonth();
    $("#kpiMonth").addEventListener("change", load);
    $("#kpiAddTier").addEventListener("click", () => { if ($$("#kpiTiers .kpi-tier").length < 5) $("#kpiTiers").insertAdjacentHTML("beforeend", tierRow()); });
    $("#kpiTiers").addEventListener("click", e => { if (e.target.closest("[data-tier-del]") && $$("#kpiTiers .kpi-tier").length > 1) e.target.closest(".kpi-tier").remove(); });
    $("#kpiAll").addEventListener("change", e => $$("[data-kpi-id]").forEach(c => (c.checked = e.target.checked)));
    $("#kpiSetForm").kpi_count_membership.addEventListener("change", async e => {
      if (e.target.checked && !(await BD.confirmBox("Kira yuran keahlian dalam KPI?", "<p style='margin:0'>Bonus affiliate akan sebahagiannya datang daripada <b>yuran orang yang mereka rekrut</b>. Ini ialah ciri skim piramid di bawah Akta 500 dan boleh menyebabkan tindakan KPDN.</p><p style='margin:8px 0 0'>Teruskan hanya selepas anda mendapat pengesahan KPDN / peguam.</p>", "Saya faham, hidupkan", true))) e.target.checked = false;
    });
    $("#kpiSetForm").addEventListener("submit", async e => {
      e.preventDefault(); const f = e.target;
      const tiers = $$("#kpiTiers .kpi-tier").map(r => ({ min_sen: Math.round(parseFloat(r.querySelector('[data-t="min"]').value) * 100), pct: parseInt(r.querySelector('[data-t="pct"]').value, 10) }));
      try { const r = await arpc("admin_kpi_settings", { p_enabled: f.kpi_enabled.checked, p_tiers: tiers, p_count_membership: f.kpi_count_membership.checked }); toast(r.message, "good"); load(); }
      catch (err) { fail(err); }
    });
    $("#kpiApprove").addEventListener("click", async () => {
      const ids = $$("[data-kpi-id]:checked").map(c => c.dataset.kpiId);
      if (!ids.length) return toast("Tiada bonus dipilih.", "bad");
      const total = (data.rows || []).filter(r => ids.includes(r.affiliate_id)).reduce((s, r) => s + r.bonus_sen, 0);
      if (!(await BD.confirmBox("Luluskan bonus KPI?", `<p style='margin:0'>${ids.length} affiliate · jumlah <b>${rm(total)}</b>. Bonus akan masuk ke baki komisen diluluskan dan dibayar bersama payout seterusnya.</p>`, "Luluskan", false))) return;
      try { const r = await arpc("admin_kpi_approve", { p_period: data.period, p_ids: ids }); toast(r.message, "good"); load(); }
      catch (err) { fail(err); }
    });
  }
  window.loadKpi = () => { init(); load(); };
})();
