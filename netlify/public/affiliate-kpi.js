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
      ${(d.bonuses || []).length ? `<details class="kpi-hist"><summary>Sejarah bonus KPI (${d.bonuses.length})</summary><ul>${d.bonuses.map(b => `<li><span>${esc(monthName(b.period))}</span><span>${b.pct}% × ${rm(b.total_sen)}</span><b>${rm(b.amount_sen)}</b></li>`).join("")}</ul></details>` : ""}
      <div class="kpi-invite">
        <h3>👥 Jemput rakan jadi affiliate</h3>
        <p class="hint" style="margin:0 0 8px">Rakan yang mendaftar melalui pautan ini direkod sebagai affiliate jemputan anda. Setiap kali mereka membeli produk menggunakan kod anda, jualan itu masuk ke KPI anda.</p>
        <div class="copy-row"><input id="inviteLink" readonly value="${esc(inviteUrl(code))}" aria-label="Pautan jemputan affiliate"><button class="btn-sm solid" type="button" data-copy-from="inviteLink">Salin pautan</button></div>
        ${inv.length ? `<ul class="inv-list">${inv.map(i => `<li><span>👤 ${esc(i.name)}</span><small>sertai ${i.joined ? DT.format(new Date(i.joined)) : "—"}</small><em class="${i.member ? "ok" : ""}">${i.member ? "Ahli aktif" : "Belum aktif"}</em></li>`).join("")}</ul>` : `<p class="muted" style="margin:8px 0 0">Belum ada affiliate jemputan.</p>`}
        ${d.invited_by ? `<p class="hint" style="margin:8px 0 0">Anda dijemput oleh <b>${esc(d.invited_by)}</b>.</p>` : ""}
      </div>`;
    box.hidden = false;
  };
})();
