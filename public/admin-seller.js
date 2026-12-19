// IQ Pro Digital — panel admin: Seller / marketplace (bergantung pada admin.js)
(() => {
  const SSTATUS = { pending: "Menunggu", active: "Aktif", suspended: "Digantung", rejected: "Ditolak" };
  const REV = { pending: ["pending", "Menunggu semakan"], approved: ["paid", "Diluluskan"], changes: ["failed", "Perlu dibetulkan"], rejected: ["rejected", "Ditolak"] };
  const ESTATUS = { pending: "Pending", approved: "Matang", paid: "Dibayar", cancelled: "Dibatalkan" };
  let sellers = [], sprods = [], earns = [], spays = [], selTab = "list", selSet = { commission_pct: 25 };

  window.refreshSelBadge = async () => {
    try {
      const [sl, sp] = await Promise.all([arpc("admin_sellers"), arpc("admin_seller_products")]);
      const n = sl.filter(s => s.status === "pending" || s.rename_request?.status === "pending").length + sp.filter(p => p.review_status === "pending").length;
      $("#selBadge").hidden = !n; $("#selBadge").textContent = n; window.applyTaskBadges?.();
    } catch {}
  };

  $$("#selSeg button").forEach(b => b.addEventListener("click", () => {
    selTab = b.dataset.sel; $$("#selSeg button").forEach(x => x.classList.toggle("active", x === b));
    $$("[data-sel-panel]").forEach(p => (p.hidden = p.dataset.selPanel !== selTab));
    render();
  }));
  const render = () => ({ list: renderSellers, review: renderReview, earn: renderEarn, pay: loadPay, set: loadSet })[selTab]();

  loaders.sellers = async () => {
    try {
      [sellers, sprods, earns, selSet] = await Promise.all([arpc("admin_sellers"), arpc("admin_seller_products"), arpc("admin_seller_earnings"), arpc("admin_seller_settings")]);
      sprods = sprods.filter(p => !p.archived_at);
      window.__sprods = sprods;
      const act = sellers.filter(s => s.status === "active"), pend = sellers.filter(s => s.status === "pending");
      const live = earns.filter(e => e.status !== "cancelled"), revN = sprods.filter(p => p.review_status === "pending").length;
      const sum = k => live.reduce((x, e) => x + e[k], 0);
      $("#slActive").textContent = act.length; $("#slPendingN").textContent = pend.length + " menunggu kelulusan · " + revN + " produk untuk disemak";
      $("#slGross").textContent = rm(sum("net_sen")); $("#slUnits").textContent = live.filter(e => e.amount_sen > 0).length + " unit terjual";
      $("#slPlat").textContent = rm(sum("platform_sen")); $("#slPlatN").textContent = "affiliate dibayar oleh seller: " + rm(sum("aff_sen"));
      const owed = earns.filter(e => ["pending", "approved"].includes(e.status));
      $("#slOwed").textContent = rm(owed.reduce((x, e) => x + e.amount_sen, 0));
      $("#slOwedN").textContent = rm(owed.filter(e => e.status === "pending").reduce((x, e) => x + e.amount_sen, 0)) + " pending · " + rm(owed.filter(e => e.status === "approved").reduce((x, e) => x + e.amount_sen, 0)) + " matang";
      $("#revBadge").hidden = !revN; $("#revBadge").textContent = revN;
      fillSellerSelects();
      const n = pend.length + sellers.filter(s => s.status !== "pending" && s.rename_request?.status === "pending").length + revN; $("#selBadge").hidden = !n; $("#selBadge").textContent = n; window.applyTaskBadges?.();
      render();
    } catch (e) { fail(e); }
  };

  // ---------- Senarai seller ----------
  function renderSellers() {
    const q = $("#selSearch").value.trim().toLowerCase(), st = $("#selStatus").value;
    const list = sellers.filter(s => (!st || s.status === st) && [s.store_name, s.full_name, s.email, s.seller_code].join(" ").toLowerCase().includes(q));
    $("#selRows").innerHTML = list.length ? list.map(s => {
      const btn = (act, label, cls = "") => `<button class="btn-sm ${cls}" type="button" data-sel-act="${act}" data-id="${s.id}">${label}</button>`;
      const acts = s.status === "pending" ? btn("approve", "Luluskan", "solid") + btn("reject", "Tolak", "danger")
        : s.status === "active" ? (s.bank_verified ? "" : btn("verify_bank", "Sahkan bank")) + btn("suspend", "Gantung", "danger")
        : s.status === "suspended" ? btn("reactivate", "Aktifkan semula") : "";
      const a = s.agreement || {};
      const docs = (s.documents || []).length, ir = s.info_request;
      return `<tr><td><b>${esc(s.store_name)}</b>${s.featured ? ' <span class="star-badge">⭐ Pilihan</span>' : ""}${s.rename_request?.status === "pending" ? `<br><small class="flag">✎ mohon tukar nama → ${esc(s.rename_request.name)}</small>` : ""}${s.rate ? `<br><small class="muted">komisen sekarang ${s.rate.pct}%${s.rate.kind === "intro" ? " (pengenalan hingga " + DATE.format(new Date(s.rate.intro_until)) + ")" : ""}</small>` : ""}<br><small class="muted">${esc(s.full_name)} · ${esc(s.seller_type)} · IC ····${esc(s.id_last4)}${s.ssm_no ? " · SSM " + esc(s.ssm_no) : ""}</small><br><small class="muted">${esc(s.email)} · ${esc(s.phone)}</small></td>
        <td>${s.seller_code ? `<code>${esc(s.seller_code)}</code>` : '<span class="muted">dijana bila lulus</span>'}</td>
        <td><span class="pill ${s.status}">${SSTATUS[s.status]}</span>${s.status === "pending" && ir ? `<br><small class="${ir.responded_at ? "muted" : "flag"}">${ir.responded_at ? "✓ seller dah balas" : "menunggu maklumat"}</small>` : ""}<br><small class="muted">${docs} dokumen</small>${s.status === "pending" ? (c => `<br><span class="doc-chip ${c.complete ? "ok" : "bad"}">${c.complete ? "✓ dokumen lengkap" : c.missing.length ? "✕ " + c.missing.length + " belum lengkap" : "⏳ menunggu seller"}</span>`)(window.sellerDocCheck(s, s._emailOk ?? null)) : ""}${s.status === "rejected" && s.reject_reason ? `<br><small class="muted">${esc(s.reject_reason)}</small>` : ""}${s.suspended_reason ? `<br><small class="muted">${esc(s.suspended_reason)}</small>` : ""}</td>
        <td><small>${esc(a.version || "—")}<br>✍ ${esc(a.signature || "")}<br><span class="muted">${a.signed_at ? DATETIME.format(new Date(a.signed_at)) : ""}</span></small></td>
        <td>${esc(s.bank_name)} ····${esc(s.bank_account_last4)}<br>${s.bank_verified ? '<small class="muted">✓ disahkan</small>' : '<small class="flag">belum disahkan</small>'}</td>
        <td class="num">${s.products_live}${s.products_review ? `<br><small class="flag">${s.products_review} semakan</small>` : ""}</td><td class="num">${rm(s.gross_sen)}</td><td class="num">${rm(s.platform_sen)}</td>
        <td><div class="act-row"><button class="btn-sm ${s.status === "pending" ? "solid" : ""}" type="button" data-sel-view="${s.id}">Semak</button>${s.status === "pending" ? "" : acts}</div></td></tr>`;
    }).join("") : '<tr><td colspan="9"><div class="empty-box">Tiada seller ditemui.</div></td></tr>';
  }
  $("#selSearch").addEventListener("input", renderSellers);
  $("#selStatus").addEventListener("change", renderSellers);
  $("#selRows").addEventListener("click", async e => {
    const v = e.target.closest("[data-sel-view]"); if (v) return openSeller(v.dataset.selView);
    const b = e.target.closest("[data-sel-act]"); if (!b) return;
    const s = sellers.find(x => x.id === b.dataset.id), act = b.dataset.selAct;
    if (act === "suspend") { $("#selSuspendTitle").textContent = "Gantung " + s.store_name; $("#selSuspendForm").reason.value = ""; $("#selSuspendForm").dataset.id = s.id; $("#selSuspendDialog").showModal(); return; }
    if (act === "reject" && !confirmBox("Tolak permohonan " + s.store_name + "?")) return;
    b.disabled = true;
    try { const r = await arpc("admin_seller_action", { p_id: s.id, p_action: act, p_reason: null }); toast(r.message, "good"); loaders.sellers();
      if (act === "approve") BD.api("welcome-email", { kind: "seller_approved", seller_id: s.id }).catch(() => {}); }
    catch (err) { fail(err); b.disabled = false; }
  });
  $("#selSuspendForm").addEventListener("submit", async e => {
    e.preventDefault(); const f = e.target;
    try { const r = await arpc("admin_seller_action", { p_id: f.dataset.id, p_action: "suspend", p_reason: f.reason.value.trim() || null }); $("#selSuspendDialog").close(); toast(r.message, "good"); loaders.sellers(); }
    catch (err) { fail(err); }
  });

  // Senarai semak dokumen seller. req = wajib untuk "lengkap"; ok: true / false / null (belum diketahui)
  window.sellerDocCheck = (s, emailOk = null) => {
    const docs = s.documents || [], has = t => docs.some(d => d.type === t), a = s.agreement || {};
    const digits = String(s.phone || "").replace(/\D/g, "").length;
    const norm = t => String(t || "").toLowerCase().replace(/\b(binti|bin|bt|b|a\/l|a\/p|sdn|bhd|enterprise|ent|resources|trading)\b/g, "").replace(/[^a-z]/g, "");
    const holder = norm(s.bank_account_name), owner = norm(s.full_name), store = norm(s.store_name);
    const biz = s.seller_type && s.seller_type !== "Individu";
    const items = [
      { label: "Nama penuh & no. telefon", ok: String(s.full_name || "").trim().length >= 3 && digits >= 9, req: true },
      { label: "No. IC / pasport", ok: !!(s.id_no || s.id_last4), req: true },
      { label: "Alamat lengkap", ok: String(s.address || "").trim().length >= 10, req: true },
      { label: "E-mel pendaftar disahkan", ok: emailOk, req: true, note: emailOk === null ? "(tidak dapat disemak)" : "" },
      { label: "Salinan IC dimuat naik", ok: has("ic"), req: true },
      { label: "Penyata bank dimuat naik", ok: has("bank"), req: true },
      ...(biz ? [{ label: "Sijil SSM dimuat naik", ok: has("ssm"), req: true }, { label: "No. SSM diisi", ok: !!String(s.ssm_no || "").trim(), req: true }] : []),
      { label: "Maklumat bank lengkap (bank, nama pemegang, no. akaun)", ok: !!(s.bank_name && String(s.bank_account_name || "").trim().length >= 3 && (s.bank_account_no || s.bank_account_last4)), req: true },
      { label: "Perjanjian seller ditandatangani", ok: !!(a.signature && a.signed_at) && (a.declarations || 0) >= 8, req: true },
      { label: "Nama pemegang akaun sama dengan pemilik / kedai", ok: !!holder && (holder.includes(owner.slice(0, 6)) || owner.includes(holder.slice(0, 6)) || (!!store && (holder.includes(store.slice(0, 6)) || store.includes(holder.slice(0, 6))))), req: false },
    ];
    const ir = s.info_request, waiting = !!(ir && ir.kind !== "reject" && !ir.responded_at && s.status !== "rejected");
    const missing = items.filter(i => i.req && i.ok === false);
    return { items, missing, waiting, complete: !missing.length && !waiting };
  };

  // ---------- Semak detail seller ----------
  let sdSeller = null;
  const sdRow = (k, v, wide) => `<div${wide ? ' class="wide"' : ""}><span>${k}</span><b>${v}</b></div>`;
  window.openSellerDetail = async id => { if (!sellers.length) await loaders.sellers(); openSeller(id); };
  function openSeller(id) {
    window.markAlertsRead?.({ seller_id: id });
    const s = sellers.find(x => x.id === id); if (!s) return;
    sdSeller = s;
    if (s._emailOk === undefined && s.user_id) { s._emailOk = null; arpc("admin_user_email_confirmed", { p_user: s.user_id }).then(v => { s._emailOk = v; if (sdSeller && sdSeller.id === s.id && $("#selDetail").open) openSeller(s.id); }).catch(() => {}); }
    const ck = window.sellerDocCheck(s, s._emailOk ?? null);
    const bankDoc = [...(s.documents || [])].reverse().find(d => d.type === "bank");
    const ckHtml = s.status === "pending" || s.status === "rejected" || !ck.complete && s.status === "active" ? `<section class="doc-check ${ck.complete ? "ok" : "bad"}"><div class="dc-head"><b>${ck.complete ? "✅ Dokumen lengkap — sedia untuk disemak" : ck.missing.length ? "❌ Dokumen tidak lengkap — " + ck.missing.length + " perkara belum dipenuhi" : "⏳ Menunggu seller melengkapkan dokumen yang diminta"}</b></div>
      <ul>${ck.items.map(i => `<li class="${i.ok === true ? "ok" : i.ok === false ? (i.req ? "bad" : "warn") : "na"}"><span>${i.ok === true ? "✓" : i.ok === false ? (i.req ? "✕" : "!") : "…"}</span>${esc(i.label)}${i.note ? ` <small>${esc(i.note)}</small>` : ""}</li>`).join("")}</ul>
      ${ck.complete || s.status !== "pending" ? "" : '<p class="hint" style="margin:8px 0 0">Butang <b>Sahkan bank</b> / <b>Luluskan seller</b> dikunci sehingga semua dokumen wajib lengkap dan seller membalas permintaan admin.</p>'}</section>` : "";
    const FBK = { request: "📝 Minta lengkapkan dokumen", reject: "✕ Permohonan ditolak", resubmit: "📤 Seller hantar semula" };
    const fbList = s.feedback || [];
    const fbHtml = fbList.length ? `<section class="fb-thread"><h3>Maklum balas & sejarah dokumen</h3>${fbList.slice().reverse().map(f => `<div class="fb-msg ${f.by}"><div class="fb-top"><b>${FBK[f.kind] || f.kind}</b><time>${DATETIME.format(new Date(f.at))}</time></div>${(f.items || []).length ? `<ul>${f.items.map(i => `<li>${esc(i)}</li>`).join("")}</ul>` : ""}${f.message ? `<p>${esc(f.message)}</p>` : ""}</div>`).join("")}</section>` : "";
    const a = s.agreement || {}, ir = s.info_request;
    const docs = s.documents || [];
    const need = ["ic", "bank"].concat(s.seller_type !== "Individu" ? ["ssm"] : []).filter(t => !docs.some(d => d.type === t));
    const nameMatch = String(s.bank_account_name || "").trim().toLowerCase() === String(s.full_name || "").trim().toLowerCase() || String(s.bank_account_name || "").trim().toLowerCase() === String(s.store_name || "").trim().toLowerCase();
    $("#sdTitle").textContent = s.store_name + (s.seller_code ? " · " + s.seller_code : "");
    const rr = s.rename_request, hist = s.name_history || [];
    const rnBox = rr?.status === "pending" ? `<div class="rn-admin"><div class="rn-admin-h"><b>✎ Permohonan tukar nama kedai</b><span class="hint">${DATETIME.format(new Date(rr.requested_at))}</span></div>
        <div class="rn-names"><span>${esc(s.store_name)}</span><i>→</i><b>${esc(rr.name)}</b></div>
        <p style="margin:6px 0"><span class="hint">Sebab:</span> ${esc(rr.reason)}</p>
        <p class="hint" style="margin:0 0 8px">Pautan baru dijana daripada nama baru; pautan lama <code>kedai.html?s=${esc(s.store_slug || "")}</code> akan terus membuka kedai ini.${s.ssm_no ? " Kedai berdaftar SSM — pastikan nama pada dokumen sama dengan nama baru." : ""}</p>
        ${rr.doc_path ? `<button type="button" class="sd-doc" data-rndoc><b>SSM — nama baru</b><small>${esc(rr.doc_name || "dokumen")}</small></button>` : ""}
        <div class="rn-rej" id="rnRejBox" hidden><textarea id="rnRejNote" maxlength="300" placeholder="Sebab ditolak — dipaparkan kepada seller. cth: Nama menyerupai jenama berdaftar lain."></textarea></div>
        <div class="toolbar" style="margin-top:10px"><button class="btn-sm danger" type="button" data-rn="reject">Tolak</button><button class="btn-sm solid" type="button" data-rn="approve">Luluskan nama baru</button></div></div>` : "";
    const mySales = earns.filter(e => e.seller_id === s.id && e.amount_sen > 0 && e.status !== "cancelled"), cmap = new Map();
    mySales.forEach(e => { const k = (e.buyer_email || e.buyer_name || "?").toLowerCase(), c = cmap.get(k) || { name: e.buyer_name, email: e.buyer_email, units: 0, sen: 0, last: e.created_at };
      c.units++; c.sen += e.net_sen; if (new Date(e.created_at) > new Date(c.last)) c.last = e.created_at; cmap.set(k, c); });
    const custs = [...cmap.values()].sort((x, y) => new Date(y.last) - new Date(x.last));
    const custBox = s.status === "pending" ? "" : `<section><h3>Pelanggan kedai (${custs.length})</h3>${custs.length ? `<div class="table-wrap"><table class="atable sd-cust"><thead><tr><th>Pelanggan</th><th class="num">Unit</th><th class="num">Belanja</th><th>Terakhir beli</th></tr></thead><tbody>
        ${custs.slice(0, 20).map(c => `<tr><td>${esc(c.name || "—")}<br><small class="muted">${esc(c.email || "")}</small></td><td class="num">${c.units}</td><td class="num">${rm(c.sen)}</td><td>${DATE.format(new Date(c.last))}</td></tr>`).join("")}</tbody></table></div>
        ${custs.length > 20 ? `<p class="hint">+ ${custs.length - 20} lagi.</p>` : ""}` : '<p class="muted">Belum ada pelanggan.</p>'}
        <div class="toolbar" style="margin-top:8px"><button class="btn-sm" type="button" data-sd-orders>Lihat semua pesanan kedai ini →</button><button class="btn-sm" type="button" data-sd-earn>Lihat jualan kedai ini →</button></div></section>`;
    const histBox = hist.length ? `<section><h3>Sejarah nama kedai</h3><ul class="rn-hist">${hist.map(h => `<li>${DATE.format(new Date(h.at))}: <s>${esc(h.from)}</s> → <b>${esc(h.to)}</b>${h.reason ? ` <span class="hint">(${esc(h.reason)})</span>` : ""}</li>`).join("")}</ul></section>` : "";
    $("#sdBody").innerHTML = `
      ${rnBox}
      ${ckHtml}${bankDoc && !s.bank_verified && window.IQBankScan ? `<div id="bscanBox">${IQBankScan.html(null)}</div>` : ""}${fbHtml}
      ${ir && !fbList.length ? `<div class="warn-box"><b>Permintaan maklumat (${DATETIME.format(new Date(ir.at))}):</b> ${esc(ir.note)}${ir.responded_at ? `<br><b>Seller membalas ${DATETIME.format(new Date(ir.responded_at))}</b>${ir.reply ? ": " + esc(ir.reply) : ""}` : "<br><i>Belum dibalas oleh seller.</i>"}</div>` : ""}
      <div class="sd-grid">
        <section><h3>Kedai</h3><div class="detail-grid sd2">${sdRow("Nama kedai", esc(s.store_name))}${sdRow("Status", `<span class="pill ${s.status}">${SSTATUS[s.status]}</span>`)}${sdRow("Tentang", esc(s.about || "—"), 1)}${sdRow("Didaftar", DATETIME.format(new Date(s.created_at)))}${sdRow("Diluluskan", s.approved_at ? DATETIME.format(new Date(s.approved_at)) : "—")}</div></section>
        <section><h3>Pemilik</h3><div class="detail-grid sd2">${sdRow("Nama penuh", esc(s.full_name))}${sdRow("Jenis", esc(s.seller_type))}${sdRow("No. IC / pasport", esc(s.id_no || "····" + s.id_last4))}${sdRow("No. SSM", esc(s.ssm_no || "—"))}${sdRow("E-mel", esc(s.email))}${sdRow("Telefon", esc(s.phone))}${sdRow("Alamat", esc(s.address), 1)}</div></section>
        <section><h3>Akaun bank</h3><div class="detail-grid sd2">${sdRow("Bank", esc(s.bank_name))}${sdRow("Nama pemegang", esc(s.bank_account_name) + (nameMatch ? "" : ' <span class="flag">≠ nama pemilik / kedai</span>'))}${sdRow("No. akaun", esc(s.bank_account_no || "····" + s.bank_account_last4))}${sdRow("Pengesahan", s.bank_verified ? '<span class="pill paid">Disahkan</span>' : '<span class="pill pending">Belum disahkan</span>')}</div></section>
        <section><h3>Rekod perjanjian</h3><div class="detail-grid sd2">${sdRow("Versi", esc(a.version || "—"))}${sdRow("Tandatangan", `<span class="sig">${esc(a.signature || "—")}</span>`)}${sdRow("Diterima pada", a.signed_at ? DATETIME.format(new Date(a.signed_at)) : "—")}${sdRow("Pengakuan", (a.declarations || 0) + " / 8 ditanda")}${sdRow("Alamat IP", esc(a.ip || "—"))}${sdRow("Peranti", esc(a.device || "—"))}${sdRow("Cap jari dokumen (SHA-256)", `<code class="hash">${esc(a.hash || "—")}</code>`, 1)}</div></section>
      </div>
      <section><h3>Dokumen (${docs.length})${need.length ? ` <span class="flag">tiada: ${need.map(t => ({ ic: "IC", bank: "penyata bank", ssm: "SSM" })[t]).join(", ")}</span>` : ""}</h3>
        <div class="sd-docs">${docs.map((d, i) => `<button type="button" class="sd-doc" data-doc="${i}"><b>${esc(d.label)}</b><small>${esc(d.name)} · ${d.uploaded_at ? DATE.format(new Date(d.uploaded_at)) : ""}</small></button>`).join("") || '<p class="muted">Tiada dokumen.</p>'}</div>
        <div class="sd-viewer" id="sdViewer" hidden></div></section>
      ${s.status === "active" ? `<section><h3>Kedai & komisen</h3><div class="detail-grid">${sdRow("Halaman kedai", s.store_slug ? `<a href="kedai.html?s=${encodeURIComponent(s.store_slug)}">kedai.html?s=${esc(s.store_slug)}</a>` : "—")}${sdRow("Lencana", s.featured ? "⭐ Seller Pilihan" : "Tiada")}${sdRow("Gambar banner", s.banner_path ? `<img class="sd-banner" src="${esc(BD.imageUrl(s.banner_path))}" alt="Banner kedai"><button class="link-btn danger" type="button" data-sd-banner-rm>Buang banner (tidak sesuai)</button>` : "Tiada · guna warna kedai", true)}${sdRow("Komisen sekarang", s.rate ? s.rate.pct + "%" + (s.rate.kind === "intro" ? " · pengenalan hingga " + DATE.format(new Date(s.rate.intro_until)) : " · jualan bulan lepas " + rm(s.rate.last_month_sen)) : "—")}</div>
        <p class="hint" style="margin:8px 0 0">Cadangan lencana Seller Pilihan: ≥ 20 unit terjual, tiada aduan cetak rompak, kadar refund bawah 5%, produk lengkap & kemas.</p></section>` : ""}
      ${s.status !== "pending" ? `<section><h3>Prestasi</h3><div class="detail-grid">${sdRow("Produk live", s.products_live)}${sdRow("Menunggu semakan", s.products_review)}${sdRow("Unit terjual", s.units)}${sdRow("Jualan", rm(s.gross_sen))}${sdRow("Bahagian platform", rm(s.platform_sen))}${sdRow("Hak dibayar", rm(s.paid_sen))}</div></section>` : ""}
      ${histBox}
      ${custBox}
      <p class="hint" style="margin:0">Semak: nama & no. IC pada dokumen sama dengan borang · nama akaun bank sama dengan pemilik / perniagaan · SSM aktif (jika berdaftar) · tandatangan sama dengan nama penuh.</p>`;
    const btn = (act, label, cls = "") => `<button class="btn-sm ${cls}" type="button" data-sd="${act}">${label}</button>`;
    const copyBtn = `<a class="btn-sm" href="salinan-perjanjian.html?id=${encodeURIComponent(s.id)}">📄 Salinan perjanjian</a>`;
    $("#sdActions").innerHTML = copyBtn + (s.status === "pending"
      ? btn("feedback", "Tolak / minta lengkapkan", "danger") + (s.bank_verified ? "" : btn("verify_bank", "Sahkan bank")) + `<button class="button primary" type="button" data-sd="approve">Luluskan seller</button>`
      : s.status === "active" ? (s.bank_verified ? "" : btn("verify_bank", "Sahkan bank")) + btn("feedback", "📝 Maklum balas dokumen") + btn("suspend", "Gantung", "danger") + (s.featured ? btn("unfeature", "Tarik lencana") : btn("feature", "⭐ Beri lencana Seller Pilihan")) + '<button class="button primary" type="button" data-close-sd>Tutup</button>'
      : s.status === "suspended" ? btn("reactivate", "Aktifkan semula") + '<button class="button primary" type="button" data-close-sd>Tutup</button>'
      : '<button class="button primary" type="button" data-close-sd>Tutup</button>');
    $("#sdReqBox").hidden = true; $("#sdActions").hidden = false;
    if (!ck.complete && s.status === "pending") $("#sdActions").querySelectorAll('[data-sd="approve"],[data-sd="verify_bank"]').forEach(b => { b.dataset.locked = "1"; b.classList.add("is-locked"); b.title = "Dokumen belum lengkap"; b.textContent = "🔒 " + b.textContent; });
    if (!$("#selDetail").open) $("#selDetail").showModal();
    if (bankDoc && !s.bank_verified && window.IQBankScan) runSellerScan(s, bankDoc);
  }
  async function runSellerScan(s, d) {
    const key = "s:" + s.id + ":" + d.path + ":" + (s.bank_account_no || "");
    const r = await IQBankScan.run(key, async () => {
      const { data, error } = await sb.storage.from("seller-docs").createSignedUrl(d.path, 300);
      if (error) throw error;
      return { url: data.signedUrl, isPdf: /\.pdf$/i.test(d.name || d.path) || /^data:application\/pdf/.test(data.signedUrl) };
    }, s.bank_account_no, s.bank_account_name);
    const box = $("#bscanBox"); if (!box || sdSeller?.id !== s.id) return;
    box.innerHTML = IQBankScan.html(r, s.bank_account_no);
    const rb = box.querySelector("[data-bscan-retry]"); if (rb) rb.onclick = () => { box.innerHTML = IQBankScan.html(null); runSellerScan(s, d); };
  }
  $("#sdBody").addEventListener("click", async e => {
    if (e.target.closest("[data-sd-orders]")) { const id = sdSeller.id; $("#selDetail").close(); fillSellerSelects(); $("#orderSeller").value = id; show("orders"); return; }
    if (e.target.closest("[data-sd-earn]")) { const id = sdSeller.id; $("#selDetail").close(); fillSellerSelects(); $("#earnSeller").value = id; document.querySelector('#selSeg [data-sel="earn"]')?.click(); return; }
    const rn = e.target.closest("[data-rn]");
    if (rn) {
      const act = rn.dataset.rn, s = sdSeller;
      if (act === "reject" && $("#rnRejBox").hidden) { $("#rnRejBox").hidden = false; $("#rnRejNote").focus(); rn.textContent = "Hantar penolakan"; return; }
      const note = act === "reject" ? $("#rnRejNote").value.trim() : null;
      if (act === "reject" && !note) return toast("Tulis sebab permohonan ditolak.", "bad");
      if (act === "approve" && !confirmBox("Tukar nama kedai kepada \"" + s.rename_request.name + "\"?")) return;
      rn.disabled = true;
      try { const r = await arpc("admin_seller_action", { p_id: s.id, p_action: act + "_rename", p_reason: note }); toast(r.message, "good"); $("#selDetail").close(); await loaders.sellers(); }
      catch (err) { fail(err); rn.disabled = false; }
      return;
    }
    const rd = e.target.closest("[data-rndoc]");
    const b = rd || e.target.closest("[data-doc]"); if (!b) return;
    const d = rd ? { path: sdSeller.rename_request.doc_path, name: sdSeller.rename_request.doc_name || "dokumen", label: "SSM — nama baru" } : sdSeller.documents[+b.dataset.doc], v = $("#sdViewer");
    $$(".sd-doc").forEach(x => x.classList.toggle("on", x === b));
    v.hidden = false; v.innerHTML = '<p class="muted">Membuka dokumen…</p>';
    const { data, error } = await sb.storage.from("seller-docs").createSignedUrl(d.path, 300);
    if (error) { v.innerHTML = `<p class="flag">${esc(error.message)}</p>`; return; }
    const url = data.signedUrl, isPdf = /\.pdf$/i.test(d.name) || /^data:application\/pdf/.test(url);
    v.innerHTML = (isPdf ? `<iframe src="${esc(url)}" title="${esc(d.name)}"></iframe>` : `<img src="${esc(url)}" alt="${esc(d.label)}">`) +
      `<div class="toolbar" style="margin-top:8px"><span class="hint">${esc(d.name)} · pautan sah 5 minit</span>${/^https?:/.test(url) ? `<a class="btn-sm" href="${esc(url)}" target="_blank" rel="noopener">Buka saiz penuh ↗</a>` : ""}</div>`;
  });
  // Admin buang gambar banner seller yang tidak sesuai
  $("#selDetail").addEventListener("click", async e => {
    if (!e.target.closest("[data-sd-banner-rm]") || !sdSeller) return;
    if (!(await BD.confirmBox("Buang gambar banner?", "<p style='margin:0'>Halaman kedai " + esc(sdSeller.store_name) + " akan kembali guna warna kedai. Seller boleh muat naik gambar lain.</p>", "Buang banner"))) return;
    try {
      const r = await arpc("admin_seller_clear_banner", { p_id: sdSeller.id });
      if (r.old) { try { await sb.storage.from("product-images").remove([r.old]); } catch {} }
      toast(r.message, "good"); $("#selDetail").close(); await loaders.sellers();
    } catch (err) { fail(err); }
  });
  $("#sdActions").addEventListener("click", async e => {
    if (e.target.closest("[data-close-sd]")) return $("#selDetail").close();
    const b = e.target.closest("[data-sd]"); if (!b) return;
    const act = b.dataset.sd, s = sdSeller;
    if (b.dataset.locked) {
      const ck = window.sellerDocCheck(s, s._emailOk ?? null);
      return BD.confirmBox("Dokumen belum lengkap", ck.missing.length
        ? "<p style='margin:0 0 6px'>Butang ini dikunci kerana perkara berikut belum lengkap:</p><ul style='margin:0;padding-left:20px'>" + ck.missing.map(i => "<li>" + esc(i.label) + "</li>").join("") + "</ul><p style='margin:8px 0 0'>Tekan <b>Tolak / minta lengkapkan</b> untuk beritahu seller apa yang perlu dibetulkan.</p>"
        : "<p style='margin:0'>Menunggu seller membalas permintaan dokumen anda. Butang akan dibuka selepas seller menghantar dokumen.</p>", "Minta seller lengkapkan", false).then(ok => ok && openSellerFeedback(s, "request"));
    }
    if (act === "feedback") return openSellerFeedback(s, "request");
    if (act === "request_info") { $("#sdReqBox").hidden = false; $("#sdActions").hidden = true; $("#sdReqNote").value = ""; $("#sdReqNote").focus(); return; }
    if (act === "suspend") { $("#selDetail").close(); $("#selSuspendTitle").textContent = "Gantung " + s.store_name; $("#selSuspendForm").reason.value = ""; $("#selSuspendForm").dataset.id = s.id; $("#selSuspendDialog").showModal(); return; }
    if (act === "reject" && !confirmBox("Tolak permohonan " + s.store_name + "?")) return;
    if (act === "approve" && !s.bank_verified && !confirmBox("Akaun bank belum disahkan. Luluskan juga? (Payout hanya dibuat selepas bank disahkan.)")) return;
    b.disabled = true;
    try { const r = await arpc("admin_seller_action", { p_id: s.id, p_action: act, p_reason: null }); toast(r.message, "good");
      if (act === "approve") BD.api("welcome-email", { kind: "seller_approved", seller_id: s.id }).then(m => m.sent && toast("E-mel tahniah dihantar kepada seller.", "good")).catch(() => {});
      $("#selDetail").close(); await loaders.sellers(); } // kembali ke senarai
    catch (err) { fail(err); b.disabled = false; }
  });
  $("#sdReqCancel").addEventListener("click", () => { $("#sdReqBox").hidden = true; $("#sdActions").hidden = false; });
  $("#sdReqSend").addEventListener("click", async () => {
    const note = $("#sdReqNote").value.trim(); if (!note) return toast("Tulis apa yang diperlukan.", "bad");
    try { const r = await arpc("admin_seller_action", { p_id: sdSeller.id, p_action: "request_info", p_reason: note }); toast(r.message, "good"); $("#selDetail").close(); await loaders.sellers(); }
    catch (err) { fail(err); }
  });

  // ---------- Maklum balas kepada seller: dokumen tidak lengkap / ditolak ----------
  const SFB_ITEMS = [
    "Salinan IC tiada atau tidak jelas",
    "Nama / no. IC pada dokumen tidak sama dengan borang",
    "Penyata bank tiada atau tidak jelas",
    "Nama pemegang akaun bank tidak sama dengan pemilik / kedai",
    "No. akaun pada penyata tidak sepadan",
    "Sijil SSM tiada / tamat tempoh / nama tidak sama",
    "Alamat tidak lengkap",
    "Maklumat kedai (nama / penerangan) tidak sesuai",
    "Tandatangan perjanjian tidak sama dengan nama penuh",
    "E-mel belum disahkan",
  ];
  const SMISS = { "Salinan IC dimuat naik": 0, "Penyata bank dimuat naik": 2, "Nama pemegang akaun sama dengan pemilik / kedai": 3, "Sijil SSM dimuat naik": 5, "No. SSM diisi": 5,
    "Alamat lengkap": 6, "Perjanjian seller ditandatangani": 8, "E-mel pendaftar disahkan": 9, "Maklumat bank lengkap (bank, nama pemegang, no. akaun)": 4 };
  function openSellerFeedback(s, kind) {
    const ck = window.sellerDocCheck(s, s._emailOk ?? null);
    const pre = new Set(ck.items.filter(i => i.ok === false).map(i => SMISS[i.label]).filter(x => x != null));
    let d = $("#sfbDialog");
    if (!d) { d = document.createElement("dialog"); d.id = "sfbDialog"; d.className = "sheet"; d.style.width = "min(560px,calc(100% - 24px))"; document.body.appendChild(d); }
    d.innerHTML = `<form method="dialog"><div class="sheet-head"><h2>Maklum balas kepada ${esc(s.store_name)}</h2><button type="button" data-fbx aria-label="Tutup">✕</button></div>
      <div class="sheet-body stack">
        <div class="seg fb-kind"><button type="button" data-k="request">📝 Minta lengkapkan dokumen</button>${s.status === "pending" ? `<button type="button" data-k="reject">✕ Tolak permohonan</button>` : ""}</div>
        <p class="hint fb-hint" style="margin:0"></p>
        <div><b style="font-size:13.5px">Perkara yang tidak lengkap / perlu dibetulkan</b><div class="fb-items">${SFB_ITEMS.map((t, i) => `<label class="check-line"><input type="checkbox" name="it" value="${esc(t)}" ${pre.has(i) ? "checked" : ""}> <span>${esc(t)}</span></label>`).join("")}</div></div>
        <label class="field"><span>Mesej / sebab kepada seller</span><textarea name="msg" maxlength="1000" style="min-height:90px" placeholder="cth: Salinan IC kabur dan nombor IC tidak kelihatan. Sila muat naik gambar IC depan yang jelas."></textarea></label>
        <label class="check-line"><input type="checkbox" name="mail" checked> <span>Hantar juga melalui e-mel kepada <b data-noi18n>${esc(s.email || "seller")}</b></span></label>
      </div>
      <div class="sheet-foot"><button class="btn-sm" type="button" data-fbx>Batal</button><button class="button primary" type="submit" id="sfbSend">Hantar maklum balas</button></div></form>`;
    const f = d.querySelector("form"); let k = kind;
    const sync = () => {
      d.querySelectorAll("[data-k]").forEach(b => b.classList.toggle("active", b.dataset.k === k));
      d.querySelector(".fb-hint").textContent = k === "request"
        ? "Seller akan nampak senarai ini di halaman seller dan boleh terus muat naik dokumen yang betul."
        : "Permohonan akan ditolak. Seller nampak sebabnya dan boleh mendaftar semula dengan maklumat yang betul.";
      $("#sfbSend").textContent = k === "request" ? "Hantar maklum balas" : "Tolak & hantar sebab";
      $("#sfbSend").classList.toggle("danger-solid", k === "reject");
    };
    d.onclick = e => { const b = e.target.closest("[data-k]"); if (b) { k = b.dataset.k; sync(); } if (e.target.closest("[data-fbx]")) d.close(); };
    f.onsubmit = async e => {
      e.preventDefault();
      const items = [...f.querySelectorAll("[name=it]:checked")].map(c => c.value), msg = f.msg.value.trim();
      if (!items.length && msg.length < 5) return toast("Pilih sekurang-kurangnya satu perkara atau tulis sebab.", "bad");
      $("#sfbSend").disabled = true;
      try {
        const r = await arpc("admin_seller_feedback", { p_id: s.id, p_kind: k, p_items: items, p_message: msg });
        let note = "";
        if (f.mail.checked) { try { const m = await BD.api("seller-notify", { seller_id: s.id }); note = m.sent ? " E-mel dihantar." : " (E-mel belum dihantar — tetapan Resend belum lengkap.)"; } catch (err) { note = " (E-mel gagal: " + err.message + ")"; } }
        toast(r.message + note, "good"); d.close(); if ($("#selDetail").open) $("#selDetail").close(); await loaders.sellers(); // kembali ke senarai seller
      } catch (err) { fail(err); $("#sfbSend").disabled = false; }
    };
    sync(); d.showModal();
  }

  // ---------- Semakan produk ----------
  const scanOf = p => { const sr = sellers.find(x => x.id === p.seller_id); return IQScreen.scan(p, { commissionPct: sr?.rate?.pct ?? selSet.commission_pct }); };
  function renderReview() {
    const st = $("#revStatus").value, list = sprods.filter(p => !st || p.review_status === st);
    // Ringkasan notifikasi: produk menunggu semakan mengikut keputusan saringan automatik
    const pend = sprods.filter(p => p.review_status === "pending").map(p => ({ p, r: scanOf(p) }));
    let box = $("#revSummary");
    if (!box) { box = document.createElement("div"); box.id = "revSummary"; $("#revRows").closest("table").parentElement.before(box); }
    const n = v => pend.filter(x => x.r.verdict === v).length;
    box.className = "rev-summary";
    const T = IQScreen.T; box.dataset.noi18n = "";
    box.innerHTML = pend.length ? `<div class="rs-head"><b>📦 ${pend.length} ${T("produk menunggu semakan", "product(s) awaiting review")}</b><span class="scr-chip block">⛔ ${n("block")} ${T("berisiko", "risky")}</span><span class="scr-chip warn">⚠️ ${n("warn")} ${T("perlu semak", "to review")}</span><span class="scr-chip ok">✅ ${n("ok")} ${T("bersih", "clean")}</span></div>` +
      `<ul class="rs-list">${pend.sort((a, b) => ({ block: 0, warn: 1, ok: 2 }[a.r.verdict] - { block: 0, warn: 1, ok: 2 }[b.r.verdict])).slice(0, 8).map(({ p, r }) =>
        `<li><button type="button" class="link-btn" data-rev-open="${p.id}">${esc(p.title)}</button> <small class="muted">${esc(p.seller_name || "")} · ${rm(p.price_sen)}</small> ${IQScreen.chip(r)}${r.flags.length ? `<small class="muted"> — ${esc(r.flags.map(f => f.label).join("; "))}</small>` : ""}</li>`).join("")}</ul>`
      : `<div class="rs-head"><b>✅ ${T("Tiada produk menunggu semakan", "No products awaiting review")}</b></div>`;
    $("#revRows").innerHTML = list.length ? list.map(p => {
      const img = imageUrl(p.image_path), r = REV[p.review_status], wk = p.featured_until && new Date(p.featured_until) > new Date();
      return `<tr><td><div class="cell-title"><div class="thumb" style="--c:${esc(p.color)}">${img ? BD.photoHtml(img, p.title) : iconSvg(p.icon)}</div><div><b>${esc(p.title)}</b><small>${esc(p.category)} · ${esc(p.kind === "license" ? (p.app_url || "tiada pautan") : (p.file_name || "tiada fail"))}</small>${p.review_status === "pending" ? IQScreen.chip(scanOf(p)) : ""}</div></div></td>
        <td>${esc(p.seller_name)}<br><small class="muted">${esc(p.seller_code || "")}</small></td><td>${KIND[p.kind] || p.kind}</td><td class="num">${rm(p.price_sen)}</td>
        <td>${p.aff_open ? p.aff_rate_pct + "%" : '<span class="muted">tutup</span>'}</td>
        <td><span class="pill ${r[0]}">${r[1]}</span>${p.review_status === "approved" && !p.active ? '<br><small class="muted">disembunyikan</small>' : ""}${p.review_note ? `<br><small class="muted">${esc(p.review_note)}</small>` : ""}</td>
        <td><div class="act-row"><button class="btn-sm ${p.review_status === "pending" ? "solid" : ""}" type="button" data-rev-open="${p.id}">${p.review_status === "pending" ? "Semak" : "Lihat"}</button>
          ${p.review_status === "approved" && p.active ? (wk ? `<button class="btn-sm" type="button" data-week="${p.id}" data-days="0">Keluarkan dari pilihan</button>` : `<button class="btn-sm" type="button" data-week="${p.id}" data-days="7">⭐ Pilihan minggu ini</button>`) : ""}</div>
          ${wk ? `<small class="muted">pilihan hingga ${DATE.format(new Date(p.featured_until))}</small>` : ""}</td></tr>`;
    }).join("") : '<tr><td colspan="7"><div class="empty-box">Tiada produk dalam senarai ini.</div></td></tr>';
  }
  $("#revStatus").addEventListener("change", renderReview);
  let revP = null, revScan = null;
  document.addEventListener("click", e => { const b = e.target.closest("#revSummary [data-rev-open]"); if (b) openReview(b.dataset.revOpen); });
  window.openProductReview = async id => {
    if (!sprods.some(p => p.id === id)) await loaders.sellers();
    document.querySelector('#selSeg [data-sel="review"]')?.click(); openReview(id);
  };
  $("#revRows").addEventListener("click", async e => {
    const w = e.target.closest("[data-week]");
    if (w) { try { const r = await arpc("admin_product_feature", { p_id: w.dataset.week, p_days: +w.dataset.days }); toast(r.message, "good"); loaders.sellers(); } catch (err) { fail(err); } return; }
    const b = e.target.closest("[data-rev-open]"); if (!b) return;
    openReview(b.dataset.revOpen);
  });
  function openReview(id) {
    window.markAlertsRead?.({ pid: id });
    revP = sprods.find(p => p.id === id); if (!revP) return;
    const p = revP, selRow = sellers.find(x => x.id === p.seller_id), cpct = selRow?.rate?.pct ?? selSet.commission_pct, plat = Math.round(p.price_sen * cpct / 100);
    $("#revTitle").textContent = p.title;
    const rImg = imageUrl(p.image_path);
    revScan = scanOf(p);
    const yt = p.video_url && BD.ytId ? BD.ytId(p.video_url) : null;
    const mediaLinks = [
      ...(p.gallery || []).map((g, i) => `<a class="btn-sm" href="${esc(imageUrl(g))}" target="_blank" rel="noopener">🖼 Gambar ${i + 1}</a>`),
      p.video_url ? `<a class="btn-sm" href="${esc(p.video_url)}" target="_blank" rel="noopener">▶ Video${yt ? " YouTube" : ""} ↗</a>` : "",
      p.demo_url ? `<a class="btn-sm" href="${esc(p.demo_url)}" target="_blank" rel="noopener">🎮 Demo ↗</a>` : ""].filter(Boolean).join("");
    $("#revBody").innerHTML = IQScreen.panel(revScan) +
      `<div class="rev-access"><b>Bahan jualan seller</b><div class="rev-links">
        ${p.kind === "download" && p.file_path ? `<button class="btn-sm solid" type="button" data-rev-file>📄 Buka fail ${(p.extra_files || []).length ? "1" : "produk"}${p.file_name ? " (" + esc(p.file_name) + ")" : ""}</button>` : p.kind === "download" ? '<span class="danger">Tiada fail dimuat naik</span>' : ""}
        ${p.kind === "download" ? (p.extra_files || []).map((f, i) => `<button class="btn-sm solid" type="button" data-rev-xf="${i}">📄 Buka fail ${i + 2} (${esc(f.name || "")})</button>`).join("") : ""}
        ${p.kind === "license" && p.app_url ? `<a class="btn-sm solid" href="${esc(p.app_url)}" target="_blank" rel="noopener">🔗 Buka pautan app ↗</a>` : ""}
        ${mediaLinks || '<span class="hint">Tiada galeri / video / demo.</span>'}
        ${revScan.flags.length ? '<button class="btn-sm" type="button" data-rev-note>✍ Isi nota pembetulan automatik</button>' : ""}</div></div>` +
      (p.title_en || p.description_en ? `<details class="rev-en"><summary>Versi English</summary><p><b>${esc(p.title_en || "—")}</b></p><p>${esc(p.description_en || "—")}</p></details>` : "") +
      `<div class="rev-media"><div class="rev-img" style="--c:${esc(p.color || "#9b7bff")}">${rImg ? BD.photoHtml(rImg, p.title) : iconSvg(p.icon)}</div>
        <div><p style="margin:0 0 10px">${esc(p.description)}</p><div class="rev-links">
          ${!rImg ? '<span class="hint">Tiada gambar — ikon & warna akan dipaparkan.</span>' : ""}</div></div></div>
      <div class="detail-grid">${[["Seller", p.seller_name], ["Jenis", KIND[p.kind]], ["Kategori", p.category], ["Harga", rm(p.price_sen)], ["Bahagian platform " + cpct + "% (kadar seller sekarang)", rm(plat)], ["Affiliate", p.aff_open ? p.aff_rate_pct + "%" : "Tutup"],
        [p.kind === "license" ? "Pautan" : "Fail", p.kind === "license" ? p.app_url : (p.extra_files || []).length ? ((p.extra_files.length + 1) + " fail: " + [p.file_name, ...p.extra_files.map(f => f.name)].join(", ")) : p.file_name], ["Terma lesen", p.licence_note || "—"], ["Dihantar", DATE.format(new Date(p.created_at))]]
        .map(([k, v]) => `<div><span>${k}</span><b>${esc(v || "—")}</b></div>`).join("")}</div>
      <p class="hint" style="margin:0">Semak: fail / pautan boleh dibuka, isi sepadan dengan penerangan, tiada bahan cetak rompak, harga munasabah, sesuai untuk umur sasaran.</p>`;
    $("#revForm").note.value = p.review_note || "";
    $$("#revForm [data-rev]").forEach(x => (x.hidden = false));
    $("#revDialog").showModal();
  }
  $("#revBody").addEventListener("click", async e => {
    if (e.target.closest("[data-rev-note]") && revScan) { $("#revForm").note.value = IQScreen.note(revScan); $("#revForm").note.focus(); return; }
    const xb = e.target.closest("[data-rev-xf]");
    if ((!e.target.closest("[data-rev-file]") && !xb) || !revP) return;
    const fileIdx = xb ? +xb.dataset.revXf + 1 : 0;   // 0 = fail utama, 1..4 = fail tambahan
    const win = window.open("about:blank", "_blank");  // buka tab dahulu supaya tidak disekat pop-up blocker
    try {
      const r = await BD.worker("download-url", { product: revP.id, file: fileIdx });
      if (win) { win.opener = null; win.location.href = r.url; } else location.href = r.url;
    } catch { if (win) win.close(); toast(ready && !/demo/.test(BD.C.supabaseUrl || "") ? "Fail tidak dapat dibuka. Semak fail wujud dalam storan." : "Mod demo: fail sebenar dibuka di sini selepas Supabase disambungkan.", "info"); }
  });
  $("#revForm").addEventListener("click", async e => {
    if (!e.target.closest("[data-rev-del]") || !revP) return;
    if (await window.adminDeleteProduct(revP, () => loaders.sellers())) $("#revDialog").close();
  });
  $$("#revForm [data-rev]").forEach(b => b.addEventListener("click", async () => {
    if (b.dataset.rev === "approve" && revScan && revScan.verdict === "block" &&
        !(await BD.confirmBox("Luluskan produk berisiko?", "<p style='margin:0' data-noi18n>" + IQScreen.T("Semakan automatik menandakan produk ini <b>berisiko</b>: ", "The automatic check marked this product as <b>risky</b>: ") + esc(revScan.flags.filter(f => f.sev === "block").map(f => f.label).join(", ")) + ".</p><p class='muted' style='margin:8px 0 0'>Luluskan hanya jika anda sudah membuka fail dan pasti kandungannya selamat dan sah.</p>", "Saya sudah semak — luluskan"))) return;
    try { const r = await arpc("admin_product_review", { p_id: revP.id, p_action: b.dataset.rev, p_note: $("#revForm").note.value.trim() || null }); $("#revDialog").close(); toast(r.message, "good"); loaders.sellers(); }
    catch (err) { fail(err); }
  }));

  // ---------- Jualan seller ----------
  function renderEarn() {
    const st = $("#earnStatus").value, sid = $("#earnSeller").value, q = $("#earnSearch").value.trim().toLowerCase();
    const list = earns.filter(e => (!st || e.status === st) && (!sid || e.seller_id === sid) && (!q || [e.buyer_name, e.buyer_email, e.order_no, e.title].join(" ").toLowerCase().includes(q)));
    $("#earnRows").innerHTML = list.length ? list.map(e => `<tr><td>${DATE.format(new Date(e.created_at))}</td><td>${esc(e.store_name)}<br><small class="muted">${esc(e.seller_code || "")}</small></td>
      <td>${esc(e.buyer_name || "—")}<br><small class="muted">${esc(e.buyer_email || "")}</small></td>
      <td><b>${esc(e.order_no)}</b><br><small class="muted">${esc(e.title)}${e.note ? " · " + esc(e.note) : ""}</small></td><td class="num">${rm(e.net_sen)}</td><td class="num"><b>${rm(e.platform_sen)}</b></td>
      <td class="num">${e.aff_sen ? rm(e.aff_sen) + `<br><small class="muted">${e.aff_rate}%</small>` : "—"}</td><td class="num">${rm(e.amount_sen)}</td>
      <td><span class="pill ${e.status}">${ESTATUS[e.status]}</span>${e.status === "pending" ? `<br><small class="muted">${DATE.format(new Date(e.mature_at))}</small>` : ""}</td></tr>`).join("")
      : '<tr><td colspan="9"><div class="empty-box">' + (earns.length ? "Tiada jualan sepadan dengan penapis." : "Belum ada jualan produk seller.") + '</div></td></tr>';
  }
  $("#earnStatus").addEventListener("change", renderEarn);
  $("#earnSeller").addEventListener("change", renderEarn);
  $("#earnSearch").addEventListener("input", renderEarn);
  // isi pilihan seller (Jualan & Pesanan)
  window.fillSellerSelects = () => {
    const opts = sellers.filter(s => s.status !== "pending" && s.status !== "rejected").sort((x, y) => x.store_name.localeCompare(y.store_name))
      .map(s => `<option value="${s.id}">${esc(s.store_name)}${s.seller_code ? " · " + esc(s.seller_code) : ""}</option>`).join("");
    for (const [sel, head] of [["#earnSeller", '<option value="">Semua seller</option>'], ["#orderSeller", '<option value="">Semua penjual</option>']]) {
      const el = $(sel), v = el.value; el.innerHTML = head + opts; el.value = v;
    }
  };
  // Pesanan → tapis ikut seller: senarai id pesanan & ringkasan pelanggan
  window.ensureSellerData = async () => {
    if (!sellers.length) { try { [sellers, earns] = await Promise.all([arpc("admin_sellers"), arpc("admin_seller_earnings")]); } catch { return; } }
    fillSellerSelects();
  };
  window.sellerOrderFilter = async sid => {
    await ensureSellerData();
    const sold = earns.filter(e => e.amount_sen > 0 && e.status !== "cancelled");
    const mine = sold.filter(e => e.seller_id === sid), s = sellers.find(x => x.id === sid);
    const cust = new Set(mine.map(e => (e.buyer_email || "").toLowerCase()));
    return { ids: [...new Set(earns.filter(e => e.seller_id === sid).map(e => e.order_id))], name: s ? s.store_name : "",
      hint: `${s ? esc(s.store_name) : "Seller"}: ${cust.size} pelanggan · ${mine.length} unit · jualan ${rm(mine.reduce((x, e) => x + e.net_sen, 0))} · hak seller ${rm(mine.reduce((x, e) => x + e.amount_sen, 0))}. Pesanan yang ada produk lain turut dipaparkan penuh.` };
  };
  $("#selMature").addEventListener("click", async () => {
    try { const r = await arpc("admin_seller_mature"); toast(r.approved ? r.approved + " jualan kini matang." : "Tiada jualan yang baru matang.", "good"); loaders.sellers(); } catch (e) { fail(e); }
  });
  $("#csvEarn").addEventListener("click", () => downloadCsv("jualan-seller.csv", [["Tarikh", "Seller", "ID", "Pelanggan", "E-mel pelanggan", "Pesanan", "Produk", "Harga (RM)", "Platform (RM)", "Affiliate (RM)", "Hak seller (RM)", "Status"],
    ...earns.map(e => [DATE.format(new Date(e.created_at)), e.store_name, e.seller_code, e.buyer_name || "", e.buyer_email || "", e.order_no, e.title, (e.net_sen / 100).toFixed(2), (e.platform_sen / 100).toFixed(2), (e.aff_sen / 100).toFixed(2), (e.amount_sen / 100).toFixed(2), ESTATUS[e.status]])]));

  // ---------- Payout seller ----------
  async function loadPay() {
    try {
      const [pv, list] = await Promise.all([arpc("admin_seller_payout_preview"), arpc("admin_seller_payouts")]);
      spays = list;
      $("#selPayNext").textContent = DATE.format(new Date(pv.next_payout)) + " (minimum " + rm(pv.min_payout_sen) + ")";
      $("#selPayPreview").innerHTML = pv.rows.length ? pv.rows.map(r => `<tr><td><b>${esc(r.name)}</b> <code>${esc(r.code || "")}</code></td><td class="num">${rm(r.amount_sen)}</td><td>${r.ready ? '<span class="pill paid">Sedia dibayar</span>' : `<span class="pill pending">${esc(r.reason)}</span>`}</td></tr>`).join("")
        : '<tr><td colspan="3" class="muted">Tiada baki matang buat masa ini.</td></tr>';
      $("#selPayRows").innerHTML = list.length ? list.map(p => `<tr><td>${DATE.format(new Date(p.created_at))}</td><td>${esc(p.name)}</td><td><code>${esc(p.ref)}</code></td><td>${esc(p.bank_name)} ····${esc(p.bank_last4)}<br><small class="muted">${esc(p.bank_account_name)}</small></td>
        <td class="num">${p.earning_count}</td><td class="num"><b>${rm(p.amount_sen)}</b></td><td><span class="pill ${p.status}">${{ paid: "Dibayar", pending: "Perlu dipindah", failed: "Gagal" }[p.status]}</span></td>
        <td>${p.status === "pending" ? `<button class="btn-sm solid" type="button" data-sp="${p.id}">Tandakan</button>` : ""}</td></tr>`).join("")
        : '<tr><td colspan="8"><div class="empty-box">Belum ada payout seller.</div></td></tr>';
    } catch (e) { fail(e); }
  }
  $("#runSelPayout").addEventListener("click", async () => {
    try {
      const r = await arpc("admin_run_seller_payout");
      toast(r.paid.length ? r.paid.length + " payout seller disediakan (" + rm(r.paid.reduce((x, p) => x + p.amount_sen, 0)) + ")." : "Tiada seller yang layak dibayar sekarang.", "good");
      loaders.sellers();
    } catch (e) { fail(e); }
  });
  $("#csvSelBank").addEventListener("click", () => {
    const rows = spays.filter(p => p.status === "pending");
    if (!rows.length) return toast("Tiada payout seller untuk dipindahkan.");
    downloadCsv("payout-seller.csv", [["Nama penerima", "Bank", "No. akaun", "Jumlah (RM)", "Rujukan", "E-mel"], ...rows.map(p => [p.bank_account_name, p.bank_name, p.bank_account_no, (p.amount_sen / 100).toFixed(2), p.ref, p.email])]);
  });
  $("#selPayRows").addEventListener("click", e => {
    const b = e.target.closest("[data-sp]"); if (!b) return;
    const p = spays.find(x => x.id === b.dataset.sp), f = $("#selPayForm");
    f.dataset.id = p.id; $("#spRef").value = ""; $("#spTitle").textContent = "Payout " + p.name;
    $("#spInfo").innerHTML = [["Penerima", p.bank_account_name], ["Bank", p.bank_name], ["No. akaun", p.bank_account_no], ["Jumlah", rm(p.amount_sen)]].map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`).join("");
    $("#selPayDialog").showModal();
  });
  async function markSel(status) {
    const f = $("#selPayForm");
    try { const r = await arpc("admin_seller_payout_mark", { p_id: f.dataset.id, p_status: status, p_ref: $("#spRef").value.trim() || null }); $("#selPayDialog").close(); toast(r.message, "good"); loaders.sellers(); }
    catch (e) { fail(e); }
  }
  $("#selPayForm").addEventListener("submit", e => { e.preventDefault(); markSel("paid"); });
  $("#spFail").addEventListener("click", () => markSel("failed"));

  // ---------- Tetapan ----------
  async function loadSet() {
    try {
      const st = await arpc("admin_seller_settings"), f = $("#selSetForm");
      ["hold_days", "payout_day", "aff_min_pct", "aff_max_pct", "intro_pct", "intro_days"].forEach(k => (f[k].value = st[k] ?? ""));
      const t = st.tiers || [{ min_sen: 0, pct: st.commission_pct }];
      [0, 1, 2].forEach(i => { f["t" + i + "_pct"].value = t[i] ? t[i].pct : ""; if (i) f["t" + i + "_min"].value = t[i] ? (t[i].min_sen / 100).toFixed(0) : ""; });
      introPreview();
      f.min_payout.value = (st.min_payout_sen / 100).toFixed(2);
      const pf = st.platform || {}; ["legal_name", "ssm_no", "address", "email", "domain"].forEach(k => (f["pf_" + k].value = pf[k] || ""));
    } catch (e) { fail(e); }
  }
  // Pratonton promosi seller baharu
  function introPreview() {
    const f = $("#selSetForm"); if (!f || !f.intro_pct) return;
    const ip = parseInt(f.intro_pct.value || "0", 10), days = parseInt(f.intro_days.value || "0", 10), base = parseInt(f.t0_pct.value || "0", 10);
    const box = $("#introPreview"); if (!box) return;
    if (!ip || !days) { box.className = "intro-preview off"; box.innerHTML = "Tiada promosi. Seller baharu terus ikut komisen bertingkat (bermula " + (base || "—") + "%)."; return; }
    const inWin = sellers.filter(s => s.status === "active" && s.approved_at && Date.now() - new Date(s.approved_at) < days * 864e5).length;
    box.className = "intro-preview" + (ip >= base ? " warn" : "");
    box.innerHTML = ip >= base
      ? "⚠ Kadar pengenalan " + ip + "% tidak lebih rendah daripada kadar asas " + base + "% — seller baharu tidak mendapat apa-apa kelebihan. Turunkan kadar pengenalan, atau letak 0."
      : "Seller baharu bayar komisen <b>" + ip + "%</b> (terima <b>" + (100 - ip) + "%</b>) untuk <b>" + days + " hari</b> pertama selepas diluluskan, kemudian ikut kadar bertingkat (" + base + "% → lebih rendah).<br><span class=\"hint\">Terpakai kepada pesanan baharu. " + inWin + " seller aktif sekarang masih dalam tempoh " + days + " hari pertama dan akan menikmati kadar ini.</span>";
  }
  $("#selSetForm").addEventListener("input", e => { if (["intro_pct", "intro_days", "t0_pct"].includes(e.target.name)) introPreview(); });
  $("#selSetForm").addEventListener("click", e => {
    const b = e.target.closest("[data-intro]"); if (!b) return;
    const [p, d] = b.dataset.intro.split(","), f = $("#selSetForm"); f.intro_pct.value = p; f.intro_days.value = d; introPreview();
  });
  $("#selSetForm").addEventListener("submit", async e => {
    e.preventDefault(); const f = e.target, n = k => parseInt(f[k].value, 10);
    try {
      const tiers = [{ min_sen: 0, pct: n("t0_pct") }];
      [1, 2].forEach(i => { if (f["t" + i + "_pct"].value && f["t" + i + "_min"].value) tiers.push({ min_sen: Math.round(parseFloat(f["t" + i + "_min"].value) * 100), pct: n("t" + i + "_pct") }); });
      const platform = Object.fromEntries(["legal_name", "ssm_no", "address", "email", "domain"].map(k => [k, f["pf_" + k].value.trim()]));
      await arpc("admin_seller_settings", { p_settings: { platform, tiers, intro_pct: n("intro_pct") || 0, intro_days: n("intro_days") || 0, hold_days: n("hold_days"), payout_day: n("payout_day"), aff_min_pct: n("aff_min_pct"), aff_max_pct: n("aff_max_pct"), min_payout_sen: Math.round(parseFloat(f.min_payout.value) * 100) } });
      toast("Tetapan marketplace disimpan.", "good"); loaders.sellers();
    } catch (err) { fail(err); }
  });
})();
