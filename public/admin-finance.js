// IQ Pro Digital — Admin: Kewangan (untung bersih bulanan & padanan bank)
(() => {
  const MON = new Intl.DateTimeFormat("ms-MY", { month: "long", year: "numeric" });
  const myt = () => new Date(Date.now() + 8 * 3600e3);
  const thisMonth = () => myt().toISOString().slice(0, 7);
  const toSen = v => (v === "" || v == null ? null : Math.round(parseFloat(v) * 100));
  const neg = n => (n ? "− " + rm(n) : rm(0));
  let data = null, inited = false;

  function row(label, val, cls = "", sub = "") { return `<tr class="${cls}"><td>${label}${sub ? `<small>${sub}</small>` : ""}</td><td class="num">${val}</td></tr>`; }

  function render() {
    const d = data, I = d.income, C = d.costs, B = d.bank, L = d.liabilities, mname = MON.format(new Date(d.period + "-01T00:00:00"));
    const outs = C.refunds_sen + C.fee_sen + C.seller_sen + C.affiliate_sen + C.affiliate_bonus_sen;
    const margin = I.gross_sen ? Math.round(d.net_sen / I.gross_sen * 100) : 0;
    $("#finKpis").innerHTML = `
      <div class="fin-kpi"><span>Jumlah jualan · ${esc(mname)}</span><b>${rm(I.gross_sen)}</b><small>${I.shop_n + I.membership_n} bayaran</small></div>
      <div class="fin-kpi"><span>Jumlah ditolak</span><b>${rm(outs)}</b><small>gateway, seller, affiliate, refund</small></div>
      <div class="fin-kpi good"><span>Untung bersih anda</span><b>${rm(d.net_sen)}</b><small>${margin}% daripada jualan</small></div>
      <div class="fin-kpi ${B.diff_sen == null ? "" : B.diff_sen === 0 ? "good" : "bad"}"><span>Padanan bank</span><b>${B.diff_sen == null ? "Belum disemak" : B.diff_sen === 0 ? "✓ Padan" : "✕ Beza " + rm(Math.abs(B.diff_sen))}</b><small>${B.diff_sen == null ? "masukkan angka penyata bank" : B.diff_sen === 0 ? "sama dengan penyata bank" : B.diff_sen > 0 ? "bank lebih daripada jangkaan" : "bank kurang daripada jangkaan"}</small></div>`;
    $("#finPL").innerHTML =
      row("<b>Wang masuk</b>", "", "sec") +
      row("Jualan produk", rm(I.shop_sen), "", `${I.shop_n} pesanan · produk IQ Pro Digital ${rm(I.own_products_sen)}`) +
      row("Yuran keahlian affiliate", rm(I.membership_sen), "", `${I.membership_n} bayaran`) +
      row("<b>Jumlah jualan</b>", `<b>${rm(I.gross_sen)}</b>`, "tot") +
      row("<b>Ditolak</b>", "", "sec") +
      row("Refund kepada pelanggan", neg(C.refunds_sen), "out", `${C.refund_n} pesanan`) +
      row("Caj payment gateway", neg(C.fee_sen), "out", C.fee_actual ? "jumlah sebenar daripada penyata gateway" : `anggaran: ${C.paid_n} bayaran × ${rm(d.fpx_fee_sen)}`) +
      row("Hak seller", neg(C.seller_sen), "out", `bahagian platform daripada produk seller: ${rm(I.platform_share_sen)}`) +
      row("Komisen affiliate", neg(C.affiliate_sen), "out") +
      (C.affiliate_bonus_sen ? row("Bonus KPI / pelarasan affiliate", neg(C.affiliate_bonus_sen), "out") : "") +
      row("<b>Untung bersih anda</b>", `<b>${rm(d.net_sen)}</b>`, "net");
    $("#finBank").innerHTML =
      row("Settlement daripada gateway", rm(B.settlement_sen), "", "jualan − caj gateway") +
      row("Refund dipulangkan", neg(B.refunds_sen), "out") +
      row("Payout kepada seller", neg(B.seller_paid_sen), "out", "dibayar dalam bulan ini") +
      row("Payout kepada affiliate", neg(B.affiliate_paid_sen), "out", "dibayar dalam bulan ini") +
      row("<b>Pertambahan baki bank sepatutnya</b>", `<b>${rm(B.expected_sen)}</b>`, "tot") +
      (B.actual_sen != null ? row("Menurut penyata bank", rm(B.actual_sen)) + row(B.diff_sen === 0 ? "<b>✓ Padan</b>" : "<b>✕ Perbezaan</b>", `<b>${rm(B.diff_sen)}</b>`, B.diff_sen === 0 ? "net" : "bad") : "") +
      row("<b>Wang dalam bank milik orang lain</b>", "", "sec") +
      row("Hak seller belum dibayar", rm(L.seller_due_sen), "", "semua bulan") +
      row("Komisen affiliate belum dibayar", rm(L.affiliate_due_sen), "", "semua bulan");
    const f = $("#finForm");
    f.fee.value = C.fee_actual ? (C.fee_sen / 100).toFixed(2) : "";
    f.bank.value = B.actual_sen != null ? (B.actual_sen / 100).toFixed(2) : "";
    f.fpx.value = (d.fpx_fee_sen / 100).toFixed(2);
    f.note.value = B.note || "";
  }
  async function load() {
    try { data = await arpc("admin_finance", { p_period: $("#finMonth").value || thisMonth() }); render(); } catch (err) { fail(err); }
  }
  function csv() {
    if (!data) return;
    const d = data, I = d.income, C = d.costs, B = d.bank, L = d.liabilities, r = n => (n == null ? "" : (n / 100).toFixed(2));
    const rows = [["IQ Pro Digital — Penyata kewangan", d.period], [], ["Perkara", "RM"],
      ["Jualan produk", r(I.shop_sen)], ["Yuran keahlian affiliate", r(I.membership_sen)], ["Jumlah jualan", r(I.gross_sen)],
      ["Refund", r(-C.refunds_sen)], ["Caj payment gateway" + (C.fee_actual ? " (sebenar)" : " (anggaran)"), r(-C.fee_sen)], ["Hak seller", r(-C.seller_sen)],
      ["Komisen affiliate", r(-C.affiliate_sen)], ["Bonus / pelarasan affiliate", r(-C.affiliate_bonus_sen)], ["Untung bersih", r(d.net_sen)], [],
      ["Padanan bank", ""], ["Settlement gateway", r(B.settlement_sen)], ["Refund dipulangkan", r(-B.refunds_sen)], ["Payout seller", r(-B.seller_paid_sen)],
      ["Payout affiliate", r(-B.affiliate_paid_sen)], ["Pertambahan baki sepatutnya", r(B.expected_sen)], ["Menurut penyata bank", r(B.actual_sen)], ["Perbezaan", r(B.diff_sen)], [],
      ["Hak seller belum dibayar (semua bulan)", r(L.seller_due_sen)], ["Komisen affiliate belum dibayar (semua bulan)", r(L.affiliate_due_sen)]];
    const blob = new Blob(["﻿" + rows.map(x => x.map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "kewangan-" + d.period + ".csv"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function init() {
    if (inited) return; inited = true;
    $("#finMonth").value = thisMonth(); $("#finMonth").max = thisMonth();
    $("#finMonth").addEventListener("change", load);
    $("#finCsv").addEventListener("click", csv);
    $("#finForm").addEventListener("submit", async e => {
      e.preventDefault(); const f = e.target;
      try {
        await arpc("admin_finance_save", { p_period: data.period, p_actual_fee_sen: toSen(f.fee.value), p_actual_bank_sen: toSen(f.bank.value), p_note: f.note.value.trim() || null, p_fpx_fee_sen: toSen(f.fpx.value) });
        await load();
        const df = data.bank.diff_sen;
        toast(df == null ? "Disimpan." : df === 0 ? "✓ Padan dengan penyata bank." : "Perbezaan " + rm(Math.abs(df)) + " — semak transaksi bank bulan ini.", df ? "bad" : "good");
      } catch (err) { fail(err); }
    });
  }
  loaders.finance = () => { init(); load(); };
})();
