// IQ Pro Digital — Dashboard affiliate: KPI jualan bulanan, bonus & affiliate jemputan
(() => {
  const { esc, rm, $ } = BD;
  const MON = new Intl.DateTimeFormat("ms-MY", { month: "long", year: "numeric" });
  const DT = new Intl.DateTimeFormat("ms-MY", { day: "numeric", month: "short", year: "numeric" });
  const monthName = p => MON.format(new Date(p + "-01T00:00:00"));
  const inviteUrl = code => { const u = new URL("affiliate.html", location.href); u.searchParams.set("ref", code); return u.href; };

  window.renderAffKpi = async code => {
    const box = $("#affKpi"); if (!box) return;
    let d;
    try { const { data, error } = await BD.sb.rpc("my_kpi"); if (error) throw error; d = data; } catch { box.hidden = true; return; }
    const k = d.current;
    if (!k || !k.enabled) { box.hidden = true; return; }
    const tiers = (k.tiers || []).slice().sort((a, b) => a.min_sen - b.min_sen);
    const top = tiers.length ? tiers[tiers.length - 1].min_sen : 1;
    const pctBar = Math.min(100, Math.round(k.total_sen / top * 100));
    const msg = k.next_min_sen
      ? `Tinggal <b>${rm(k.next_min_sen - k.total_sen)}</b> lagi untuk bonus <b>${(tiers.find(t => t.min_sen === k.next_min_sen) || {}).pct}%</b> 🎯`
      : `🎉 Tahniah! Anda mencapai peringkat tertinggi — bonus <b>${k.pct}%</b>.`;
    const pv = d.previous;
    const inv = d.invited || [];
    box.innerHTML = `<h2>🎯 KPI jualan — ${esc(monthName(k.period))}</h2>
      <div class="kpi-now"><div><span class="muted">Jualan bulan ini</span><b>${rm(k.total_sen)}</b>${k.count_membership && k.membership_sen ? `<small>termasuk ${rm(k.membership_sen)} yuran affiliate jemputan</small>` : ""}</div>
        <div><span class="muted">Anggaran bonus</span><b class="${k.bonus_sen ? "good" : ""}">${rm(k.bonus_sen)}</b><small>${k.pct ? k.pct + "% daripada jualan" : "belum capai sasaran"}</small></div></div>
      <div class="kpi-track"><i style="width:${pctBar}%"></i>${tiers.map(t => `<span class="kpi-mark${k.total_sen >= t.min_sen ? " hit" : ""}" style="left:${Math.round(t.min_sen / top * 100)}%"><em>${rm(t.min_sen).replace(".00", "")}<br>${t.pct}%</em></span>`).join("")}</div>
      <p style="margin:34px 0 6px">${msg}</p>
      <p class="hint" style="margin:0">Dikira daripada pesanan berbayar yang menggunakan kod anda dalam bulan ini (pesanan refund tidak dikira)${k.count_membership ? ", termasuk yuran keahlian affiliate yang anda jemput" : ""}. Jualan affiliate lain — termasuk affiliate jemputan anda — tidak dikira. Bonus diluluskan admin selepas bulan tamat dan dibayar bersama payout.</p>
      ${pv && pv.total_sen ? `<p class="kpi-prev">Bulan lepas (${esc(monthName(pv.period))}): jualan <b>${rm(pv.total_sen)}</b> · ${pv.pct ? `bonus ${pv.pct}% = <b>${rm(pv.bonus_sen)}</b>` : "tidak capai sasaran"}</p>` : ""}
      <div id="kpiHistory" class="kpi-history" hidden></div>
      <div class="kpi-invite">
        <h3>👥 Jemput rakan jadi affiliate</h3>
        <p class="hint" style="margin:0 0 8px">Rakan yang mendaftar melalui pautan ini direkod sebagai affiliate jemputan anda. Setiap kali mereka membeli produk menggunakan kod anda, jualan itu masuk ke KPI anda.</p>
        <div class="copy-row"><input id="inviteLink" readonly value="${esc(inviteUrl(code))}" aria-label="Pautan jemputan affiliate"><button class="btn-sm solid" type="button" data-copy-from="inviteLink">Salin pautan</button></div>
        ${inv.length ? `<ul class="inv-list">${inv.map(i => `<li><span>👤 ${esc(i.name)}</span><small>sertai ${i.joined ? DT.format(new Date(i.joined)) : "—"}</small><em class="${i.member ? "ok" : ""}">${i.member ? "Ahli aktif" : "Belum aktif"}</em></li>`).join("")}</ul>` : `<p class="muted" style="margin:8px 0 0">Belum ada affiliate jemputan.</p>`}
        ${d.invited_by ? `<p class="hint" style="margin:8px 0 0">Anda dijemput oleh <b>${esc(d.invited_by)}</b>.</p>` : ""}
      </div>`;
    box.hidden = false;
    renderKpiHistory();
  };

  // Sejarah KPI & keuntungan 12 bulan
  const ST = {
    running: ["Sedang berjalan", "run"], approved: ["Bonus diluluskan", "ok"], paid: ["Bonus dibayar", "ok"],
    pending: ["Menunggu kelulusan", "wait"], none: ["Tak capai sasaran", "no"],
  };
  const SHORT = new Intl.DateTimeFormat("ms-MY", { month: "short", year: "numeric" });
  async function renderKpiHistory() {
    const el = $("#kpiHistory"); if (!el) return;
    let h;
    try { const { data, error } = await BD.sb.rpc("my_kpi_history"); if (error) throw error; h = data; } catch { el.hidden = true; return; }
    const rows = h.months || []; if (!rows.length) { el.hidden = true; return; }
    const bonusCell = r => {
      if (r.status === "approved" || r.status === "paid") return `<b>${rm(r.bonus_sen)}</b> <small>(${r.pct}%)</small>`;
      if (r.status === "pending") return `<span class="muted">${rm(r.bonus_est_sen)} <small>(${r.pct}%)</small></span>`;
      if (r.status === "running" && r.bonus_est_sen) return `<span class="muted">anggaran ${rm(r.bonus_est_sen)}</span>`;
      return '<span class="muted">—</span>';
    };
    el.innerHTML = `<h3>📊 Sejarah KPI &amp; keuntungan — 12 bulan</h3>
      <div class="kh-sum"><div><span class="muted">Jumlah keuntungan</span><b class="good">${rm(h.total_earn_sen)}</b></div><div><span class="muted">Jumlah jualan</span><b>${rm(h.total_sales_sen)}</b></div></div>
      <div class="kh-wrap"><table class="kh-table"><thead><tr><th>Bulan</th><th>Jualan</th><th>Komisen</th><th>Bonus KPI</th><th>Keuntungan</th><th>Status</th></tr></thead><tbody>
      ${rows.map(r => `<tr class="${r.status === "running" ? "cur" : ""}">
        <td class="kh-m" data-l="Bulan"><span><b>${esc(SHORT.format(new Date(r.period + "-01T00:00:00")))}</b></span></td>
        <td data-l="Jualan"><span>${rm(r.sales_sen)}</span></td>
        <td data-l="Komisen"><span>${rm(r.commission_sen)}</span></td>
        <td data-l="Bonus KPI"><span>${bonusCell(r)}</span></td>
        <td data-l="Keuntungan"><span><b class="good">${rm(r.earn_sen)}</b></span></td>
        <td class="kh-s" data-l="Status"><span><em class="kh-st ${ST[r.status][1]}">${ST[r.status][0]}</em></span></td></tr>`).join("")}
      </tbody></table></div>
      <p class="hint" style="margin:8px 0 0">Keuntungan = komisen jualan + bonus KPI. Komisen dikira daripada pesanan yang dibayar dalam bulan itu (pesanan refund tidak dikira). Bonus dimasukkan dalam keuntungan selepas diluluskan admin.</p>`;
    el.hidden = false;
  }
})();
