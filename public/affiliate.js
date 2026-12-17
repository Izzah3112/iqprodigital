// IQ Pro Digital — halaman affiliate (permohonan + dashboard)
const { sb, ready, esc, rm, $, api, toast, iconSvg, priceOf } = BD;
const DATE = new Intl.DateTimeFormat("ms-MY", { day: "numeric", month: "short", year: "numeric" });
const VIEWS = ["vLogin", "vApply", "vStatus", "vDash"];
const show = id => VIEWS.forEach(v => ($("#" + v).hidden = v !== id));
const CSTATUS = { pending: "Pending", approved: "Diluluskan", paid: "Dibayar", cancelled: "Dibatalkan" };
const BANKS = ["Maybank", "CIMB Bank", "Public Bank", "RHB Bank", "Hong Leong Bank", "AmBank", "Bank Islam", "Bank Rakyat", "BSN", "Affin Bank", "Alliance Bank", "Bank Muamalat", "Agrobank"];
const shopUrl = (code, slug) => { const u = new URL("index.html", location.href); u.searchParams.set("ref", code); if (slug) u.searchParams.set("p", slug); return u.href; };

async function copy(text, label) {
  if (await BD.copyText(text)) toast(label + " disalin.", "good");
  else toast("Salin secara manual: " + text);
}

async function rpc(name, args) {
  const { data, error } = await sb.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
}

function renderTerms(st) {
  $("#termsList").innerHTML = [
    "Komisen " + st.rate_pct + "% daripada nilai jualan produk IQ Pro Digital selepas diskaun. Produk seller yang dibuka kepada affiliate ikut kadar yang ditetapkan seller (dipaparkan di dashboard).",
    "Komisen direkodkan selepas bayaran pelanggan disahkan.",
    "Komisen diluluskan selepas tempoh perlindungan refund " + st.hold_days + " hari.",
    "Yuran keahlian " + rm(st.membership_fee_sen) + " setahun, dibayar sebaik sahaja mendaftar. Dashboard affiliate dan kod referral dibuka selepas yuran dibayar, dan kekal aktif sepanjang keahlian aktif.",
    "Akaun bank disahkan oleh admin berdasarkan penyata bank yang dimuat naik. Komisen hanya dipindahkan ke akaun bank yang telah disahkan.",
    ...(st.member_discount_pct ? ["Diskaun ahli " + st.member_discount_pct + "% untuk produk yang belum ada dalam akses anda (produk IQ Pro Digital baharu dan produk seller) semasa keahlian aktif. Diskaun dikira automatik semasa checkout dan tidak boleh digabung dengan kod diskaun lain — yang lebih jimat digunakan."] : []),
    "Keahlian memberi akses kepada semua produk IQ Pro Digital yang sedia ada pada tarikh bayaran / renew (tidak termasuk produk seller). Produk baharu selepas itu dibeli berasingan atau masuk semasa renew.",
    "Komisen dipindahkan ke akaun bank anda pada " + st.payout_day + " haribulan setiap bulan (minimum " + rm(st.min_payout_sen) + "). Akaun bank perlu disahkan admin dahulu.",
    "Pesanan yang di-refund — komisen dibatalkan atau ditolak semula.",
    "Pembelian menggunakan kod sendiri tidak layak komisen.",
    "Akaun affiliate kekal aktif sepanjang tempoh keahlian (1 tahun) walaupun tiada jualan. Akaun dikira tidak aktif hanya selepas keahlian tamat dan tidak diperbaharui.",
    "Spam, maklumat palsu atau penipuan boleh menyebabkan akaun digantung.",
  ].map(t => "<li>" + esc(t) + "</li>").join("");
  $("#termsList2").innerHTML = $("#termsList").innerHTML;
}

let curAff = null;
function renderStatus(a) {
  curAff = a;
  const M = {
    pending: ["⏳", "Permohonan sedang disemak", "Terima kasih, " + (a.full_name || "") + ". Admin akan menyemak permohonan anda. Selepas diluluskan, anda bayar yuran keahlian dan dashboard affiliate terus dibuka."],
    rejected: ["✕", "Permohonan tidak diluluskan", "Maaf, permohonan affiliate anda tidak diluluskan buat masa ini. Hubungi kami jika anda mempunyai pertanyaan."],
    suspended: ["!", "Akaun affiliate digantung", "Kod " + (a.code || "") + " tidak lagi boleh digunakan untuk pembelian baharu" + (a.suspended_reason ? " (sebab: " + a.suspended_reason + ")" : "") + ". Baki komisen ditahan sehingga semakan selesai."],
  }[a.status];
  $("#stIcon").textContent = M[0]; $("#stTitle").textContent = M[1]; $("#stText").textContent = M[2];
  // Maklum balas admin (dokumen tidak lengkap / sebab ditolak)
  const fb = (a.feedback || []).filter(f => f.by === "admin").pop();
  const needFix = a.status === "pending" && a.bank_doc_note, rejected = a.status === "rejected";
  if (rejected) $("#stText").textContent = "Maaf, permohonan affiliate anda tidak diluluskan. Sila semak sebab di bawah — anda boleh mendaftar semula dengan maklumat yang betul.";
  if (needFix) { $("#stIcon").textContent = "📝"; $("#stTitle").textContent = "Dokumen perlu dilengkapkan"; $("#stText").textContent = "Admin telah menyemak permohonan anda. Sila betulkan perkara di bawah dan hantar semula."; }
  $("#stFeedback").hidden = !(fb && (needFix || rejected));
  if (fb) $("#stFeedback").innerHTML = feedbackHtml(fb);
  $("#fixForm").hidden = !needFix;
  if (needFix) {
    const f = $("#fixForm"); fillBanks(f.bank_name);
    f.full_name.value = a.full_name || ""; f.phone.value = a.phone || ""; f.promo_channel.value = a.promo_channel || "";
    f.bank_name.value = a.bank_name || ""; f.bank_account_name.value = a.bank_account_name || a.full_name || ""; f.bank_account_no.value = "";
    $("#fixAccHint").textContent = a.bank_account_last4 ? "sekarang ····" + a.bank_account_last4 + " — biarkan kosong jika betul" : "";
    const t = [...((fb && fb.items) || []), (fb && fb.message) || "", a.bank_doc_note || ""].join(" ").toLowerCase();
    $("#fixProfile").open = /nama penuh|telefon|saluran|promosi/.test(t);
    $("#fixBank").open = /bank|penyata|akaun|pemegang/.test(t) || !$("#fixProfile").open;
  }
  $("#reJoin").hidden = !rejected;
  show("vStatus");
}
function feedbackHtml(fb) {
  return '<div class="fb-title">📨 Maklum balas daripada admin <time>' + DATE.format(new Date(fb.at)) + "</time></div>" +
    ((fb.items || []).length ? '<b class="fb-lbl">Perkara yang perlu dibetulkan:</b><ul>' + fb.items.map(i => "<li>" + esc(i) + "</li>").join("") + "</ul>" : "") +
    (fb.message ? '<b class="fb-lbl">Mesej admin:</b><p>' + esc(fb.message) + "</p>" : "");
}
function fillBanks(sel) {
  if (sel.options.length > 1) return;
  const src = $("#applyForm").bank_name;
  [...src.options].slice(1).forEach(o => sel.add(new Option(o.text, o.value)));
}
$("#fixForm").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target, b = f.querySelector("[type=submit]"); b.disabled = true; b.textContent = "Menghantar…";
  try {
    const a = curAff || {}, info = {};
    ["full_name", "phone", "promo_channel", "bank_name", "bank_account_name", "bank_account_no"].forEach(k => { const v = (f[k].value || "").trim(); if (v && v !== String(a[k] || "")) info[k] = v; });
    const doc = f.bank_doc.files[0] ? await uploadBankDoc(f.bank_doc.files[0]) : null;
    const r = await rpc("affiliate_resubmit", { p_info: info, p_bank_doc: doc });
    toast(r.message, "good"); f.reset(); load();
  } catch (err) { toast(err.message, "bad"); }
  b.disabled = false; b.textContent = "Hantar pembetulan";
});
$("#reJoin").addEventListener("click", async () => {
  const st = await publicSettings(); renderTerms(st); setGuest(false);
  const s = await BD.session(); $("#applyForm").full_name.value = s?.user?.user_metadata?.full_name || "";
  show("vApply"); BD.fillAcctEmail(); window.scrollTo({ top: 0, behavior: "smooth" });
});

function renderMember(m, a) {
  const card = $("#memberCard");
  const D = iso => DATE.format(new Date(iso));
  const T = {
    unpaid: ["Aktifkan kod anda", "Pendaftaran anda berjaya. Bayar yuran tahunan untuk mengaktifkan kod " + a.code + " dan dapatkan akses kepada semua produk sedia ada."],
    active: ["Keahlian aktif", "Kod " + a.code + " aktif dan anda boleh guna semua produk dalam akses keahlian di halaman Akaun."],
    expiring: ["Keahlian tamat dalam " + m.days_left + " hari", "Renew sekarang supaya kod anda kekal aktif. Tempoh baharu bermula selepas tarikh tamat semasa, dan produk baharu sejak bayaran lepas turut dimasukkan."],
    expired: ["Keahlian telah tamat", "Kod " + a.code + " tidak boleh digunakan untuk jualan baharu dan akses produk keahlian ditutup. Komisen yang sudah diperoleh tetap dibayar. Renew untuk aktifkan semula."],
  }[m.state];
  card.className = "card member-card " + (m.state === "active" ? "ok" : "due");
  $("#mTitle").textContent = T[0]; $("#mText").textContent = T[1];
  $("#mFee").textContent = rm(m.fee_sen) + " / tahun";
  $("#mAccess").textContent = m.active ? m.access_count + " produk (sedia ada " + D(m.access_cutoff) + ")" : "—";
  $("#mExp").textContent = m.expires_at ? D(m.expires_at) : "—";
  $("#payMember").hidden = !m.can_pay;
  $("#payMember").textContent = (m.state === "unpaid" ? "Bayar " : "Renew ") + rm(m.fee_sen) + " — FPX / kad";
  $("#openLib").hidden = !m.active;
  $("#mHint").textContent = m.can_pay ? "Bayaran tahunan. Selepas bayaran disahkan, akses dibuka serta-merta." : m.active ? "Renew dibuka 30 hari sebelum tamat." : "";
}

$("#payMember").addEventListener("click", async e => {
  const b = e.currentTarget; b.disabled = true; const t = b.textContent; b.textContent = "Menyediakan bayaran…";
  try { const r = await api("affiliate-membership", {}); location.href = r.redirect; }
  catch (err) { toast(err.message, "bad"); b.disabled = false; b.textContent = t; }
});

// Belum bayar yuran pertama → hanya skrin bayaran dipaparkan; dashboard dikunci
function renderGate(d) {
  const a = d.affiliate, m = d.membership;
  renderMember(m, a);
  $("#vDash").classList.add("locked");
  let g = $("#payGate");
  if (!g) { g = document.createElement("div"); g.id = "payGate"; g.className = "pay-gate"; $("#memberCard .member-main").prepend(g); }
  g.innerHTML = '<ol class="gate-steps"><li class="done"><b>✓</b> Daftar akaun</li><li class="done"><b>✓</b> Borang affiliate</li><li class="now"><b>3</b> Bayar yuran keahlian</li><li><b>4</b> Dashboard dibuka</li></ol>';
  $("#mTitle").textContent = "Langkah terakhir: aktifkan keahlian";
  $("#mText").textContent = "Tahniah " + (a.full_name || "") + ", pendaftaran affiliate anda berjaya! Bayar yuran keahlian " + rm(m.fee_sen) + " untuk membuka dashboard affiliate, mengaktifkan kod referral " + a.code + " dan mendapat akses kepada semua produk IQ Pro Digital sedia ada.";
  $("#pageTitle").textContent = "Aktifkan keahlian affiliate";
  $("#pageSub").textContent = "Dashboard affiliate dibuka sebaik sahaja bayaran disahkan.";
  show("vDash");
}

// ---- Notifikasi & status affiliate (bank disahkan, komisen dibayar, jualan baharu, keahlian) ----
function renderNotif(d) {
  const a = d.affiliate, m = d.membership || {}, box = $("#affNotif");
  const L4 = (a.bank_name || "") + " ····" + (a.bank_account_last4 || "");
  const N = [];
  const add = (ic, cls, title, text, at, key) => at && N.push({ ic, cls, title, text, at: new Date(at).getTime(), key });
  (d.payouts || []).forEach(p => {
    if (p.status === "paid") add("💸", "good", "Komisen " + rm(p.amount_sen) + " telah dibayar", "Dipindahkan ke " + (p.bank_name || "") + " ····" + (p.bank_last4 || "") + (p.ref ? " · rujukan " + p.ref : "") + ".", p.paid_at || p.created_at);
    else if (p.status === "pending") add("🏦", "", "Payout " + rm(p.amount_sen) + " sedang diproses", "Wang akan dipindahkan ke " + (p.bank_name || "") + " ····" + (p.bank_last4 || "") + " dalam masa terdekat.", p.created_at);
    else add("❌", "bad", "Payout " + rm(p.amount_sen) + " gagal", "Semak maklumat bank anda atau hubungi admin.", p.created_at);
  });
  (d.commissions || []).forEach(c => {
    if (c.is_adjustment) return;
    if (c.status === "cancelled") add("↩️", "bad", "Komisen " + rm(c.amount_sen) + " dibatalkan", "Pesanan " + (c.order_no || "") + (c.note ? " — " + c.note : " telah di-refund."), c.created_at);
    else {
      add("🛒", "", "Jualan baharu! Komisen " + rm(c.amount_sen), "Pesanan " + (c.order_no || "") + " menggunakan kod anda.", c.created_at);
      if (c.status === "approved" || c.status === "paid") add("👍", "", "Komisen " + rm(c.amount_sen) + " diluluskan", "Pesanan " + (c.order_no || "") + " melepasi tempoh refund dan masuk ke baki payout.", c.mature_at);
    }
  });
  if (a.bank_verified) add("✅", "good", "Akaun bank disahkan", "Komisen akan dipindahkan ke " + L4 + ".", a.bank_verified_at || a.approved_at);
  else if (a.bank_doc_note) add("⚠️", "bad", "Admin minta kemas kini akaun bank", a.bank_doc_note + " — hantar semula maklumat bank dan penyata di bahagian Akaun bank penerima.", a.bank_note_at || Date.now(), "bank-note-" + a.bank_doc_note);
  else if (a.bank_doc_path) add("⏳", "", "Akaun bank sedang disemak admin", "Admin sedang membandingkan penyata dengan " + L4 + ".", a.bank_doc_uploaded_at || a.created_at);
  if (m.paid_at) add("🎉", "good", "Keahlian aktif — kod " + a.code + " sudah boleh digunakan", "Kongsi pautan referral anda untuk mula menjana komisen.", m.paid_at);
  if (m.state === "expiring") add("⏰", "bad", "Keahlian tamat dalam " + m.days_left + " hari", "Renew supaya kod anda kekal aktif.", Date.now() - 1, "expiring-" + m.expires_at);
  if (m.state === "expired") add("⏰", "bad", "Keahlian telah tamat", "Renew untuk mengaktifkan semula kod " + a.code + ".", m.expires_at);
  N.sort((x, y) => y.at - x.at);

  // Status baca setiap mesej: biru = belum dibaca, putih = sudah dibaca (tekan mesej untuk baca)
  const key = "iq_aff_seen_" + a.id; let seen = 0; try { seen = +localStorage.getItem(key) || 0; } catch {}
  const RKEY = "iq_aff_read_" + a.id; let read = []; try { read = JSON.parse(localStorage.getItem(RKEY)) || []; } catch {}
  const nid = n => n.key || n.title + "|" + n.at;
  const isNew = n => n.at > seen && !read.includes(nid(n));
  const unread = N.filter(isNew).length;
  const tb = $("#ntTabBadge"); if (tb) { tb.textContent = unread > 99 ? "99+" : unread; tb.hidden = !unread; }
  const bankSt = a.bank_verified ? ["good", "✓ Disahkan"] : a.bank_doc_note ? ["bad", "Perlu tindakan"] : a.bank_doc_path ? ["", "Sedang disemak"] : ["bad", "Tiada penyata"];
  const memSt = m.active ? ["good", "✓ Aktif"] : ["bad", m.state === "expired" ? "Tamat" : "Belum bayar"];
  const all = box.dataset.all === "1";
  box.innerHTML = '<div class="nt-head"><h2>🔔 Notifikasi' + (unread ? ' <span class="nt-badge">' + unread + " baharu</span>" : "") + "</h2>" +
    (unread ? '<span class="hint nt-hint">Tekan mesej untuk tandakan sudah dibaca</span>' : "") + "</div>" +
    '<div class="nt-status"><div><span>Keahlian</span><b class="' + memSt[0] + '">' + memSt[1] + '</b></div><div><span>Kod referral</span><b class="' + (m.active ? "good" : "bad") + '" data-noi18n>' + esc(a.code || "—") + "</b></div>" +
    '<div><span>Akaun bank</span><b class="' + bankSt[0] + '">' + bankSt[1] + "</b></div></div>" +
    (N.length ? '<ul class="nt-list">' + N.slice(0, all ? 50 : 5).map((n, i) => '<li class="' + n.cls + (isNew(n) ? " new" : "") + '" data-nt-i="' + i + '"' + (isNew(n) ? ' role="button" tabindex="0"' : "") + '><span class="nt-ic">' + n.ic + "</span><div><b>" + esc(n.title) + "</b><small>" + esc(n.text) + "</small></div><time>" + DATE.format(new Date(n.at)) + "</time></li>").join("") + "</ul>" +
      (N.length > 5 ? '<button class="link-btn" type="button" data-nt-all>' + (all ? "Tunjuk kurang" : "Lihat semua (" + N.length + ")") + "</button>" : "")
      : '<p class="muted" style="margin:0">Tiada notifikasi lagi.</p>');
  box.onclick = e => {
    const li = e.target.closest("li.new[data-nt-i]");
    if (li) { const n = N[+li.dataset.ntI]; if (n) { read.push(nid(n)); try { localStorage.setItem(RKEY, JSON.stringify(read.slice(-300))); } catch {} renderNotif(d); } }
    if (e.target.closest("[data-nt-all]")) { box.dataset.all = all ? "" : "1"; renderNotif(d); }
  };
  // Pop-up sekali untuk komisen yang baru dibayar
  box.onkeydown = e => { if ((e.key === "Enter" || e.key === " ") && e.target.matches("li.new")) { e.preventDefault(); e.target.click(); } };
  const paidNew = N.find(n => n.ic === "💸" && isNew(n));
  if (paidNew && !box.dataset.toasted) { box.dataset.toasted = "1"; toast("💸 " + paidNew.title + ". " + paidNew.text, "good"); }
}

async function renderDash(d) {
  const a = d.affiliate, s = d.stats, st = d.settings;
  if (d.membership && d.membership.state === "unpaid") return renderGate(d);
  $("#vDash").classList.remove("locked"); $("#payGate")?.remove();
  renderMember(d.membership, a);
  renderNotif(d);
  $("#pageTitle").textContent = "Dashboard affiliate";
  $("#pageSub").textContent = "Selamat datang, " + a.full_name + ". Pantau klik, jualan dan komisen anda di sini.";
  $("#dCode").textContent = a.code;
  const link = shopUrl(a.code);
  $("#dLink").value = link;
  if (window.renderAffKpi) window.renderAffKpi(a.code);
  $("#shareWa").href = "https://wa.me/?text=" + encodeURIComponent("Bahan digital untuk belajar & berkarya di IQ Pro Digital 👇\n" + link + "\nGuna kod " + a.code + " semasa checkout.");
  $("#copyCode").onclick = () => copy(a.code, "Kod referral");
  $("#bankWarn").hidden = a.bank_verified;
  const lastFb = (a.feedback || []).filter(f => f.by === "admin" && f.kind === "request").pop();
  if (a.bank_doc_note && lastFb) { $("#bankWarn").innerHTML = feedbackHtml(lastFb) + '<p style="margin:8px 0 0">Sila hantar semula maklumat bank dan penyata yang betul di bahagian <b>Akaun bank penerima</b> (bawah).</p>'; $("#bankWarn").classList.add("bad"); }
  else $("#bankWarn").textContent = a.bank_doc_note
    ? "Admin minta anda kemas kini akaun bank: " + a.bank_doc_note + " — sila hantar semula maklumat bank dan penyata yang betul di bahagian Akaun bank penerima (bawah)."
    : !a.bank_doc_path ? "Sila muat naik penyata bank di bahagian Akaun bank penerima (bawah). Komisen tetap direkodkan, tetapi bayaran hanya dibuat selepas akaun bank disahkan."
    : "Akaun bank anda sedang disemak oleh admin berdasarkan penyata yang dimuat naik. Komisen tetap direkodkan, dan bayaran dibuat selepas akaun bank disahkan.";
  $("#bankWarn").classList.toggle("bad", !!a.bank_doc_note);

  $("#sClicks").textContent = s.clicks.toLocaleString("ms-MY");
  $("#sOrders").textContent = s.orders;
  $("#sConv").textContent = "kadar penukaran " + s.conversion + "%";
  $("#sSales").textContent = rm(s.sales_sen);
  $("#sRate").textContent = st.rate_pct + "%";
  $("#sPending").textContent = rm(s.pending_sen);
  $("#sHold").textContent = "menunggu " + st.hold_days + " hari";
  $("#sApproved").textContent = rm(s.approved_sen);
  $("#sPaid").textContent = rm(s.paid_sen);
  $("#sNext").textContent = DATE.format(new Date(st.next_payout));
  $("#sMin").textContent = "minimum " + rm(st.min_payout_sen);

  const pct = Math.max(0, Math.min(100, (s.approved_sen / st.min_payout_sen) * 100));
  $("#pBar").style.width = pct + "%";
  $("#pText").textContent = s.approved_sen >= st.min_payout_sen
    ? (a.bank_verified ? "Baki " + rm(s.approved_sen) + " akan dibayar pada " + DATE.format(new Date(st.next_payout)) + "." : "Baki sudah melepasi minimum — menunggu pengesahan akaun bank.")
    : "Lagi " + rm(st.min_payout_sen - s.approved_sen) + " komisen diluluskan untuk mencapai minimum payout. Baki di bawah minimum dibawa ke bulan berikutnya.";

  // produk untuk dipromosikan
  const { data: prods } = await sb.from("products").select("id,slug,title,price_sen,sale_price_sen,sale_ends_at,icon,color,seller_id,seller_name,aff_open,aff_rate_pct").eq("active", true);
  // Produk seller hanya disenaraikan jika seller membukanya kepada affiliate; kadar ikut tetapan seller.
  $("#prodLinks").innerHTML = (prods || []).filter(p => !p.seller_id || p.aff_open).map(p => {
    const price = priceOf(p), rate = p.seller_id ? p.aff_rate_pct : st.rate_pct;
    return '<div class="prod-link"><span class="thumb" style="--c:' + esc(p.color) + '">' + iconSvg(p.icon) + "</span><div><b>" + esc(p.title) + "</b><small>" + (p.seller_id ? "Seller: " + esc(p.seller_name) + " · " : "") + rm(price) +
      " · komisen " + rate + "% ≈ " + rm(Math.round(price * rate / 100)) + '</small></div><button class="btn-sm" type="button" data-plink="' + esc(shopUrl(a.code, p.slug)) + '">Salin pautan</button></div>';
  }).join("") || '<p class="muted">Tiada produk aktif.</p>';

  const texts = [
    "Nak bahan belajar yang menyeronokkan untuk anak? 📚✨\nLembaran kerja, game pendidikan & e-book — semuanya digital, terus boleh guna.\n👉 " + link + "\nGuna kod " + a.code + " semasa checkout.",
    "Cikgu & ibu bapa, jimat masa sediakan bahan! 🧠\nKoleksi lembaran kerja dan game matematik siap guna di IQ Pro Digital.\nKod referral: " + a.code + "\n" + link,
  ];
  $("#promoTexts").innerHTML = texts.map((t, i) => '<p class="promo-text">' + esc(t) + '</p><button class="btn-sm" type="button" data-ptext="' + i + '" style="margin-bottom:16px">Salin teks</button>').join("");
  $("#promoTexts").onclick = e => { const b = e.target.closest("[data-ptext]"); if (b) copy(texts[b.dataset.ptext], "Teks promosi"); };

  $("#comRows").innerHTML = d.commissions.length ? d.commissions.map(c =>
    "<tr><td>" + DATE.format(new Date(c.created_at)) + "</td><td><b>" + esc(c.order_no) + "</b>" + (c.note ? '<br><small class="muted">' + esc(c.note) + "</small>" : "") + BD.comBreakdown(c) + '</td><td class="num">' + rm(c.base_sen) +
    '</td><td class="num"><b>' + rm(c.amount_sen) + '</b></td><td><span class="pill ' + c.status + '">' + CSTATUS[c.status] + "</span></td><td>" +
    (c.status === "pending" ? DATE.format(new Date(c.mature_at)) : "—") + "</td></tr>").join("")
    : '<tr><td colspan="6" class="muted">Belum ada komisen. Kongsi pautan anda untuk mula.</td></tr>';

  $("#payRows").innerHTML = d.payouts.length ? d.payouts.map(p =>
    "<tr><td>" + DATE.format(new Date(p.created_at)) + "</td><td><code>" + esc(p.ref) + "</code></td><td>" + esc(p.method) + " ····" + esc(p.bank_last4 || "") +
    '</td><td class="num"><b>' + rm(p.amount_sen) + '</b></td><td><span class="pill ' + ({ paid: "paid", pending: "pending", failed: "failed" }[p.status]) + '">' + ({ paid: "Dibayar", pending: "Dalam proses", failed: "Gagal" }[p.status]) + "</span></td></tr>").join("")
    : '<tr><td colspan="5" class="muted">Belum ada pembayaran.</td></tr>';

  $("#bankNow").innerHTML = "Semasa: <b>" + esc(a.bank_name) + " ····" + esc(a.bank_account_last4) + "</b> (" + esc(a.bank_account_name) + ") — " +
    (a.bank_verified ? '<span class="pill paid">Disahkan</span>' : '<span class="pill pending">Belum disahkan</span>');
  $("#bankSel").innerHTML = BANKS.map(b => "<option" + (b === a.bank_name ? " selected" : "") + ">" + b + "</option>").join("");
  $("#bankForm").bank_account_name.value = a.bank_account_name || "";
  BD.profileEditor($("#profileBox"), { role: "affiliate", data: a, onSaved: load });
  show("vDash");
}

// ---- Pelawat: "Daftar sebagai affiliate" — akaun + maklumat affiliate + penyata dalam satu borang ----
let guest = false, pubSt = null;
async function publicSettings() {
  if (pubSt) return pubSt;
  try { const { data, error } = await sb.rpc("affiliate_public_settings"); if (!error && data) pubSt = data; } catch {}
  return pubSt || { rate_pct: 20, hold_days: 14, min_payout_sen: 5000, payout_day: 5, membership_fee_sen: 7990, membership_days: 365 };
}
function setGuest(on) {
  guest = on; const f = $("#applyForm");
  f.querySelector("[data-guest]").hidden = !on;
  f.querySelector("[data-acct-email]").hidden = on;
  f.querySelectorAll("[data-greq]").forEach(i => (i.required = on));
}
$("#goJoin").addEventListener("click", async () => {
  const st = await publicSettings();
  renderTerms(st); setGuest(true);
  $("#applyForm [type=submit]").textContent = "Daftar & bayar " + rm(st.membership_fee_sen);
  $("#pageTitle").textContent = "Daftar sebagai affiliate";
  $("#pageSub").textContent = "Satu borang sahaja: akaun, maklumat bank & penyata, kemudian terus ke bayaran.";
  show("vApply"); window.scrollTo({ top: 0, behavior: "smooth" });
});
const readB64 = file => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = () => rej(new Error("Fail tidak dapat dibaca.")); r.readAsDataURL(file); });

async function load() {
  if (!ready) { show("vLogin"); return; }
  const s = await BD.session();
  if (!s) { setGuest(false); const st = await publicSettings(); $("#rateA").textContent = st.rate_pct + "%"; show("vLogin"); return; }
  setGuest(false);
  try {
    const d = await rpc("affiliate_dashboard");
    $("#rateA").textContent = d.settings.rate_pct + "%";
    renderTerms(d.settings);
    if (!d.affiliate) {
      const f = $("#applyForm");
      f.full_name.value = d.profile?.full_name || ""; f.phone.value = d.profile?.phone || "";
      show("vApply"); BD.checkEmailConfirmed(f); BD.fillAcctEmail(); return;
    }
    if (d.affiliate.status === "active") return renderDash(d);
    renderStatus(d.affiliate);
  } catch (e) { toast(e.message, "bad"); }
}

$("#applyForm").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target, b = f.querySelector("[type=submit]");
  b.disabled = true; b.textContent = "Menghantar…";
  try {
    inviteCode(f);
    if (guest) {
      if (f.email.value.trim().toLowerCase() !== f.email2.value.trim().toLowerCase()) throw new Error("E-mel tidak sama. Sila taip semula e-mel anda.");
      if (f.password.value !== f.password2.value) throw new Error("Kata laluan tidak sama. Sila taip semula.");
      const file = f.bank_doc.files[0];
      if (!file) throw new Error("Sila muat naik penyata bank.");
      if (file.size > 4 * 1024 * 1024) throw new Error("Fail penyata terlalu besar (maksimum 4MB).");
      const type = file.type || (/\.pdf$/i.test(file.name) ? "application/pdf" : /\.png$/i.test(file.name) ? "image/png" : "image/jpeg");
      if (!/^(application\/pdf|image\/jpeg|image\/png)$/.test(type)) throw new Error("Penyata mesti dalam format PDF, JPG atau PNG.");
      b.textContent = "Mendaftar…";
      const r = await api("affiliate-signup", { email: f.email.value.trim(), password: f.password.value, full_name: f.full_name.value.trim(), phone: f.phone.value.trim(),
        promo_channel: f.promo_channel.value.trim(), bank_name: f.bank_name.value, bank_account_name: f.bank_account_name.value.trim(), bank_account_no: f.bank_account_no.value,
        agree: f.agree.checked, doc: { type, data: await readB64(file) }, ref: inviteCode(f) || undefined });
      try { sessionStorage.setItem("iq_aff_signup", JSON.stringify({ email: r.email, confirm: r.confirm })); } catch {}
      b.textContent = "Ke halaman bayaran…"; location.href = r.redirect; return;
    }
    b.textContent = "Memuat naik penyata…";
    const doc = await uploadBankDoc(f.bank_doc.files[0]);
    b.textContent = "Mendaftar…";
    const r = await rpc("affiliate_join", { full_name: f.full_name.value.trim(), phone: f.phone.value.trim(), promo_channel: f.promo_channel.value.trim(),
      bank_name: f.bank_name.value, bank_account_name: f.bank_account_name.value.trim(), bank_account_no: f.bank_account_no.value, bank_doc: doc, agree: f.agree.checked });
    if (inviteCode(f)) await rpc("affiliate_set_inviter", { p_code: inviteCode(f) }).catch(() => {});
    toast(r.message, "good");
    await load(); window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (err) { toast(err.message, "bad"); }
  b.disabled = false; b.textContent = guest ? "Daftar & bayar " + rm((pubSt || {}).membership_fee_sen || 7990) : "Daftar & teruskan ke bayaran";
});

// Penyata bank → bucket peribadi seller-docs (affiliates/<uid>/bank/…); hanya admin boleh membukanya
async function uploadBankDoc(file) {
  if (!file) throw new Error("Sila muat naik penyata bank.");
  if (file.size > 4 * 1024 * 1024) throw new Error("Fail penyata terlalu besar (maksimum 4MB).");
  if (!/\.(pdf|jpe?g|png)$/i.test(file.name)) throw new Error("Penyata mesti dalam format PDF, JPG atau PNG.");
  const s = await BD.session();
  const path = "affiliates/" + s.user.id + "/bank/" + Date.now() + "-" + file.name.toLowerCase().replace(/[^a-z0-9.]+/g, "-").slice(-60);
  const { error } = await BD.sb.storage.from("seller-docs").upload(path, file, { upsert: false, contentType: file.type || undefined });
  if (error) throw new Error("Penyata gagal dimuat naik: " + error.message);
  return path;
}

$("#bankForm").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target;
  try {
    const doc = await uploadBankDoc(f.bank_doc.files[0]);
    const r = await rpc("affiliate_change_bank", { bank_name: f.bank_name.value, bank_account_name: f.bank_account_name.value.trim(), bank_account_no: f.bank_account_no.value, bank_doc: doc });
    f.bank_account_no.value = ""; f.bank_doc.value = ""; toast(r.message, "good"); load();
  } catch (err) { toast(err.message, "bad"); }
});

document.addEventListener("click", e => {
  const c = e.target.closest("[data-copy-from]"); if (c) copy($("#" + c.dataset.copyFrom).value, "Pautan referral");
  const p = e.target.closest("[data-plink]"); if (p) copy(p.dataset.plink, "Pautan produk");
});

if (ready) sb.auth.onAuthStateChange(ev => { if (ev === "SIGNED_OUT") load(); });
load(); BD.syncAccountLink();

// ---------- Kod jemputan affiliate (affiliate B diajak oleh affiliate A) ----------
const inviteCode = f => {
  const c = BD.cleanCode((f.invite_code && f.invite_code.value) || "");
  if (c && $("#invCheck")?.classList.contains("bad")) throw new Error("Kod jemputan affiliate tidak ditemui. Betulkan atau kosongkan ruangan itu.");
  return c;
};
(() => {
  const f = $("#applyForm"); if (!f || !f.invite_code) return;
  const inp = f.invite_code, out = $("#invCheck");
  let t;
  const check = async () => {
    const c = BD.cleanCode(inp.value);
    if (!c) { out.textContent = ""; out.className = "inv-check"; return; }
    try {
      const { data } = await sb.rpc("affiliate_invite_check", { p_code: c });
      out.textContent = data && data.ok ? "✓ Anda dijemput oleh " + data.name : "Kod affiliate tidak ditemui — semak semula atau biarkan kosong.";
      out.className = "inv-check " + (data && data.ok ? "ok" : "bad");
    } catch { out.textContent = ""; }
  };
  inp.addEventListener("input", () => { clearTimeout(t); t = setTimeout(check, 450); });
  // isi automatik jika datang melalui pautan jemputan (?ref=KOD) dan kod itu milik affiliate
  const pre = BD.ref.get();
  if (pre && !inp.value) { inp.value = pre; check().then(() => { if (!out.classList.contains("ok")) { inp.value = ""; out.textContent = ""; } }); }
})();
