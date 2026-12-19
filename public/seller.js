// IQ Pro Digital — halaman seller (Become a Seller + Seller Dashboard)
const { sb, ready, esc, rm, $, toast, iconSvg, ICONS, ICON_NAMES, imageUrl, api } = BD;
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const DATE = new Intl.DateTimeFormat("ms-MY", { day: "numeric", month: "short", year: "numeric" });
const DATETIME = new Intl.DateTimeFormat("ms-MY", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const VIEWS = ["vApply", "vStatus", "vDash"];
const BANKS = ["Maybank", "CIMB Bank", "Public Bank", "RHB Bank", "Hong Leong Bank", "AmBank", "Bank Islam", "Bank Rakyat", "BSN", "Affin Bank", "Alliance Bank", "Bank Muamalat", "Agrobank"];
const ESTATUS = { pending: "Pending", approved: "Matang", paid: "Dibayar", cancelled: "Dibatalkan" };
const RSTATUS = { pending: ["pending", "Menunggu semakan"], changes: ["failed", "Perlu dibetulkan"], rejected: ["rejected", "Ditolak"] };
const DECLS = [
  "Semua maklumat dan dokumen yang saya kemukakan adalah benar, tepat dan milik saya.",
  "Setiap produk yang saya senaraikan adalah karya asli saya atau produk yang saya ada lesen bertulis untuk dijual semula.",
  "Produk saya tidak mengandungi kandungan cetak rompak, salinan, memudaratkan atau menyalahi undang-undang dan berfungsi seperti yang diterangkan.",
  "Saya bersetuju IQ Pro Digital mengambil Bahagian Platform mengikut kadar dalam Jadual 1 ({pct}) bagi setiap jualan produk saya.",
  "Saya faham Komisen Affiliate yang saya tetapkan ditolak daripada bahagian saya, dan settlement dibuat bulanan selepas Tempoh Tahanan.",
  "Saya faham IQ Pro Digital boleh menahan jumlah yang dipertikaikan dan menolak refund serta chargeback yang berpunca daripada saya daripada settlement saya.",
  "Saya faham saya bertanggungjawab membayar pampasan kepada IQ Pro Digital bagi kerugian sebenar akibat penipuan, pelanggaran hak, pelanggaran perjanjian atau kecuaian saya, dan tindakan undang-undang boleh diambil terhadap saya.",
  "Saya telah membaca, memahami dan bersetuju dengan Seller Agreement versi {ver}.",
];
const toSen = v => Math.round(parseFloat(v || 0) * 100);
const safeName = s => s.normalize("NFKD").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/-+/g, "-").slice(-90);
let D = null, tab = "products", editing = null;

const show = id => VIEWS.forEach(v => ($("#" + v).hidden = v !== id));
async function rpc(name, args) { const { data, error } = await sb.rpc(name, args); if (error) throw new Error(error.message); return data; }
$$(".bankSel").forEach(s => (s.innerHTML = '<option value="">Pilih bank</option>' + BANKS.map(b => "<option>" + b + "</option>").join("")));

// ---------- Pecahan harga (paparan sahaja; server kira semula) ----------
const tierTxt = st => (st.tiers || [{ min_sen: 0, pct: st.commission_pct }]).map((t, i, a) => t.pct + "% (jualan bulan lepas " + (a[i + 1] ? rm(t.min_sen) + "–" + rm(a[i + 1].min_sen - 1) : rm(t.min_sen) + " ke atas") + ")").join(", ");
const curPct = st => (D && D.rate ? D.rate.pct : st.commission_pct);
function splitHtml(priceSen, affPct, st, pctOverride) {
  const pct = pctOverride ?? curPct(st);
  const plat = Math.round(priceSen * pct / 100), af = Math.round(priceSen * (affPct || 0) / 100);
  const row = (k, v, cls = "") => '<div class="split-row ' + cls + '"><span>' + k + "</span><b>" + v + "</b></div>";
  return row("Harga dibayar pelanggan", rm(priceSen)) + row("Bahagian platform " + pct + "%", "−" + rm(plat), "minus") +
    (affPct ? row("Komisen affiliate " + affPct + "% <small>(hanya jika jualan melalui affiliate)</small>", "−" + rm(af), "minus") : "") +
    row("Hak anda" + (affPct ? " (jualan affiliate)" : ""), rm(priceSen - plat - af), "total") +
    (affPct ? row("Hak anda (jualan biasa)", rm(priceSen - plat), "alt") : "");
}

function renderPitch(st, loggedIn) {
  const best = Math.min(st.intro_pct || 99, ...(st.tiers || [{ pct: st.commission_pct }]).map(t => t.pct));
  const introPerk = st.intro_pct && st.tiers && st.intro_pct < st.tiers[0].pct;   // pengenalan hanya disebut jika lebih rendah daripada kadar asas
  $("#pRate").textContent = (introPerk ? st.intro_pct + "% untuk " + st.intro_days + " hari pertama, kemudian " : "") + (st.tiers ? st.tiers[0].pct + "% → serendah " + Math.min(...st.tiers.map(t => t.pct)) + "%" : st.commission_pct + "%");
  $("#pKeep").textContent = "Sehingga " + (100 - best) + "%"; $("#pHold").textContent = st.hold_days;
  $("#tierPitch").innerHTML = tierTable(st);
  $("#calcAff").max = st.aff_max_pct;
  const calc = () => { const a = Math.min(st.aff_max_pct, Math.max(0, parseInt($("#calcAff").value || "0", 10))); $("#calcOut").innerHTML = splitHtml(toSen($("#calcPrice").value), a >= st.aff_min_pct ? a : 0, st, st.intro_pct || st.commission_pct); };
  $("#calcPrice").oninput = $("#calcAff").oninput = calc; calc();
  $("#pitchCta").innerHTML = loggedIn ? '<a class="button primary" href="#vApply">Daftar sekarang — percuma ↓</a>'
    : '<div class="cta-pair"><button class="button primary" type="button" data-seller-join>Daftar sebagai seller</button><a class="button light" style="border:1px solid var(--line-2)" href="akaun.html?next=seller">Log masuk seller</a></div>' +
      '<p class="hint" style="margin:10px 0 0">Daftar sekali sahaja — akaun log masuk dicipta bersama permohonan seller. <a href="akaun.html?next=seller&amp;lupa=1">Lupa kata laluan?</a></p>';
  $("#vPitch").hidden = false;
}

// ---- Pelawat: "Daftar sebagai seller" — akaun log masuk + permohonan seller dalam satu borang ----
let guest = false;
function setGuest(on) {
  guest = on; const f = $("#applyForm");
  f.querySelector("[data-guest]").hidden = !on;
  f.querySelectorAll("[data-acct-email]").forEach(x => (x.hidden = on));
  f.querySelectorAll("[data-greq]").forEach(i => (i.required = on));
}
document.addEventListener("click", e => {
  if (!e.target.closest("[data-seller-join]")) return;
  renderApply({ settings: SELLER_FALLBACK, profile: null }); setGuest(true);
  $("#vApply").scrollIntoView({ behavior: "smooth", block: "start" });
});

function renderApply(d) {
  const st = d.settings, f = $("#applyForm");
  f.full_name.value = d.profile?.full_name || ""; f.phone.value = d.profile?.phone || "";
  $("#termsList").innerHTML = [
    "Pendaftaran percuma — tiada yuran bulanan atau tahunan.",
    (st.intro_pct && st.tiers && st.intro_pct < st.tiers[0].pct ? "Bahagian platform pengenalan " + st.intro_pct + "% untuk " + st.intro_days + " hari pertama selepas akaun diluluskan. " : "") +
      (st.intro_pct && st.tiers && st.intro_pct < st.tiers[0].pct ? "Selepas itu komisen" : "Komisen") + " ikut jualan bersih bulan lepas: " + tierTxt(st) + ". Dikira daripada harga yang dibayar pelanggan (selepas diskaun).",
    "Anda pilih sendiri produk yang dibuka kepada affiliate dan kadarnya (" + st.aff_min_pct + "%–" + st.aff_max_pct + "%). Komisen affiliate ditolak daripada bahagian anda.",
    "Affiliate yang keahliannya aktif dapat diskaun ahli (kini 10%) bila membeli produk anda. Semua bahagian dikira atas harga selepas diskaun; diskaun tidak digabung dengan kod lain.",
    "Hak anda matang selepas " + st.hold_days + " hari dan dibayar ke akaun bank pada " + st.payout_day + " haribulan setiap bulan (minimum " + rm(st.min_payout_sen) + ").",
    "Setiap produk baharu dan setiap perubahan disemak admin sebelum dipaparkan.",
    "Produk mesti karya asli anda atau anda ada lesen jual semula. Cetak rompak = akaun digantung serta-merta.",
    "Produk digital tidak boleh di-refund kecuali rosak, tidak boleh diakses atau berbeza daripada penerangan — refund ditanggung seller.",
    "Pembeli mendapat satu license key setiap pembelian melalui sistem IQ Pro Digital.",
  ].map(t => "<li>" + esc(t) + "</li>").join("");
  $("#declList").innerHTML = '<label class="check-line decl-all"><input type="checkbox" id="declAll"> <span><b>Tandakan semua</b> — saya telah membaca dan bersetuju dengan kesemua ' + DECLS.length + ' pengakuan di bawah</span></label>' + DECLS.map((t, i) => '<label class="check-line"><input type="checkbox" name="decl" required> <span><b>' + (i + 1) + ".</b> " +
    esc(t.replace("{pct}", st.intro_pct ? st.intro_pct + "% untuk " + st.intro_days + " hari pertama, kemudian " + tierTxt(st) : String(st.commission_pct) + "%").replace("{ver}", st.agreement_version)) + "</span></label>").join("");
  show("vApply"); BD.checkEmailConfirmed(f); BD.fillAcctEmail();
}
// "Tandakan semua" pengakuan perjanjian
$("#declList").addEventListener("change", e => {
  const all = $("#declAll"), boxes = $$("#declList [name=decl]");
  if (e.target === all) boxes.forEach(b => (b.checked = all.checked));
  else { all.checked = boxes.every(b => b.checked); all.indeterminate = !all.checked && boxes.some(b => b.checked); }
  $("#declList").classList.toggle("done", boxes.every(b => b.checked));
});
$("#applyForm").seller_type.addEventListener("change", e => {
  const biz = e.target.value !== "Individu";
  $("#ssmField").hidden = !biz; $("#ssmDoc").hidden = !biz; $("#applyForm").doc_ssm.required = biz;
});

// ---------- Dokumen pengesahan (bucket peribadi "seller-docs") ----------
const DOC_TYPES = { ic: "IC / pasport", bank: "Penyata bank", ssm: "SSM", other: "Tambahan" };
async function uploadDocs(type, files) {
  const s = await BD.session(), out = [];
  for (const file of files) {
    if (file.size > 5 * 1024 * 1024) throw new Error(file.name + " terlalu besar (maksimum 5MB).");
    if (!/^image\/|pdf$/.test(file.type) && !/\.pdf$/i.test(file.name)) throw new Error(file.name + ": hanya JPG, PNG atau PDF.");
    const path = "sellers/" + s.user.id + "/docs/" + Date.now() + "-" + type + "-" + safeName(file.name);
    const { error } = await sb.storage.from("seller-docs").upload(path, file, { upsert: false, contentType: file.type || undefined });
    if (error) throw new Error("Dokumen gagal dimuat naik: " + error.message);
    out.push({ type, path, name: safeName(file.name) });
  }
  return out;
}
const docListHtml = docs => (docs || []).length ? "<b>Dokumen yang dihantar</b><ul>" + docs.map(d => "<li>" + esc(d.label || DOC_TYPES[d.type]) + " — " + esc(d.name) +
  (d.uploaded_at ? ' <span class="hint">' + DATE.format(new Date(d.uploaded_at)) + "</span>" : "") + "</li>").join("") + "</ul>" : "";

const MIN_PRICE_SEN = 1500; // harga minimum produk seller (07-kemaskini.sql §18)
function sellerFbHtml(fb) {
  return '<div class="fb-title">📨 Maklum balas daripada admin' + (fb.at ? " <time>" + DATE.format(new Date(fb.at)) + "</time>" : "") + "</div>" +
    ((fb.items || []).length ? '<b class="fb-lbl">Perkara yang perlu dibetulkan:</b><ul>' + fb.items.map(i => "<li>" + esc(i) + "</li>").join("") + "</ul>" : "") +
    (fb.message ? '<b class="fb-lbl">Mesej admin:</b><p>' + esc(fb.message) + "</p>" : (!(fb.items || []).length && fb.note ? '<b class="fb-lbl">Mesej admin:</b><p>' + esc(fb.note) + "</p>" : ""));
}
// ---------- Borang pembetulan: medan dipilih ikut perkara yang admin tanda ----------
const FIX_FIELDS = {
  full_name: ["Nama penuh (seperti dalam IC)", "input"], phone: ["No. telefon", "input"], address: ["Alamat penuh", "textarea", "No. rumah, jalan, poskod, bandar, negeri"],
  id_no: ["No. IC / pasport", "input"], ssm_no: ["No. SSM", "input"], about: ["Penerangan kedai", "textarea"],
  bank_name: ["Bank", "bank"], bank_account_name: ["Nama pemegang akaun", "input"], bank_account_no: ["No. akaun bank", "input"],
};
const FIX_RULES = [
  [/alamat/i, ["address"], null], [/nama \/ no\. ic|no\. ic/i, ["full_name", "id_no"], "ic"], [/salinan ic|kad pengenalan/i, [], "ic"],
  [/pemegang|no\. akaun|maklumat bank/i, ["bank_name", "bank_account_name", "bank_account_no"], "bank"], [/penyata/i, [], "bank"],
  [/ssm/i, ["ssm_no"], "ssm"], [/maklumat kedai|penerangan/i, ["about"], null], [/telefon/i, ["phone"], null], [/nama penuh/i, ["full_name"], null],
];
function fixFieldHtml(k, sl) {
  const [label, kind, ph] = FIX_FIELDS[k];
  const val = { id_no: "", bank_account_no: "" }[k] ?? (sl[k] || "");
  const hint = k === "id_no" ? "sekarang ····" + (sl.id_last4 || "") + " — taip nombor penuh jika perlu ditukar" : k === "bank_account_no" ? "sekarang ····" + (sl.bank_account_last4 || "") + " — taip nombor penuh jika perlu ditukar" : "";
  const input = kind === "textarea" ? `<textarea data-fix="${k}" maxlength="300" placeholder="${esc(ph || "")}">${esc(val)}</textarea>`
    : kind === "bank" ? `<select data-fix="${k}"><option value="">Pilih bank</option>${BANKS.map(b => `<option${b === sl.bank_name ? " selected" : ""}>${b}</option>`).join("")}</select>`
    : `<input data-fix="${k}" value="${esc(val)}" maxlength="${k === "phone" ? 20 : 120}"${k === "bank_account_no" ? ' inputmode="numeric"' : ""}>`;
  return `<label class="field"><span>${label}${hint ? ` <span class="hint">${esc(hint)}</span>` : ""}</span>${input}</label>`;
}
function buildFixForm(sl, ir) {
  const txt = (ir.items || []).concat(ir.message || "", (ir.items || []).length ? "" : ir.note || "");
  const fields = new Set(), docs = [];
  txt.forEach(t => FIX_RULES.forEach(([re, f, d]) => { if (re.test(t)) { f.forEach(x => fields.add(x)); if (d && !docs.includes(d)) docs.push(d); } }));
  const rest = Object.keys(FIX_FIELDS).filter(k => !fields.has(k) && !(k === "ssm_no" && sl.seller_type === "Individu"));
  $("#fixFields").innerHTML = fields.size ? '<b class="fb-lbl">Betulkan maklumat di bawah — ia terus dikemas kini dalam akaun anda:</b>' + [...fields].map(k => fixFieldHtml(k, sl)).join("") : "";
  $("#fixMoreFields").innerHTML = rest.map(k => fixFieldHtml(k, sl)).join("");
  $("#fixMore").open = !fields.size && !docs.length;
  $("#moreDocs").type.value = docs[0] || "other";
  $("#docHint").textContent = docs.length ? "diperlukan: " + docs.map(d => DOC_TYPES[d]).join(", ") + " · JPG, PNG atau PDF, maksimum 5MB" : "pilihan · JPG, PNG atau PDF, maksimum 5MB";
  $("#moreDocs").dataset.needDocs = docs.join(",");
}
function renderStatus(sl) {
  const M = {
    pending: ["⏳", "Permohonan sedang disemak", "Terima kasih, " + sl.full_name + ". Perjanjian anda telah direkodkan pada " + DATETIME.format(new Date(sl.agreement.signed_at)) + ". Admin akan menyemak permohonan " + sl.store_name + " — biasanya dalam 1–2 hari bekerja."],
    rejected: ["✕", "Permohonan tidak diluluskan", "Maaf, permohonan seller anda tidak diluluskan buat masa ini. Hubungi kami jika anda mempunyai pertanyaan."],
    suspended: ["!", "Akaun seller digantung", "Produk " + sl.store_name + " disembunyikan dan baki ditahan sehingga semakan selesai" + (sl.suspended_reason ? " (sebab: " + sl.suspended_reason + ")" : "") + "."],
  }[sl.status];
  $("#stIcon").textContent = M[0]; $("#stIcon").className = "status-icon" + (sl.status === "pending" ? " wait" : " bad");
  $("#stTitle").textContent = M[1]; $("#stText").textContent = M[2];
  const ir = sl.status === "pending" && sl.info_request;
  const rj = sl.status === "rejected" ? (sl.info_request && sl.info_request.kind === "reject" ? sl.info_request : { note: sl.reject_reason }) : null;
  const fb = ir || rj;
  $("#stFeedback").hidden = !(fb && (fb.note || (fb.items || []).length || fb.message));
  if (fb) $("#stFeedback").innerHTML = sellerFbHtml(fb);
  $("#reApplyBox").hidden = sl.status !== "rejected";
  if (sl.status === "rejected") $("#stText").textContent = "Maaf, permohonan seller " + sl.store_name + " tidak diluluskan. Sila semak sebab di bawah. Anda boleh mendaftar semula dengan maklumat yang betul.";
  $("#infoReq").hidden = !ir;
  if (ir) {
    $("#infoNote").textContent = ir.note;
    if (!ir.responded_at) {
      $("#stTitle").textContent = "Admin minta anda lengkapkan dokumen";
      $("#stText").textContent = "Permohonan " + sl.store_name + " belum boleh diluluskan kerana ada dokumen yang tidak lengkap. Sila semak senarai di bawah dan muat naik dokumen yang betul.";
      buildFixForm(sl, ir);
    }
    $("#moreDocs").hidden = !!ir.responded_at;
    $("#infoDone").hidden = !ir.responded_at;
    $("#infoDone").textContent = ir.responded_at ? "Anda telah menghantar dokumen pada " + DATETIME.format(new Date(ir.responded_at)) + ". Admin akan menyemak semula." : "";
    $("#stIcon").textContent = ir.responded_at ? "⏳" : "!"; $("#stIcon").className = "status-icon" + (ir.responded_at ? " wait" : "");
  }
  $("#myDocs").innerHTML = sl.status === "pending" ? docListHtml(sl.documents) : "";
  show("vStatus");
}

// ---------- Dashboard ----------
function renderDash() {
  const sl = D.seller, s = D.stats, st = D.settings;
  $("#pageTitle").textContent = "Dashboard seller";
  $("#pageSub").textContent = "Selamat datang, " + sl.full_name + ". Urus produk, jualan dan bayaran kedai anda di sini.";
  $("#dStore").textContent = sl.store_name; $("#dCode").textContent = sl.seller_code;
  $("#dMeta").textContent = sl.seller_type + " · seller sejak " + DATE.format(new Date(sl.approved_at)) + " · bahagian anda sekarang " + (100 - D.rate.pct) + "%";
  $("#bankWarn").hidden = sl.bank_verified;
  $("#rcCode").textContent = sl.seller_code || "—";
  $("#sOwn").textContent = rm(s.own_sen || 0); $("#sOwnN").textContent = (s.own_units || 0) + " unit · guna kod " + (sl.seller_code || "anda");
  $("#sGross").textContent = rm(s.gross_sen); $("#sUnits").textContent = s.units + " unit · " + s.orders + " pesanan";
  $("#sPlat").textContent = rm(s.platform_sen); $("#sPlatN").textContent = "kadar sekarang " + D.rate.pct + "%";
  renderRate();
  $("#sAff").textContent = rm(s.aff_sen);
  $("#sProd").textContent = s.products_live; $("#sProdN").textContent = "live · " + s.products_review + " menunggu semakan";
  $("#sPending").textContent = rm(s.pending_sen); $("#sHold").textContent = "matang selepas " + st.hold_days + " hari";
  $("#sApproved").textContent = rm(s.approved_sen); $("#sPaid").textContent = rm(s.paid_sen);
  $("#sNext").textContent = DATE.format(new Date(st.next_payout)); $("#sMin").textContent = "minimum " + rm(st.min_payout_sen);
  renderProducts(); renderSales(); renderPayouts(); renderAccount();
  show("vDash");
}

function tierTable(st, r) {
  const tiers = st.tiers || [{ min_sen: 0, pct: st.commission_pct }];
  return '<table class="tier-table"><thead><tr><th>Jualan bersih bulan lepas</th><th class="num">Bahagian platform</th><th class="num">Anda terima</th></tr></thead><tbody>' +
    (st.intro_pct ? '<tr class="' + (r && r.kind === "intro" ? "on" : "") + '"><td>' + st.intro_days + " hari pertama (pengenalan)</td><td class=\"num\">" + st.intro_pct + '%</td><td class="num">' + (100 - st.intro_pct) + "%</td></tr>" : "") +
    tiers.map((t, i) => '<tr class="' + (r && r.kind === "tier" && r.tier === i ? "on" : "") + '"><td>' + (tiers[i + 1] ? rm(t.min_sen) + " – " + rm(tiers[i + 1].min_sen - 1) : rm(t.min_sen) + " ke atas") +
      '</td><td class="num">' + t.pct + '%</td><td class="num">' + (100 - t.pct) + "%</td></tr>").join("") + "</tbody></table>";
}
function renderRate() {
  const r = D.rate, st = D.settings;
  let head, sub, pct = 0, bar = "";
  if (r.kind === "intro") {
    head = "Bahagian anda " + (100 - r.pct) + "% (kadar pengenalan) sehingga " + DATE.format(new Date(r.intro_until));
    sub = "Selepas itu kadar anda ikut jualan bersih bulan sebelumnya. Jualan bulan ini setakat ini: " + rm(r.this_month_sen) + ".";
  } else {
    head = "Bahagian anda bulan ini: " + (100 - r.pct) + "% (jualan bulan lepas " + rm(r.last_month_sen) + ")";
    if (r.next_tier) {
      pct = Math.min(100, r.this_month_sen / r.next_tier.min_sen * 100);
      sub = "Jualan bulan ini " + rm(r.this_month_sen) + ". Lagi " + rm(r.next_tier.min_sen - r.this_month_sen) + " untuk bahagian " + (100 - r.next_tier.pct) + "% bulan depan.";
      bar = '<div class="progress-track"><i style="width:' + pct + '%"></i></div>';
    } else sub = "Anda di tingkat tertinggi. Kekalkan jualan bulan ini (" + rm(r.this_month_sen) + ") untuk bahagian " + (100 - r.next_month_pct) + "% bulan depan.";
  }
  $("#rateCard").innerHTML = '<div><span class="eyebrow-dark">BAHAGIAN HASIL ANDA</span><h2>' + esc(head) + '</h2><p class="muted" style="margin:0">' + esc(sub) + "</p>" + bar +
    '<p class="share-why">💡 Bahagian platform menampung pemasaran & promosi kedai anda, penyelenggaraan sistem, pembayaran selamat (caj gateway ditanggung kami), penghantaran automatik dan sokongan pelanggan.</p></div>' + tierTable(st, r);
}

function renderProducts() {
  const st = D.settings;
  const live = D.products.filter(p => !p.archived_at), arch = D.products.length - live.length;
  $("#prodList").innerHTML = (live.length ? live.map(p => {
    const img = imageUrl(p.image_path);
    const status = p.review_status === "approved" ? (p.active ? ["paid", "Live di kedai"] : ["refunded", "Disembunyikan"]) : RSTATUS[p.review_status];
    const affTxt = p.aff_open ? "Affiliate " + p.aff_rate_pct + "%" : "Tidak dibuka kepada affiliate";
    return '<div class="sp-row"><div class="thumb" style="--c:' + esc(p.color) + '">' + (img ? BD.photoHtml(img, p.title) : iconSvg(p.icon)) + "</div>" +
      "<div class='sp-main'><b>" + esc(p.title) + "</b><small>" + esc(BD.catOf(p)) + (p.subject ? " · " + esc(p.subject) : "") + (BD.levelTags(p).length ? " · " + esc(BD.levelTags(p).join(", ")) : "") + " · " + (BD.onSale(p) ? "<b>" + rm(BD.priceOf(p)) + "</b> <s>" + rm(p.price_sen) + "</s> promosi" : rm(p.price_sen)) + " · hak anda " + rm(BD.priceOf(p) - Math.round(BD.priceOf(p) * D.rate.pct / 100)) + " setiap jualan</small>" +
      '<div class="sp-tags"><span class="pill ' + status[0] + '">' + status[1] + "</span><span class='pill approved'>" + esc(affTxt) + "</span></div>" +
      (p.review_note ? '<p class="sp-note">Nota admin: ' + esc(p.review_note) + "</p>" : "") + "</div>" +
      '<div class="act-row"><button class="btn-sm" type="button" data-aff="' + p.id + '">' + (p.aff_open ? "Tetapan affiliate" : "Buka affiliate") + "</button>" +
      (p.review_status === "approved" ? '<button class="btn-sm" type="button" data-toggle="' + p.id + '">' + (p.active ? "Sembunyi" : "Papar") + "</button>" : "") +
      '<button class="btn-sm solid" type="button" data-edit="' + p.id + '">Edit</button>' +
      '<button class="btn-sm danger" type="button" data-del="' + p.id + '" title="Padam produk">🗑 Padam</button></div></div>';
  }).join("") : '<div class="empty-box">Belum ada produk. Klik "+ Tambah produk" untuk mula menjual.</div>') +
    (arch ? '<p class="hint" style="margin:12px 0 0">' + arch + ' produk yang telah dipadam diarkibkan kerana sudah ada pembeli — pembeli lama masih boleh memuat turunnya.</p>' : "");
}

function renderSales() {
  $("#saleRows").innerHTML = D.earnings.length ? D.earnings.map(e =>
    "<tr><td>" + DATE.format(new Date(e.created_at)) + "</td><td><b>" + esc(e.order_no) + "</b><br><small class='muted'>" + esc(e.buyer || "") + (e.note ? " · " + esc(e.note) : "") + "</small></td><td>" + esc(e.title) +
    '</td><td class="num">' + rm(e.net_sen) + '</td><td class="num">−' + rm(Math.abs(e.platform_sen)) + '</td><td class="num">' + (e.aff_sen ? "−" + rm(Math.abs(e.aff_sen)) + "<br><small class='muted'>" + e.aff_rate + "%</small>" : "—") +
    '</td><td class="num"><b>' + rm(e.amount_sen) + '</b></td><td><span class="pill ' + e.status + '">' + ESTATUS[e.status] + "</span>" +
    (e.status === "pending" ? "<br><small class='muted'>matang " + DATE.format(new Date(e.mature_at)) + "</small>" : "") + "</td></tr>").join("")
    : '<tr><td colspan="8" class="muted">Belum ada jualan.</td></tr>';
}

function renderPayouts() {
  const s = D.stats, st = D.settings, sl = D.seller;
  $("#pBar").style.width = Math.max(0, Math.min(100, (s.approved_sen / st.min_payout_sen) * 100)) + "%";
  $("#pText").textContent = s.approved_sen >= st.min_payout_sen
    ? (sl.bank_verified ? "Baki " + rm(s.approved_sen) + " akan dibayar pada " + DATE.format(new Date(st.next_payout)) + "." : "Baki sudah melepasi minimum — menunggu pengesahan akaun bank.")
    : "Lagi " + rm(st.min_payout_sen - s.approved_sen) + " hak matang untuk mencapai minimum payout. Baki di bawah minimum dibawa ke bulan berikutnya.";
  $("#payRows").innerHTML = D.payouts.length ? D.payouts.map(p =>
    "<tr><td>" + DATE.format(new Date(p.created_at)) + "</td><td><code>" + esc(p.ref) + "</code></td><td>" + esc(p.bank_name) + " ····" + esc(p.bank_last4 || "") + '</td><td class="num">' + p.earning_count +
    '</td><td class="num"><b>' + rm(p.amount_sen) + '</b></td><td><span class="pill ' + p.status + '">' + ({ paid: "Dibayar", pending: "Dalam proses", failed: "Gagal" }[p.status]) + "</span></td></tr>").join("")
    : '<tr><td colspan="6" class="muted">Belum ada pembayaran.</td></tr>';
}

const inkFor = hex => { const n = parseInt(String(hex).slice(1), 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
  const L = c => { c /= 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
  return .2126 * L(r) + .7152 * L(g) + .0722 * L(b) > .45 ? "#1b1640" : "#ffffff"; };
const SWATCHES = ["#9b7bff", "#5a3fd8", "#e7b74f", "#ff7a45", "#e05297", "#54b995", "#0b8f88", "#3b82f6", "#1b1640"];
function renderPreview() {
  const sl = D.seller, f = $("#storeForm"), color = f.banner_color.value || "#9b7bff";
  const pv = $("#storePreview"); pv.style.setProperty("--store", color); pv.style.setProperty("--store-ink", inkFor(color));
  const logoFile = f.logo.files[0];
  const logo = logoFile ? URL.createObjectURL(logoFile) : sl.logo_path ? imageUrl(sl.logo_path) : null;
  // Gambar banner (pilihan) — jika tiada, warna kedai digunakan
  const bnFile = f.banner.files[0];
  const bn = bnFile ? URL.createObjectURL(bnFile) : (!removeBanner && sl.banner_path) ? imageUrl(sl.banner_path) : null;
  const cov = pv.querySelector(".spv-cover"); cov.classList.toggle("has-img", !!bn); cov.style.backgroundImage = bn ? 'url("' + bn.replace(/"/g, "%22") + '")' : "";
  $("#removeBanner").hidden = !(bnFile || (!removeBanner && sl.banner_path));
  $("#pvLogo").innerHTML = logo ? '<img src="' + esc(logo) + '" alt="">' : "<span>" + esc((sl.store_name || "?")[0]) + "</span>";
  $("#pvName").innerHTML = esc(sl.store_name) + (sl.featured ? ' <em>★ Seller Pilihan</em>' : "");
  $("#pvTag").textContent = f.tagline.value.trim() || "Tambah tagline untuk kedai anda";
  $("#pvTag").classList.toggle("ph", !f.tagline.value.trim());
  $("#pvStats").textContent = D.stats.products_live + " produk · " + D.stats.units + " terjual";
  $$("#swatches button").forEach(b => b.classList.toggle("on", b.dataset.c.toLowerCase() === color.toLowerCase()));
}
function renderAccount() {
  const sl = D.seller, a = sl.agreement || {};
  const link = new URL("kedai.html?s=" + encodeURIComponent(sl.store_slug || ""), location.href).href;
  $("#storeLink").value = link; $("#viewStore").href = link;
  const sf = $("#storeForm"); sf.about.value = sl.about || ""; sf.tagline.value = sl.tagline || ""; sf.banner_color.value = sl.banner_color || "#9b7bff";
  ["facebook", "instagram", "tiktok", "youtube", "website"].forEach(k => (sf[k].value = (sl.socials || {})[k] || ""));
  $("#swatches").innerHTML = SWATCHES.map(c => '<button type="button" data-c="' + c + '" style="--s:' + c + '" aria-label="Warna ' + c + '"></button>').join("") +
    '<label class="sw-custom" title="Warna lain"><input type="color" id="swCustom" value="' + esc(sl.banner_color || "#9b7bff") + '">+</label>';
  $("#featBadge").hidden = !sl.featured;
  removeBanner = false; sf.banner.value = "";
  renderPreview(); renderRename();
  $("#bankNow").innerHTML = "Semasa: <b>" + esc(sl.bank_name) + " ····" + esc(sl.bank_account_last4) + "</b> (" + esc(sl.bank_account_name) + ") — " +
    (sl.bank_verified ? '<span class="pill paid">Disahkan</span>' : '<span class="pill pending">Belum disahkan</span>');
  const f = $("#bankForm"); f.bank_name.value = sl.bank_name; f.bank_account_name.value = sl.bank_account_name || "";
  BD.profileEditor($("#profileBox"), { role: "seller", data: sl, onSaved: load });
  $("#agreeRec").innerHTML = [["Versi", a.version], ["Tandatangan", a.signature], ["Diterima pada", a.signed_at ? DATETIME.format(new Date(a.signed_at)) : "—"], ["Pengakuan ditanda", (a.declarations || 0) + " / " + DECLS.length]]
    .map(([k, v]) => "<div><span>" + k + "</span><b>" + esc(v || "—") + "</b></div>").join("");
}

// ---------- Kod referral seller ----------
$("#rcCopy").addEventListener("click", () => BD.copyText(D.seller.seller_code).then(() => toast("Kod " + D.seller.seller_code + " disalin.", "good")));
$("#rcShare").addEventListener("click", () => {
  const sl = D.seller, url = new URL("kedai.html?s=" + encodeURIComponent(sl.store_slug || ""), location.href).href;
  BD.copyText("🛍️ " + sl.store_name + " kini di IQ Pro Digital!\n" + (sl.tagline ? sl.tagline + "\n" : "") + "\nLihat produk: " + url +
    "\nGuna kod referral " + sl.seller_code + " semasa checkout.").then(() => toast("Teks promosi disalin. Tampal di WhatsApp atau media sosial.", "good"));
});

// ---------- Tukar nama kedai ----------
function renderRename() {
  const R = D.rename || {}, r = R.request, last = (R.history || []).slice(-1)[0];
  let h = '<div class="rn-head"><div><span class="hint">Nama kedai</span><b>' + esc(D.seller.store_name) + "</b></div>";
  if (r && r.status === "pending") {
    h += '<span class="pill pending">Sedang disemak</span></div><p class="rn-note">Anda memohon tukar nama kepada <b>' + esc(r.name) + "</b> pada " + DATE.format(new Date(r.requested_at)) +
      '. Nama sekarang kekal sehingga admin meluluskannya. <button class="link-btn" type="button" id="rnCancel">Batalkan permohonan</button></p>';
  } else {
    h += R.next_at ? '<button class="btn-sm" type="button" disabled title="Had sekali setiap ' + R.days + ' hari">Tukar nama kedai</button></div>'
      : '<button class="btn-sm" type="button" id="rnOpen">Tukar nama kedai</button></div>';
    if (r && r.status === "rejected") h += '<p class="rn-note bad">Permohonan tukar nama kepada <b>' + esc(r.name) + "</b> ditolak: " + esc(r.note || "—") + "</p>";
    else if (r && r.status === "approved" && last) h += '<p class="rn-note good">Nama kedai ditukar daripada <b>' + esc(last.from) + "</b> pada " + DATE.format(new Date(last.at)) + ". Pautan lama masih berfungsi.</p>";
    if (R.next_at) h += '<p class="rn-note">Anda boleh mohon tukar nama semula selepas <b>' + DATE.format(new Date(R.next_at)) + "</b> (had sekali setiap " + R.days + " hari).</p>";
  }
  $("#renameBox").innerHTML = h;
}
$("#renameBox").addEventListener("click", async e => {
  if (e.target.id === "rnOpen") {
    const f = $("#renameForm"); f.reset(); $("#rnNow").textContent = D.seller.store_name; $$(".rnDays").forEach(x => (x.textContent = D.rename.days));
    const ssm = !!D.seller.ssm_no; f.doc.required = ssm;
    $("#rnDocHint").textContent = ssm ? "wajib — kedai anda berdaftar SSM · JPG, PNG atau PDF · maksimum 5MB" : "pilihan · JPG, PNG atau PDF · maksimum 5MB";
    $("#rnSlug").textContent = ""; $("#renameDialog").showModal();
  }
  if (e.target.id === "rnCancel") { try { toast((await rpc("seller_cancel_rename")).message, "good"); load(); } catch (err) { toast(err.message, "bad"); } }
});
$("#renameForm").new_name.addEventListener("input", e => {
  const slug = e.target.value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  $("#rnSlug").textContent = slug ? "Pautan baru: kedai.html?s=" + slug : "";
});
$("#renameForm").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target, btn = f.querySelector("[type=submit]"); btn.disabled = true;
  try {
    const args = { new_name: f.new_name.value.trim(), reason: f.reason.value.trim() };
    const file = f.doc.files[0];
    if (file) { btn.textContent = "Memuat naik dokumen…"; const [d] = await uploadDocs("ssm", [file]); args.doc_path = d.path; args.doc_name = d.name; }
    const r = await rpc("seller_request_rename", args); $("#renameDialog").close(); toast(r.message, "good"); load();
  } catch (err) { toast(err.message, "bad"); }
  finally { btn.disabled = false; btn.textContent = "Hantar permohonan"; }
});

// Menu dashboard seller — panel disembunyikan dengan kelas "tab-off" supaya logik "hidden" lain tidak terganggu
function showTab(t, scroll) {
  if (!$(`#tabs [data-tab="${t}"]`)) t = "products";
  tab = t; $$("#tabs [data-tab]").forEach(x => x.classList.toggle("active", x.dataset.tab === t));
  $$("[data-tabp]").forEach(p => p.classList.toggle("tab-off", p.dataset.tabp !== t));
  try { sessionStorage.setItem("iq_seller_tab", t); } catch {}
  if (scroll) { const n = $("#tabs"); const y = n.getBoundingClientRect().top + scrollY - 70; if (scrollY > y) scrollTo({ top: y, behavior: "smooth" }); }
}
$("#tabs").addEventListener("click", e => { const b = e.target.closest("[data-tab]"); if (b) showTab(b.dataset.tab, true); });
try { showTab(sessionStorage.getItem("iq_seller_tab") || "products"); } catch { showTab("products"); }

// ---------- Editor produk ----------
const pf = $("#prodForm");
$("#iconPick").innerHTML = Object.keys(ICONS).map(k => '<label><input type="radio" name="icon" value="' + k + '">' + iconSvg(k) + esc(ICON_NAMES[k]) + "</label>").join("");
function syncProd() {
  const st = D.settings;
  $("#fileField").hidden = pf.kind.value !== "download"; $("#appField").hidden = pf.kind.value !== "license";
  pf.app_url.required = pf.kind.value === "license";
  pf.file.required = pf.kind.value === "download" && !editing?.file_name;
  const lvSpan = pf.querySelector(".lvl-row .field > span"), lvStar = lvSpan && lvSpan.querySelector(".req-star.manual");
  if (pf.category.value === "Pendidikan" && lvSpan && !lvStar) lvSpan.insertBefore(Object.assign(document.createElement("b"), { className: "req-star manual", textContent: "*" }), lvSpan.querySelector(".hint"));
  if (pf.category.value !== "Pendidikan" && lvStar) lvStar.remove();
  $("#affRateBox").hidden = !pf.aff_open.checked;
  pf.aff_rate.min = st.aff_min_pct; pf.aff_rate.max = st.aff_max_pct; pf.aff_rate.required = pf.aff_open.checked;
  $("#affRange").textContent = st.aff_min_pct + "%–" + st.aff_max_pct + "%";
  const dl = pf.description.value.trim().length;
  $("#descCount").textContent = dl < 20 ? dl + " / 20 aksara minimum" : dl + " / 600 aksara";
  $("#descCount").classList.toggle("bad", dl < 20);
  $("#capPrev").textContent = "Kapsyen pada kad produk (5 patah perkataan pertama): " + (BD.cap(pf.description.value) || "—");
  $("#prodSplit").innerHTML = splitHtml(toSen(pf.price.value), pf.aff_open.checked ? parseInt(pf.aff_rate.value || "0", 10) : 0, st);
}
function preview(src) { $("#imgPreview").style.setProperty("--c", pf.color.value); $("#imgPreview").innerHTML = src ? BD.photoHtml(src, "") : iconSvg(pf.icon.value || "worksheet"); }
const mediaEd = BD.mediaEditor($("#mediaBox"));
const xFiles = ExtraFiles($("#extraFiles"), { accept: pf.file.getAttribute("accept") || "", maxMB: 500 });
function openProd(p) {
  editing = p; pf.reset(); mediaEd.set(p); xFiles.set(p);
  $("#prodTitle").textContent = p ? "Edit produk" : "Produk baharu";
  pf.title.value = p?.title || ""; pf.description.value = p?.description || "";
  pf.title_en.value = p?.title_en || ""; pf.description_en.value = p?.description_en || ""; pf.querySelector(".en-box").open = !!(p?.title_en || p?.description_en); pf.kind.value = p?.kind || "download"; pf.category.value = p ? BD.catOf(p) : "Pendidikan";
  BD.fillLevelPickers(pf, p);
  pf.price.value = p ? (p.price_sen / 100).toFixed(2) : ""; pf.app_url.value = p?.app_url || ""; pf.color.value = p?.color || "#9b7bff"; pf.licence_note.value = p?.licence_note || "";
  pf.aff_open.checked = p ? !!p.aff_open : true; pf.aff_rate.value = p?.aff_rate_pct || 10;
  pf.sale_price.value = p?.sale_price_sen != null ? (p.sale_price_sen / 100).toFixed(2) : "";
  pf.sale_ends_at.value = (() => { if (!p?.sale_ends_at) return ""; const d = new Date(p.sale_ends_at); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); })();
  removeImg = false; $("#removeImage").hidden = !p?.image_path; $("#reviewRule").hidden = !p;
  pf.image.required = !p?.image_path; // gambar produk wajib
  (pf.querySelector('[name=icon][value="' + (p?.icon || "worksheet") + '"]') || pf.querySelector("[name=icon]")).checked = true;
  $("#currentFile").textContent = p?.file_name ? "Fail semasa: " + p.file_name + " (pilih fail baharu untuk menggantikan)" : "Tiada fail lagi";
  $("#reviewNote").hidden = !(p && (p.review_note || p.review_status === "approved"));
  $("#reviewNote").textContent = p?.review_note ? "Nota admin: " + p.review_note : "Produk ini sedang live di kedai.";
  preview(imageUrl(p?.image_path)); syncProd();
  $("#prodDialog").showModal();
}
["input", "change"].forEach(ev => pf.addEventListener(ev, e => { if (e.target.name !== "image") syncProd(); }));
let removeImg = false;
pf.image.addEventListener("change", () => { const f = pf.image.files[0]; if (f) { removeImg = false; preview(URL.createObjectURL(f)); } });
$("#removeImage").addEventListener("click", () => { removeImg = true; pf.image.value = ""; $("#removeImage").hidden = true; pf.image.required = true; preview(""); });
$("#iconPick").addEventListener("change", () => { if (!pf.image.files[0]) preview(removeImg ? "" : imageUrl(editing?.image_path)); });
$$("[data-close]").forEach(b => b.addEventListener("click", () => b.closest("dialog").close()));
$("#newProd").addEventListener("click", () => openProd(null));

async function upload(bucket, file) {
  const s = await BD.session();
  const path = "sellers/" + s.user.id + "/" + Date.now() + "-" + safeName(file.name);
  if (bucket === "product-files") {   // fail produk → Cloudflare R2
    try { return await BD.r2Upload(path, file); }
    catch (err) { throw new Error("Fail gagal dimuat naik: " + err.message); }
  }
  const { error } = await sb.storage.from(bucket).upload(path, file, { upsert: false, contentType: file.type || undefined });
  if (error) throw new Error((bucket === "product-files" ? "Fail" : "Gambar") + " gagal dimuat naik: " + error.message);
  return path;
}

pf.addEventListener("submit", async e => {
  e.preventDefault();
  const btn = $("#prodSave"); btn.disabled = true; btn.textContent = "Menghantar…";
  try {
    const args = { id: editing?.id || null, title: pf.title.value.trim(), description: pf.description.value.trim(), kind: pf.kind.value, category: pf.category.value,
      price_sen: toSen(pf.price.value), app_url: pf.app_url.value.trim(), icon: pf.icon.value, color: pf.color.value, licence_note: pf.licence_note.value.trim(),
      aff_open: pf.aff_open.checked, aff_rate_pct: parseInt(pf.aff_rate.value || "0", 10),
      sale_price_sen: pf.sale_price.value === "" ? null : toSen(pf.sale_price.value),
      sale_ends_at: pf.sale_ends_at.value ? new Date(pf.sale_ends_at.value).toISOString() : null, remove_image: removeImg,
      levels: BD.readLevels(pf), subject: pf.subject.value || null };
    mediaEd.validate();
    if (args.category === "Pendidikan" && !args.levels.length) throw new Error("Pilih sekurang-kurangnya satu Tahap untuk produk Pendidikan.");
    if (!(args.price_sen >= MIN_PRICE_SEN)) throw new Error("Harga minimum produk seller ialah " + rm(MIN_PRICE_SEN) + ". Produk dengan harga lebih rendah ditolak secara automatik.");
    if (args.sale_price_sen != null && args.sale_price_sen < MIN_PRICE_SEN) throw new Error("Harga promosi juga mesti sekurang-kurangnya " + rm(MIN_PRICE_SEN) + ".");
    if (args.sale_price_sen != null && args.sale_price_sen >= args.price_sen) throw new Error("Harga promosi mesti lebih rendah daripada harga asal.");
    if (args.sale_price_sen != null && args.sale_ends_at && new Date(args.sale_ends_at) <= new Date()) throw new Error("Tarikh tamat promosi sudah lepas.");
    const file = pf.file.files[0], img = pf.image.files[0];
    if (file && file.size > 500 * 1024 * 1024) throw new Error("Fail terlalu besar (maksimum 500MB). Untuk video panjang, guna jenis \"App / kursus\" dengan pautan.");
    if (img && img.size > 5 * 1024 * 1024) throw new Error("Gambar terlalu besar (maksimum 5MB).");
    if (file && args.kind === "download") { btn.textContent = "Memuat naik fail…"; args.file_path = await upload("product-files", file); args.file_name = safeName(file.name); }
    if (img) { btn.textContent = "Memuat naik gambar…"; args.image_path = await upload("product-images", img); }
    const r = await rpc("seller_save_product", args);
    // Fail tambahan (bundle) — maksimum 4 lagi, jumlah 5 fail
    let xMsg = null;
    if (r.id && (xFiles.changed(editing) || args.kind !== "download")) {
      if (args.kind === "download") btn.textContent = "Memuat naik fail tambahan…";
      const list = args.kind === "download" ? await xFiles.values(f => upload("product-files", f)) : [];
      const x = await rpc("seller_set_extra_files", { p_id: r.id, p_files: list });
      if (x.removed?.length) { try { await sb.storage.from("product-files").remove(x.removed.filter(v => /^sellers\//.test(v))); } catch {} }
      if (x.review) xMsg = x.message;
    }
    // Pratonton (galeri / video / demo) disimpan berasingan dan dipaparkan terus tanpa semakan
    const tEn = pf.title_en.value.trim() || null, dEn = pf.description_en.value.trim() || null;
    const enChanged = tEn !== (editing?.title_en || null) || dEn !== (editing?.description_en || null);
    let msg = xMsg && r.live ? xMsg : r.message;
    if (r.id && (mediaEd.changed(editing) || enChanged)) {
      btn.textContent = "Memuat naik galeri…";
      const m = await mediaEd.values(f => upload("product-images", f));
      const m2 = await rpc("seller_product_media", { p_id: r.id, p_gallery: m.gallery, p_video: m.video_url, p_demo: m.demo_url, p_title_en: tEn, p_desc_en: dEn });
      if (m2.review) msg = m2.message;
    }
    $("#prodDialog").close(); toast(msg, "good"); load();
  } catch (err) { toast(err.message, "bad"); }
  btn.disabled = false; btn.textContent = "Simpan";
});

$("#prodList").addEventListener("click", async e => {
  const ed = e.target.closest("[data-edit]"), tg = e.target.closest("[data-toggle]"), af = e.target.closest("[data-aff]");
  const find = id => D.products.find(p => p.id === id);
  try {
    if (ed) return openProd(find(ed.dataset.edit));
    const dl = e.target.closest("[data-del]");
    if (dl) {
      const p = find(dl.dataset.del);
      const ok = await BD.confirmBox("Padam produk?", "<p style='margin:0 0 8px'><b>" + esc(p.title) + "</b></p><p class='muted' style='margin:0'>Jika produk ini belum pernah dibeli, ia dipadam terus bersama failnya. Jika sudah ada pembeli, ia hanya diarkibkan — dibuang dari kedai dan senarai anda, tetapi pembeli lama masih boleh memuat turunnya.</p><p class='muted' style='margin:8px 0 0'>Tindakan ini tidak boleh dibatalkan.</p>", "Ya, padam");
      if (!ok) return;
      const r = await rpc("seller_delete_product", { p_id: p.id });
      if (r.mode === "deleted" && r.files) {
        const imgs = [r.files.image, ...(r.files.gallery || [])].filter(x => x && /^sellers\//.test(x));
        const fls = [r.files.file, ...(r.files.extra || [])].filter(x => x && /^sellers\//.test(x));
        try { if (fls.length) await sb.storage.from("product-files").remove(fls); if (imgs.length) await sb.storage.from("product-images").remove(imgs); } catch {}
      }
      toast(r.message, "good"); return load();
    }
    if (tg) { const p = find(tg.dataset.toggle); toast((await rpc("seller_toggle_product", { p_id: p.id, p_active: !p.active })).message, "good"); return load(); }
    if (af) openAff(find(af.dataset.aff));
  } catch (err) { toast(err.message, "bad"); }
});

// ---------- Profil kedai ----------
let removeBanner = false;
$("#storeForm").addEventListener("input", e => { if (!["logo", "banner"].includes(e.target.name)) renderPreview(); });
$("#storeForm").addEventListener("change", e => { if (["logo", "banner"].includes(e.target.name)) { if (e.target.name === "banner") removeBanner = false; renderPreview(); } });
$("#removeBanner").addEventListener("click", () => { $("#storeForm").banner.value = ""; removeBanner = true; renderPreview(); });
$("#swatches").addEventListener("click", e => { const b = e.target.closest("[data-c]"); if (!b) return; $("#storeForm").banner_color.value = b.dataset.c; renderPreview(); });
$("#swatches").addEventListener("input", e => { if (e.target.id === "swCustom") { $("#storeForm").banner_color.value = e.target.value; renderPreview(); } });
$("#storeForm").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target, b = f.querySelector("[type=submit]"); b.disabled = true;
  try {
    const args = { about: f.about.value.trim(), tagline: f.tagline.value.trim(), banner_color: f.banner_color.value,
      socials: Object.fromEntries(["facebook", "instagram", "tiktok", "youtube", "website"].map(k => [k, f[k].value.trim()])) };
    const logo = f.logo.files[0];
    if (logo) { if (logo.size > 2 * 1024 * 1024) throw new Error("Logo terlalu besar (maksimum 2MB)."); args.logo_path = await upload("product-images", logo); }
    const bnFile = f.banner.files[0];
    if (bnFile && bnFile.size > 3 * 1024 * 1024) throw new Error("Gambar banner terlalu besar (maksimum 3MB).");
    let msg = (await rpc("seller_update_store", args)).message;
    if (bnFile || removeBanner) {
      b.textContent = bnFile ? "Memuat naik banner…" : b.textContent;
      const r = await rpc("seller_set_banner", { p_path: bnFile ? await upload("product-images", bnFile) : null });
      if (r.old && /^sellers\//.test(r.old)) { try { await sb.storage.from("product-images").remove([r.old]); } catch {} }
      msg = r.message;
    }
    toast(msg, "good"); f.logo.value = ""; f.banner.value = ""; removeBanner = false; load();
  } catch (err) { toast(err.message, "bad"); }
  b.disabled = false; b.textContent = "Simpan profil kedai";
});
$("#copyStore").addEventListener("click", async () => { toast((await BD.copyText($("#storeLink").value)) ? "Pautan kedai disalin." : "Salin secara manual.", "good"); });

// ---------- Perjanjian penuh dalam dialog ----------
let agreeLoaded = false;
document.addEventListener("click", async e => {
  const a = e.target.closest("[data-agree]"); if (!a) return;
  e.preventDefault();
  $("#agreeDialog").showModal();
  if (agreeLoaded) return;
  try {
    const html = await (await fetch("perjanjian-seller.html")).text();
    const doc = new DOMParser().parseFromString(html, "text/html").querySelector(".legal-doc");
    doc.querySelector(".legal-actions")?.remove();
    $("#agreeBody").innerHTML = doc.innerHTML; agreeLoaded = true;
  } catch { location.href = "perjanjian-seller.html"; }
});

// ---------- Tetapan affiliate (terus terpakai, tanpa semakan semula) ----------
const af = $("#affForm"); let affP = null;
function syncAff() {
  const st = D.settings;
  $("#affDRate").hidden = !af.open.checked; af.rate.min = st.aff_min_pct; af.rate.max = st.aff_max_pct; af.rate.required = af.open.checked;
  $("#affDRange").textContent = st.aff_min_pct + "%–" + st.aff_max_pct + "%";
  $("#affDSplit").innerHTML = splitHtml(affP.price_sen, af.open.checked ? parseInt(af.rate.value || "0", 10) : 0, st);
}
function openAff(p) { affP = p; $("#affTitle").textContent = p.title; af.open.checked = !!p.aff_open; af.rate.value = p.aff_rate_pct || 10; syncAff(); $("#affDialog").showModal(); }
af.addEventListener("input", syncAff); af.addEventListener("change", syncAff);
af.addEventListener("submit", async e => {
  e.preventDefault();
  try { const r = await rpc("seller_set_affiliate", { p_id: affP.id, p_open: af.open.checked, p_rate: parseInt(af.rate.value || "0", 10) }); $("#affDialog").close(); toast(r.message, "good"); load(); }
  catch (err) { toast(err.message, "bad"); }
});

$("#bankForm").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target;
  try { await rpc("seller_update_bank", { bank_name: f.bank_name.value, bank_account_name: f.bank_account_name.value.trim(), bank_account_no: f.bank_account_no.value });
    f.bank_account_no.value = ""; toast("Akaun bank dikemas kini. Menunggu pengesahan admin.", "good"); load(); }
  catch (err) { toast(err.message, "bad"); }
});

$("#reApply").addEventListener("click", async e => {
  const b = e.currentTarget; b.disabled = true;
  try { const r = await rpc("seller_reapply_reset"); toast(r.message || "Sila isi semula borang.", "good"); await load(); scrollTo({ top: 0, behavior: "smooth" }); }
  catch (err) { toast(err.message, "bad"); }
  b.disabled = false;
});
$("#moreDocs").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target, b = f.querySelector("[type=submit]");
  b.disabled = true; b.textContent = "Memuat naik…";
  try {
    const info = {};
    $$("[data-fix]", f).forEach(el => { const v = el.value.trim(), k = el.dataset.fix, cur = (D.seller || {})[k] || "";
      if (v && v !== cur) info[k] = v; });
    const need = (f.dataset.needDocs || "").split(",").filter(Boolean);
    if (need.length && !f.docs.files.length && !Object.keys(info).length) throw new Error("Sila muat naik dokumen yang diminta (" + need.map(d => DOC_TYPES[d]).join(", ") + ").");
    const docs = f.docs.files.length ? await uploadDocs(f.type.value, [...f.docs.files]) : [];
    const r = await rpc("seller_resubmit", { p_info: info, p_documents: docs, p_note: f.note.value.trim() || null });
    f.reset(); toast(r.message, "good"); load();
  } catch (err) { toast(err.message, "bad"); }
  b.disabled = false; b.textContent = "Hantar pembetulan";
});

async function guestSubmit(f, b) {
  let created = null;
  try {
    if (f.email.value.trim().toLowerCase() !== f.email2.value.trim().toLowerCase()) throw new Error("E-mel tidak sama. Sila taip semula e-mel anda.");
    if (f.password.value !== f.password2.value) throw new Error("Kata laluan tidak sama. Sila taip semula.");
    const pick = (type, list) => [...list].map(file => ({ type, file }));
    const items = [...pick("ic", f.doc_ic.files), ...pick("bank", f.doc_bank.files), ...(f.seller_type.value !== "Individu" ? pick("ssm", f.doc_ssm.files) : []), ...pick("other", f.doc_other.files)];
    for (const { file } of items) {
      if (file.size > 5 * 1024 * 1024) throw new Error(file.name + " terlalu besar (maksimum 5MB).");
      if (!/^image\/|pdf$/.test(file.type) && !/\.pdf$/i.test(file.name)) throw new Error(file.name + ": hanya JPG, PNG atau PDF.");
    }
    const mime = file => file.type || (/\.pdf$/i.test(file.name) ? "application/pdf" : "image/jpeg");
    b.textContent = "Mencipta akaun…";
    const st = await api("seller-signup", { step: "start", email: f.email.value.trim(), password: f.password.value, full_name: f.full_name.value.trim(), phone: f.phone.value.trim(),
      files: items.map(x => ({ type: x.type, name: x.file.name, mime: mime(x.file), size: x.file.size })) });
    created = st.email;
    b.textContent = "Memuat naik dokumen…";
    for (const u of st.uploads) {
      const file = items[u.i].file;
      const { error } = await sb.storage.from("seller-docs").uploadToSignedUrl(u.path, u.token, file, { contentType: mime(file) });
      if (error) throw new Error("Dokumen gagal dimuat naik: " + error.message);
    }
    b.textContent = "Menghantar permohonan…";
    await api("seller-signup", { step: "finish", ticket: st.ticket, store_name: f.store_name.value.trim(), seller_type: f.seller_type.value, about: f.about.value.trim(),
      full_name: f.full_name.value.trim(), id_no: f.id_no.value.trim(), ssm_no: f.ssm_no.value.trim(), phone: f.phone.value.trim(), address: f.address.value.trim(),
      bank_name: f.bank_name.value, bank_account_name: f.bank_account_name.value.trim(), bank_account_no: f.bank_account_no.value,
      documents: st.uploads.map(u => ({ type: u.type, path: u.path, name: u.name })), declarations: $$("[name=decl]", f).map(c => c.checked), signature: f.signature.value });
    $("#vPitch").hidden = true; setGuest(false);
    $("#stIcon").textContent = "✓"; $("#stIcon").className = "status-icon";
    $("#stTitle").textContent = "Permohonan seller dihantar!";
    $("#stText").innerHTML = "Akaun log masuk anda telah dicipta dan permohonan " + esc(f.store_name.value.trim()) + " sedang menunggu semakan admin (biasanya 1–2 hari bekerja)." +
      (st.confirm ? "<br><br><b>Langkah seterusnya:</b> buka e-mel <b>" + esc(st.email) + "</b> dan klik pautan pengesahan (semak juga folder Spam). Selepas itu klik <b>Log masuk seller</b> untuk melihat status permohonan." : "");
    $("#infoReq").hidden = true; $("#moreDocs") && ($("#moreDocs").hidden = true); $("#stFeedback").hidden = true; $("#reApplyBox").hidden = true;
    if (!$("#stLogin")) $("#stText").insertAdjacentHTML("afterend", '<a class="button primary" id="stLogin" href="akaun.html?next=seller" style="margin-top:14px">Log masuk seller</a>');
    show("vStatus"); scrollTo({ top: 0, behavior: "smooth" });
  } catch (err) {
    toast(created ? "Akaun " + created + " telah dicipta, tetapi permohonan belum lengkap: " + err.message + " Sahkan e-mel anda, log masuk seller, dan hantar semula borang." : err.message, "bad");
  }
}

$("#applyForm").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target, b = f.querySelector("[type=submit]");
  b.disabled = true; b.textContent = "Menghantar…";
  if (guest) { await guestSubmit(f, b); b.disabled = false; b.textContent = "Terima perjanjian & hantar permohonan"; return; }
  try {
    b.textContent = "Memuat naik dokumen…";
    const docs = [
      ...(await uploadDocs("ic", [...f.doc_ic.files])),
      ...(await uploadDocs("bank", [...f.doc_bank.files])),
      ...(f.seller_type.value !== "Individu" ? await uploadDocs("ssm", [...f.doc_ssm.files]) : []),
      ...(await uploadDocs("other", [...f.doc_other.files])),
    ];
    b.textContent = "Menghantar…";
    await rpc("seller_apply", { store_name: f.store_name.value.trim(), seller_type: f.seller_type.value, about: f.about.value.trim(), full_name: f.full_name.value.trim(), id_no: f.id_no.value.trim(),
      ssm_no: f.ssm_no.value.trim(), phone: f.phone.value.trim(), address: f.address.value.trim(), bank_name: f.bank_name.value, bank_account_name: f.bank_account_name.value.trim(),
      bank_account_no: f.bank_account_no.value, documents: docs, declarations: $$("[name=decl]", f).map(c => c.checked), signature: f.signature.value });
    api("welcome-email", { kind: "seller_applied" }).catch(() => {});
    toast("Permohonan dihantar. Kami akan maklumkan selepas disemak.", "good"); scrollTo({ top: 0, behavior: "smooth" }); load();
  } catch (err) { toast(err.message, "bad"); }
  b.disabled = false; b.textContent = "Terima perjanjian & hantar permohonan";
});

const SELLER_FALLBACK = { commission_pct: 25, hold_days: 14, aff_min_pct: 5, aff_max_pct: 50, intro_pct: 25, intro_days: 90, tiers: [{ min_sen: 0, pct: 25 }, { min_sen: 50000, pct: 20 }, { min_sen: 200000, pct: 15 }] };
async function load() {
  $("#vPitch").hidden = true;
  const fallback = SELLER_FALLBACK; setGuest(false);
  if (!ready) { show(null); renderPitch(fallback, false); return; }
  const s = await BD.session();
  if (!s) { show(null); renderPitch(fallback, false); return; }
  try {
    D = await rpc("seller_dashboard");
    if (!D.seller) { renderPitch(D.settings, true); return renderApply(D); }
    if (D.seller.status === "active") { renderDash(); if (window.renderSellerNotif) window.renderSellerNotif(D); loadSellerCp(); loadSellerRv(); return; }
    renderStatus(D.seller);
  } catch (err) { toast(err.message, "bad"); }
}
// ---------- Aduan pelanggan (dirujuk oleh admin) ----------
let scpRows = [], scpOpen = null;
const SDT = new Intl.DateTimeFormat("ms-MY", { day: "numeric", month: "short", year: "numeric" });
async function loadSellerCp() {
  try { scpRows = await rpc("seller_complaints"); } catch (err) { $("#scpList").innerHTML = '<div class="empty-box">' + esc(err.message) + "</div>"; return; }
  const need = scpRows.filter(c => c.status === "referred" && !c.seller_replied_at).length;
  $("#scpBadge").hidden = !need; $("#scpBadge").textContent = need;
  $("#scpList").innerHTML = scpRows.length ? scpRows.map(c => '<button type="button" class="cp-item' + (c.late ? " is-late" : "") + '" data-scp="' + esc(c.id) + '"><div><h4>' + esc(c.product_title) + '</h4><div class="muted">' +
    esc(c.ref_no) + " · " + esc(c.type_label) + " · dirujuk " + SDT.format(new Date(c.referred_at)) + '</div></div><div class="cp-side">' + Aduan.pill(c) + Aduan.due(c) + "</div></button>").join("")
    : '<div class="empty-box">Tiada aduan untuk produk anda. Teruskan kerja yang baik! 🎉</div>';
  if (scpOpen && $("#scpView").open) openSellerCp(scpOpen);
}
function openSellerCp(id) {
  const c = scpRows.find(x => x.id === id); if (!c) return; scpOpen = id;
  $("#scpTitle").textContent = "Aduan " + c.ref_no;
  $("#scpBody").innerHTML = '<div class="cp-head">' + Aduan.pill(c) + "<b>" + esc(c.product_title) + '</b><span class="muted">' + esc(c.type_label) + "</span>" + Aduan.due(c) + "</div>" +
    (c.status === "referred" && !c.seller_replied_at ? '<p class="cp-note" style="margin:0">Balasan anda dilihat oleh pelanggan dan admin. Jika fail rosak, muat naik fail yang betul di tab <b>Produk saya</b> (admin akan menyemak fail baharu), kemudian maklumkan di sini.</p>' : "") +
    Aduan.thread(c, "seller") +
    (["closed", "resolved"].includes(c.status) ? '<p class="muted" style="margin:0">Aduan ini telah ' + (c.status === "closed" ? "ditutup" : "diselesaikan") + " oleh admin.</p>"
      : '<form class="cp-reply" id="scpReply"><label class="field"><span>Balasan anda</span><textarea name="body" required maxlength="3000" placeholder="cth: Maaf atas kesulitan. Fail telah dikemas kini — sila muat turun semula daripada Akaun saya."></textarea></label>' +
        Aduan.shareFields(c) + '<div class="row"><label class="check" style="font-size:13px"><input type="checkbox" name="internal"> Nota kepada admin sahaja (pelanggan tidak nampak)</label><input type="file" name="files" accept="image/*,application/pdf" multiple><button class="button primary" type="submit">Hantar balasan</button></div></form>');
  if (!$("#scpView").open) $("#scpView").showModal();
  const t = $("#scpBody .cp-thread"); if (t) t.scrollTop = t.scrollHeight;
}
$("#scpList").addEventListener("click", e => { const b = e.target.closest("[data-scp]"); if (b) openSellerCp(b.dataset.scp); });
$("#scpView").addEventListener("close", () => { scpOpen = null; });
$("#scpBody").addEventListener("submit", async e => {
  if (e.target.id !== "scpReply") return;
  e.preventDefault(); const f = e.target, b = f.querySelector("[type=submit]"); b.disabled = true;
  try {
    const links = Aduan.readLinks(f), files = await Aduan.upload(f.files);
    await rpc("complaint_reply", { p_id: scpOpen, p_body: f.body.value, p_files: files, p_internal: f.internal.checked, p_links: links });
    toast("Balasan dihantar.", "good"); await loadSellerCp();
  } catch (err) { toast(err.message, "bad"); b.disabled = false; }
});

// ---------- Ulasan produk seller ----------
async function loadSellerRv() {
  let rows = [];
  try { rows = await rpc("seller_reviews"); } catch (err) { $("#srvList").innerHTML = '<div class="empty-box">' + esc(err.message) + "</div>"; return; }
  const n = rows.length, avg = n ? rows.reduce((t, r) => t + r.rating, 0) / n : 0;
  $("#srvSum").innerHTML = n ? BD.stars(avg) + " <b>" + avg.toFixed(1) + "</b> purata daripada " + n + " ulasan" : "";
  $("#srvList").innerHTML = n ? rows.map(r => BD.reviewCard(r, { product: true }).replace("</article>",
      '<form class="rv-reply-form" data-srv="' + esc(r.id) + '"><input name="reply" maxlength="600" placeholder="' + (r.reply ? "Edit balasan anda…" : "Tulis balasan awam…") + '" value="' + esc(r.reply_role === "seller" ? r.reply || "" : "") + '"><button class="btn-sm solid" type="submit">' + (r.reply_role === "seller" ? "Kemas kini" : "Balas") + "</button></form></article>")).join("")
    : '<div class="empty-box">Belum ada ulasan untuk produk anda. Ulasan muncul di sini selepas pembeli mengulas dan admin meluluskannya.</div>';
}
$("#srvList").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target.closest("[data-srv]"); if (!f) return;
  try { toast((await rpc("seller_review_reply", { p_id: f.dataset.srv, p_reply: f.reply.value })).message, "good"); loadSellerRv(); } catch (err) { toast(err.message, "bad"); }
});

if (ready) sb.auth.onAuthStateChange(ev => { if (ev === "SIGNED_OUT" || ev === "SIGNED_IN") load(); });
load(); BD.syncAccountLink();
