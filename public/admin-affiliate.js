// IQ Pro Digital — panel admin: semak detail affiliate (bergantung pada admin.js)
(() => {
  const ASTAT = { pending: "Menunggu", active: "Aktif", suspended: "Dibuang", rejected: "Ditolak" };
  const CST = { pending: "Pending", approved: "Diluluskan", paid: "Dibayar", cancelled: "Dibatalkan" };
  const row = (k, v, wide) => `<div${wide ? ' class="wide"' : ""}><span>${k}</span><b>${v}</b></div>`;
  const D = iso => (iso ? DATE.format(new Date(iso)) : "—");
  let cur = null;

  // Senarai semak dokumen affiliate. req = wajib untuk "lengkap"; ok: true / false / null (belum diketahui)
  window.affDocCheck = (a, { emailOk = null, paid = !!a.membership_expires_at } = {}) => {
    const digits = String(a.phone || "").replace(/\D/g, "").length;
    const norm = t => String(t || "").toLowerCase().replace(/\b(binti|bin|bt|b|a\/l|a\/p)\b/g, "").replace(/[^a-z]/g, "");
    const items = [
      { label: "Nama penuh & no. telefon", ok: String(a.full_name || "").trim().length >= 3 && digits >= 9, req: true },
      { label: "E-mel pendaftar disahkan", ok: emailOk, req: true, note: emailOk === null ? "(tidak dapat disemak)" : "" },
      { label: "Maklumat bank lengkap (bank, nama pemegang, no. akaun)", ok: !!(a.bank_name && String(a.bank_account_name || "").trim().length >= 3 && (a.bank_account_no || a.bank_account_last4)), req: true },
      { label: "Penyata bank dimuat naik", ok: !!a.bank_doc_path, req: true, note: a.bank_doc_note ? "(admin minta penyata baharu)" : "" },
      { label: "Nama pemegang akaun sama dengan nama affiliate", ok: norm(a.bank_account_name).includes(norm(a.full_name).slice(0, 6)) || norm(a.full_name).includes(norm(a.bank_account_name).slice(0, 6)), req: false },
      { label: "Yuran keahlian dibayar", ok: paid, req: a.status === "active" },
    ];
    const missing = items.filter(i => i.req && i.ok === false);
    return { items, missing, complete: !missing.length && !a.bank_doc_note };
  };

  window.openAffDetail = async id => {
    window.markAlertsRead?.({ ref: id });
    $("#adBody").innerHTML = '<p class="muted">Memuatkan…</p>'; $("#adActions").innerHTML = "";
    if (!$("#affDetail").open) $("#affDetail").showModal();
    try { cur = await arpc("admin_affiliate_detail", { p_id: id }); try { cur.emailOk = await arpc("admin_user_email_confirmed", { p_user: cur.affiliate.user_id }); } catch { cur.emailOk = null; } render(); }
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
    // ---- Semakan kelengkapan dokumen ----
    const ck = window.affDocCheck(a, { emailOk: cur.emailOk ?? null, paid: !!a.membership_expires_at });
    const ckHtml = `<section class="doc-check ${ck.complete ? "ok" : "bad"}"><div class="dc-head"><b>${ck.complete ? "✅ Dokumen lengkap — sedia untuk disemak" : "❌ Dokumen tidak lengkap — " + ck.missing.length + " perkara belum dipenuhi"}</b></div>
      <ul>${ck.items.map(i => `<li class="${i.ok === true ? "ok" : i.ok === false ? (i.req ? "bad" : "warn") : "na"}"><span>${i.ok === true ? "✓" : i.ok === false ? (i.req ? "✕" : "!") : "…"}</span>${esc(i.label)}${i.note ? ` <small>${esc(i.note)}</small>` : ""}</li>`).join("")}</ul>
      ${ck.complete ? "" : '<p class="hint" style="margin:8px 0 0">Butang <b>Sahkan bank</b> / <b>Luluskan</b> dikunci sehingga semua dokumen wajib lengkap.</p>'}</section>`;
    const FBK = { request: "📝 Minta lengkapkan dokumen", reject: "✕ Permohonan ditolak", resubmit: "📤 Affiliate hantar semula" };
    const fbHtml = (a.feedback || []).length ? `<section class="fb-thread"><h3>Maklum balas & sejarah dokumen</h3>${a.feedback.slice().reverse().map(f => `<div class="fb-msg ${f.by}"><div class="fb-top"><b>${FBK[f.kind] || f.kind}</b><time>${D(f.at)}</time></div>${(f.items || []).length ? `<ul>${f.items.map(i => `<li>${esc(i)}</li>`).join("")}</ul>` : ""}${f.message ? `<p>${esc(f.message)}</p>` : ""}</div>`).join("")}</section>` : "";
    const scanOn = a.bank_doc_path && !a.bank_verified && window.IQBankScan;
    $("#adBody").innerHTML = ckHtml + (scanOn ? `<div id="bscanBoxA">${IQBankScan.html(null)}</div>` : "") + fbHtml + `
      ${a.suspended_reason ? `<div class="warn-box"><b>Dibuang:</b> ${esc(a.suspended_reason)}</div>` : ""}
      ${flags.length ? `<div class="warn-box">⚠ ${flags.map(esc).join(" · ")}</div>` : ""}
      <div class="sd-grid">
        <section><h3>Profil</h3><div class="detail-grid sd2">${row("Nama penuh", esc(a.full_name))}${row("Status", `<span class="pill ${a.status}">${ASTAT[a.status]}</span>`)}
          ${row("E-mel", esc(a.email))}${row("Telefon", esc(a.phone || "—"))}${row("Saluran promosi", esc(a.promo_channel || "—"), 1)}
          ${row("Kod referral", a.code ? `<code>${esc(a.code)}</code>` : "dijana bila lulus")}${row("Klik pautan", s.clicks.toLocaleString("ms-MY"))}
          ${row("Mohon pada", D(a.created_at))}${row("Diluluskan", D(a.approved_at))}
          ${(iv => row("Dijemput oleh", (iv.inviter_id ? `<b>${esc(iv.inviter_name || "")}</b> <code>${esc(iv.inviter_code || "")}</code>${iv.invited_at ? ` <small class="muted">· ${D(iv.invited_at)}</small>` : ""}` : '<span class="muted">— (daftar sendiri)</span>') + ` <button class="btn-sm" type="button" data-set-inviter>Ubah</button>`, 1)
            + row("Affiliate jemputan", iv.invited_count ? iv.invited_count + " orang" : "—"))((window.__affInvites && window.__affInvites.get(a.id)) || {})}</div></section>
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
    const lockBtn = (act, label, cls = "") => ck.complete ? btn(act, label, cls) : `<button class="btn-sm ${cls} is-locked" type="button" data-ad="${act}" data-locked="1" title="Dokumen belum lengkap">🔒 ${label}</button>`;
    $("#adActions").innerHTML = a.status === "pending"
      ? btn("reject", "Tolak / minta lengkapkan", "danger") + (a.bank_verified ? "" : lockBtn("verify_bank", "Sahkan bank")) + (ck.complete ? '<button class="button primary" type="button" data-ad="approve">Luluskan affiliate</button>' : '<button class="button primary is-locked" type="button" data-ad="approve" data-locked="1" title="Dokumen belum lengkap">🔒 Luluskan affiliate</button>')
      : a.status === "active" ? (a.bank_verified ? "" : btn("bank_reject", "📝 Maklum balas dokumen") + lockBtn("verify_bank", "✓ Sahkan bank")) + close
      : a.status === "suspended" ? btn("reactivate", "Pulihkan affiliate") + close : close;
    if (scanOn) runAffScan(a);
  }
  async function runAffScan(a) {
    const path = a.bank_doc_path, key = "a:" + a.id + ":" + path + ":" + (a.bank_account_no || "");
    const r = await IQBankScan.run(key, async () => {
      const { data, error } = await sb.storage.from("seller-docs").createSignedUrl(path, 300);
      if (error) throw error;
      return { url: data.signedUrl, isPdf: /\.pdf$/i.test(path) || /^data:application\/pdf/.test(data.signedUrl) };
    }, a.bank_account_no, a.bank_account_name);
    const box = $("#bscanBoxA"); if (!box || cur?.affiliate?.id !== a.id) return;
    box.innerHTML = IQBankScan.html(r, a.bank_account_no);
    const rb = box.querySelector("[data-bscan-retry]"); if (rb) rb.onclick = () => { box.innerHTML = IQBankScan.html(null); runAffScan(a); };
  }

  let bankRejNote = "";
  document.addEventListener("input", e => { if (e.target.id === "bankRejNote") bankRejNote = e.target.value; });
  $("#adBody").addEventListener("click", async e => {
    if (e.target.closest("[data-set-inviter]")) {
      const a = cur?.affiliate; if (!a) return;
      const iv = (window.__affInvites && window.__affInvites.get(a.id)) || {};
      let code = iv.inviter_code || "";
      const pr = BD.confirmBox("Penjemput untuk " + a.full_name, `<label class="field"><span>Kod affiliate penjemput <span class="hint">kosongkan untuk buang rekod</span></span><input id="setInvCode" value="${esc(code)}" maxlength="20" style="text-transform:uppercase" placeholder="cth: IQ5566"></label>`, "Simpan", false);
      const inp = $("#setInvCode"); if (inp) { inp.addEventListener("input", () => (code = inp.value)); inp.focus(); }
      if (!(await pr)) return;
      try { const r = await arpc("admin_affiliate_set_inviter", { p_id: a.id, p_code: code.trim() }); toast(r.message, "good"); if ($("#affDetail").open) $("#affDetail").close(); await loaders.affiliates?.(); }
      catch (err) { fail(err); }
      return;
    }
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
  // ---------- Maklum balas kepada affiliate: dokumen tidak lengkap / ditolak ----------
  const FB_ITEMS = [
    "Penyata bank tiada atau tidak jelas",
    "Nama pada penyata tidak sama dengan nama pemegang akaun",
    "No. akaun pada penyata tidak sepadan",
    "Maklumat bank tidak lengkap",
    "E-mel belum disahkan",
    "Nama penuh / no. telefon tidak lengkap",
    "Yuran keahlian belum dibayar",
    "Saluran promosi tidak jelas",
  ];
  const MISS_MAP = { "Penyata bank dimuat naik": 0, "Maklumat bank lengkap (bank, nama pemegang, no. akaun)": 3, "E-mel pendaftar disahkan": 4,
    "Nama penuh & no. telefon": 5, "Yuran keahlian dibayar": 6, "Nama pemegang akaun sama dengan nama affiliate": 1 };
  function openFeedback(a, kind) {
    const ck = window.affDocCheck(a, { emailOk: cur.emailOk ?? null, paid: !!a.membership_expires_at });
    const pre = new Set(ck.items.filter(i => i.ok === false && (i.req || MISS_MAP[i.label] === 1)).map(i => MISS_MAP[i.label]).filter(x => x != null));
    let d = $("#fbDialog");
    if (!d) { d = document.createElement("dialog"); d.id = "fbDialog"; d.className = "sheet"; d.style.width = "min(560px,calc(100% - 24px))"; document.body.appendChild(d); }
    d.innerHTML = `<form method="dialog" id="fbForm"><div class="sheet-head"><h2>Maklum balas kepada ${esc(a.full_name)}</h2><button type="button" data-fbx aria-label="Tutup">✕</button></div>
      <div class="sheet-body stack">
        <div class="seg fb-kind"><button type="button" data-k="request" class="${kind === "request" ? "active" : ""}">📝 Minta lengkapkan dokumen</button>${a.status === "pending" || a.status === "active" ? `<button type="button" data-k="reject" class="${kind === "reject" ? "active" : ""}">✕ Tolak permohonan</button>` : ""}</div>
        <p class="hint fb-hint" style="margin:0"></p>
        <div><b style="font-size:13.5px">Perkara yang tidak lengkap / perlu dibetulkan</b><div class="fb-items">${FB_ITEMS.map((t, i) => `<label class="check-line"><input type="checkbox" name="it" value="${esc(t)}" ${pre.has(i) ? "checked" : ""}> <span>${esc(t)}</span></label>`).join("")}</div></div>
        <label class="field"><span>Mesej / sebab kepada affiliate</span><textarea name="msg" maxlength="1000" style="min-height:90px" placeholder="cth: Penyata yang dimuat naik kabur dan nombor akaun tidak kelihatan. Sila muat naik muka depan penyata bank bulan terkini."></textarea></label>
        <label class="check-line"><input type="checkbox" name="mail" checked> <span>Hantar juga melalui e-mel kepada <b data-noi18n>${esc(a.email)}</b></span></label>
      </div>
      <div class="sheet-foot"><button class="btn-sm" type="button" data-fbx>Batal</button><button class="button primary" type="submit" id="fbSend">Hantar maklum balas</button></div></form>`;
    const f = d.querySelector("form"); let k = kind;
    const sync = () => {
      d.querySelectorAll("[data-k]").forEach(b => b.classList.toggle("active", b.dataset.k === k));
      d.querySelector(".fb-hint").textContent = k === "request"
        ? "Affiliate akan nampak senarai ini di halaman affiliate dan boleh terus hantar semula maklumat bank & penyata yang betul."
        : "Permohonan akan ditolak. Affiliate nampak sebabnya dan boleh mendaftar semula dengan maklumat yang betul.";
      $("#fbSend").textContent = k === "request" ? "Hantar maklum balas" : "Tolak & hantar sebab";
      $("#fbSend").classList.toggle("danger-solid", k === "reject");
    };
    d.onclick = e => { const b = e.target.closest("[data-k]"); if (b) { k = b.dataset.k; sync(); } if (e.target.closest("[data-fbx]")) d.close(); };
    f.onsubmit = async e => {
      e.preventDefault();
      const items = [...f.querySelectorAll("[name=it]:checked")].map(c => c.value), msg = f.msg.value.trim();
      if (!items.length && msg.length < 5) return toast("Pilih sekurang-kurangnya satu perkara atau tulis sebab.", "bad");
      $("#fbSend").disabled = true;
      try {
        const r = await arpc("admin_affiliate_feedback", { p_id: a.id, p_kind: k, p_items: items, p_message: msg });
        let note = "";
        if (f.mail.checked) { try { const m = await BD.api("affiliate-notify", { affiliate_id: a.id }); note = m.sent ? " E-mel dihantar." : " (E-mel belum dihantar — tetapan Resend belum lengkap.)"; } catch (err) { note = " (E-mel gagal: " + err.message + ")"; } }
        toast(r.message + note, "good"); d.close(); if ($("#affDetail").open) $("#affDetail").close(); loaders.affiliates(); // kembali ke senarai affiliate
      } catch (err) { fail(err); $("#fbSend").disabled = false; }
    };
    sync(); d.showModal();
  }

  $("#adActions").addEventListener("click", async e => {
    if (e.target.closest("[data-ad-close]")) return $("#affDetail").close();
    const b = e.target.closest("[data-ad]"); if (!b) return;
    const a = cur.affiliate, act = b.dataset.ad;
    if (act === "suspend") { $("#affDetail").close(); $("#suspendTitle").textContent = "Gantung " + a.code; $("#suspendForm").reason.value = ""; $("#suspendForm").dataset.id = a.id; $("#suspendDialog").showModal(); return; }
    if (b.dataset.locked) {
      const ck = window.affDocCheck(a, { emailOk: cur.emailOk ?? null, paid: !!a.membership_expires_at });
      if (await BD.confirmBox("Dokumen belum lengkap", ck.missing.length
        ? "<p style='margin:0 0 6px'>Butang ini dikunci kerana perkara berikut belum lengkap:</p><ul style='margin:0;padding-left:20px'>" + ck.missing.map(i => "<li>" + esc(i.label) + "</li>").join("") + "</ul>"
        : "<p style='margin:0'>Menunggu affiliate menghantar semula penyata / maklumat bank yang diminta.</p>", "Minta affiliate lengkapkan", false)) openFeedback(a, "request");
      return;
    }
    if (act === "bank_reject" || act === "reject") { openFeedback(a, "request"); return; }
    if (act === "verify_bank") {
      if (!a.bank_doc_path && !(await BD.confirmBox("Sahkan tanpa penyata?", "<p style='margin:0'>Affiliate ini belum memuat naik penyata bank. Sahkan hanya jika anda sudah semak akaun ini dengan cara lain.</p>", "Sahkan juga", false))) return;
      try { const r = await arpc("admin_affiliate_bank", { p_id: a.id, p_action: "verify" }); toast(r.message, "good"); $("#affDetail").close(); loaders.affiliates(); } catch (err) { fail(err); }
      return;
    }
    b.disabled = true;
    try {
      const r = await arpc("admin_affiliate_action", { p_id: a.id, p_action: act, p_reason: null }); toast(r.message, "good"); loaders.affiliates();
      $("#affDetail").close(); // kembali ke senarai
    } catch (err) { fail(err); b.disabled = false; }
  });
})();
