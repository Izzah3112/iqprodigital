// IQ Pro Digital — panel admin: semak detail affiliate (bergantung pada admin.js)
(() => {
  const ASTAT = { pending: "Menunggu", active: "Aktif", suspended: "Digantung", rejected: "Ditolak" };
  const CST = { pending: "Pending", approved: "Diluluskan", paid: "Dibayar", cancelled: "Dibatalkan" };
  const row = (k, v, wide) => `<div${wide ? ' class="wide"' : ""}><span>${k}</span><b>${v}</b></div>`;
  const D = iso => (iso ? DATE.format(new Date(iso)) : "—");
  let cur = null;

  window.openAffDetail = async id => {
    $("#adBody").innerHTML = '<p class="muted">Memuatkan…</p>'; $("#adActions").innerHTML = "";
    if (!$("#affDetail").open) $("#affDetail").showModal();
    try { cur = await arpc("admin_affiliate_detail", { p_id: id }); render(); }
    catch (e) { $("#adBody").innerHTML = `<p class="flag">${esc(e.message)}</p>`; }
  };

  function render() {
    const { affiliate: a, stats: s, membership: m, commissions, payouts } = cur;
    const nameMatch = String(a.bank_account_name || "").trim().toLowerCase() === String(a.full_name || "").trim().toLowerCase();
    const flags = [
      s.refunds ? s.refunds + " pesanan di-refund" : "",
      s.clicks > 50 && s.conversion > 30 ? "kadar penukaran luar biasa tinggi (" + s.conversion + "%)" : "",
      s.self_orders ? s.self_orders + " pembelian guna kod sendiri" : "",
      !nameMatch ? "nama akaun bank berbeza daripada nama affiliate" : "",
    ].filter(Boolean);
    const mState = !a.membership_expires_at ? ["pending", "Yuran belum dibayar"] : m.active ? (m.days_left <= 30 ? ["pending", "Tamat dalam " + m.days_left + " hari"] : ["paid", "Aktif · " + m.days_left + " hari lagi"]) : ["failed", "Keahlian tamat"];
    $("#adTitle").textContent = a.full_name + (a.code ? " · " + a.code : "");
    $("#adBody").innerHTML = `
      ${a.suspended_reason ? `<div class="warn-box"><b>Digantung:</b> ${esc(a.suspended_reason)}</div>` : ""}
      ${flags.length ? `<div class="warn-box">⚠ ${flags.map(esc).join(" · ")}</div>` : ""}
      <div class="sd-grid">
        <section><h3>Profil</h3><div class="detail-grid sd2">${row("Nama penuh", esc(a.full_name))}${row("Status", `<span class="pill ${a.status}">${ASTAT[a.status]}</span>`)}
          ${row("E-mel", esc(a.email))}${row("Telefon", esc(a.phone || "—"))}${row("Saluran promosi", esc(a.promo_channel || "—"), 1)}
          ${row("Kod referral", a.code ? `<code>${esc(a.code)}</code>` : "dijana bila lulus")}${row("Klik pautan", s.clicks.toLocaleString("ms-MY"))}
          ${row("Mohon pada", D(a.created_at))}${row("Diluluskan", D(a.approved_at))}</div></section>
        <section><h3>Keahlian (RM79.90 / tahun)</h3><div class="detail-grid sd2">${row("Status", `<span class="pill ${mState[0]}">${mState[1]}</span>`)}${row("Tamat", D(m.expires_at))}
          ${row("Bayaran terakhir", D(m.paid_at))}${row("Akses produk", m.active ? m.access_count + " produk (sedia ada " + D(m.access_cutoff) + ")" : "—")}
          ${row("Sejarah yuran", m.payments.length ? m.payments.map(p => `${D(p.paid_at)} · ${rm(p.total_sen)} <small class="muted">${esc(p.order_no)}</small>`).join("<br>") : "Belum pernah bayar", 1)}</div></section>
        <section><h3>Akaun bank</h3><div class="detail-grid sd2">${row("Bank", esc(a.bank_name))}${row("Nama pemegang", esc(a.bank_account_name) + (nameMatch ? "" : ' <span class="flag">≠ nama affiliate</span>'))}
          ${row("No. akaun", esc(a.bank_account_no || "····" + a.bank_account_last4))}${row("Pengesahan", a.bank_verified ? '<span class="pill paid">Disahkan</span>' : a.bank_doc_note ? '<span class="pill failed">Diminta betulkan</span>' : '<span class="pill pending">Belum disahkan</span>')}
          ${row("Penyata bank", a.bank_doc_path ? `<button class="btn-sm solid" type="button" data-bank-doc>📄 Buka penyata</button> <small class="muted">${D(a.bank_doc_uploaded_at)}</small>` : '<span class="flag">Tiada penyata</span>', 1)}
          ${a.bank_doc_note ? row("Nota kepada affiliate", esc(a.bank_doc_note), 1) : ""}</div>
          ${!a.bank_verified && a.bank_doc_path ? '<p class="hint" style="margin:8px 0 0">Bandingkan nama pemegang dan no. akaun pada penyata dengan maklumat di atas sebelum sahkan.</p>' : ""}</section>
        <section><h3>Prestasi</h3><div class="detail-grid sd2">${row("Pesanan berbayar", s.orders + (s.seller_orders ? ` <small class="muted">(${s.seller_orders} ada produk seller)</small>` : ""))}${row("Kadar penukaran", s.conversion + "%")}
          ${row("Jualan", rm(s.sales_sen))}${row("Refund", s.refunds)}
          ${row("Komisen pending", rm(s.pending_sen))}${row("Baki diluluskan", rm(s.approved_sen))}${row("Telah dibayar", rm(s.paid_sen))}${row("Dibatalkan", rm(s.cancelled_sen))}</div></section>
      </div>
      <section><h3>Komisen terkini (${commissions.length})</h3>
        <div class="table-wrap"><table class="atable"><thead><tr><th>Tarikh</th><th>Pesanan</th><th class="num">Jualan</th><th class="num">Komisen</th><th>Status</th></tr></thead><tbody>
        ${commissions.length ? commissions.map(c => `<tr><td>${D(c.created_at)}</td><td>${esc(c.order_no)}${c.note ? `<br><small class="muted">${esc(c.note)}</small>` : ""}${BD.comBreakdown(c)}</td>
          <td class="num">${rm(c.base_sen)}</td><td class="num"><b>${rm(c.amount_sen)}</b></td><td><span class="pill ${c.status}">${CST[c.status]}</span></td></tr>`).join("") : '<tr><td colspan="5" class="muted">Belum ada komisen.</td></tr>'}
        </tbody></table></div></section>
      <section><h3>Sejarah payout (${payouts.length})</h3>
        <div class="table-wrap"><table class="atable"><thead><tr><th>Tarikh</th><th>Rujukan</th><th class="num">Jumlah</th><th>Status</th></tr></thead><tbody>
        ${payouts.length ? payouts.map(p => `<tr><td>${D(p.created_at)}</td><td><code>${esc(p.ref)}</code></td><td class="num"><b>${rm(p.amount_sen)}</b></td><td><span class="pill ${p.status}">${({ paid: "Dibayar", pending: "Perlu dipindah", failed: "Gagal" })[p.status]}</span></td></tr>`).join("") : '<tr><td colspan="4" class="muted">Belum ada payout.</td></tr>'}
        </tbody></table></div></section>
      <p class="hint" style="margin:0">Semak: saluran promosi munasabah · nama akaun bank sama dengan nama affiliate · tiada corak pembelian sendiri atau refund berulang.</p>`;
    const btn = (act, label, cls = "") => `<button class="btn-sm ${cls}" type="button" data-ad="${act}">${label}</button>`;
    const close = '<button class="button primary" type="button" data-ad-close>Tutup</button>';
    $("#adActions").innerHTML = a.status === "pending"
      ? btn("reject", "Tolak", "danger") + (a.bank_verified ? "" : btn("verify_bank", "Sahkan bank")) + '<button class="button primary" type="button" data-ad="approve">Luluskan affiliate</button>'
      : a.status === "active" ? (a.bank_verified ? "" : (a.bank_doc_path && !a.bank_doc_note ? btn("bank_reject", "Minta penyata baharu") : "") + btn("verify_bank", "✓ Sahkan bank")) + btn("suspend", "Gantung", "danger") + close
      : a.status === "suspended" ? btn("reactivate", "Aktifkan semula") + close : close;
  }

  let bankRejNote = "";
  document.addEventListener("input", e => { if (e.target.id === "bankRejNote") bankRejNote = e.target.value; });
  $("#adBody").addEventListener("click", async e => {
    if (!e.target.closest("[data-bank-doc]") || !cur?.affiliate?.bank_doc_path) return;
    let v = $("#adBankView");
    if (!v) { v = document.createElement("div"); v.id = "adBankView"; v.className = "sd-viewer"; e.target.closest("section").appendChild(v); }
    v.innerHTML = '<p class="muted">Membuka penyata…</p>';
    const path = cur.affiliate.bank_doc_path;
    const { data, error } = await sb.storage.from("seller-docs").createSignedUrl(path, 300);
    if (error) { v.innerHTML = `<p class="flag">${esc(error.message)}</p>`; return; }
    const url = data.signedUrl, isPdf = /\.pdf$/i.test(path) || /^data:application\/pdf/.test(url);
    v.innerHTML = (isPdf ? `<iframe src="${esc(url)}" title="Penyata bank"></iframe>` : `<img src="${esc(url)}" alt="Penyata bank">`) +
      `<div class="toolbar" style="margin-top:8px"><span class="hint">Pautan sah 5 minit</span>${/^https?:/.test(url) ? `<a class="btn-sm" href="${esc(url)}" target="_blank" rel="noopener">Buka saiz penuh ↗</a>` : ""}</div>`;
  });
  $("#adActions").addEventListener("click", async e => {
    if (e.target.closest("[data-ad-close]")) return $("#affDetail").close();
    const b = e.target.closest("[data-ad]"); if (!b) return;
    const a = cur.affiliate, act = b.dataset.ad;
    if (act === "suspend") { $("#affDetail").close(); $("#suspendTitle").textContent = "Gantung " + a.code; $("#suspendForm").reason.value = ""; $("#suspendForm").dataset.id = a.id; $("#suspendDialog").showModal(); return; }
    if (act === "bank_reject") {
      bankRejNote = "";
      const ok = await BD.confirmBox("Minta penyata bank baharu", '<p class="muted" style="margin:0 0 8px">Affiliate akan nampak nota ini di dashboard dan perlu menghantar semula maklumat bank berserta penyata.</p><label class="field"><span>Sebab</span><textarea id="bankRejNote" style="min-height:70px" placeholder="cth: Nama pada penyata tidak sama dengan nama pemegang akaun / penyata kabur"></textarea></label>', "Hantar", false);
      const note = bankRejNote; bankRejNote = "";
      if (!ok) return;
      try { const r = await arpc("admin_affiliate_bank", { p_id: a.id, p_action: "reject", p_note: note }); toast(r.message, "good"); loaders.affiliates(); openAffDetail(a.id); } catch (err) { fail(err); }
      return;
    }
    if (act === "verify_bank") {
      if (!a.bank_doc_path && !(await BD.confirmBox("Sahkan tanpa penyata?", "<p style='margin:0'>Affiliate ini belum memuat naik penyata bank. Sahkan hanya jika anda sudah semak akaun ini dengan cara lain.</p>", "Sahkan juga", false))) return;
      try { const r = await arpc("admin_affiliate_bank", { p_id: a.id, p_action: "verify" }); toast(r.message, "good"); loaders.affiliates(); openAffDetail(a.id); } catch (err) { fail(err); }
      return;
    }
    if (act === "reject" && !confirmBox("Tolak permohonan " + a.full_name + "?")) return;
    b.disabled = true;
    try {
      const r = await arpc("admin_affiliate_action", { p_id: a.id, p_action: act, p_reason: null }); toast(r.message, "good"); loaders.affiliates();
      if (act === "verify_bank") openAffDetail(a.id); else $("#affDetail").close();
    } catch (err) { fail(err); b.disabled = false; }
  });
})();
