// IQ Pro Digital — halaman akaun pelanggan
const { sb, ready, esc, rm, $, api, imageUrl, toast, iconSvg } = BD;
const params = new URLSearchParams(location.search);
const show = id => ["authCard", "dashboard", "demoCard"].forEach(x => ($("#" + x).hidden = x !== id));
const forms = ["loginForm", "registerForm", "forgotForm", "resetForm", "verifyBox"];
const showForm = id => { forms.forEach(f => ($("#" + f).hidden = f !== id)); document.querySelectorAll("[data-tab]").forEach(b => b.classList.toggle("active", b.dataset.tab + "Form" === id)); };
const busy = (form, on, label) => { const b = form.querySelector("[type=submit]"); b.disabled = on; if (label) b.textContent = label; };
const DATE = new Intl.DateTimeFormat("ms-MY", { day: "numeric", month: "short", year: "numeric" });
const STATUS = { paid: "Dibayar", pending: "Belum dibayar", failed: "Gagal", cancelled: "Dibatalkan", refunded: "Dipulangkan" };
let recovering = !!window.__iqRecovery; // pautan reset kata laluan dari e-mel

document.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => showForm(b.dataset.tab + "Form")));
$("#forgotBtn").addEventListener("click", () => showForm("forgotForm"));
if (params.get("lupa")) setTimeout(() => showForm("forgotForm"), 0);
document.querySelectorAll("[data-back]").forEach(b => b.addEventListener("click", () => showForm("loginForm")));
// E-mel belum disahkan → paparkan kotak pengesahan + butang hantar semula
const redirect = () => location.origin + "/akaun.html" + (params.get("next") ? "?next=" + params.get("next") : "");
const showVerify = email => { $("#vbEmail").textContent = email; $("#verifyBox").dataset.email = email; showForm("verifyBox"); };
$("#vbResend").addEventListener("click", async e => {
  const b = e.target; b.disabled = true;
  const { error } = await sb.auth.resend({ type: "signup", email: $("#verifyBox").dataset.email, options: { emailRedirectTo: redirect() } });
  toast(error ? (/rate|seconds|limit/i.test(error.message) ? "Tunggu sebentar sebelum menghantar semula (had keselamatan)." : error.message) : "E-mel pengesahan dihantar semula.", error ? "bad" : "good");
  setTimeout(() => (b.disabled = false), 30000);
});

$("#loginForm").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target; busy(f, true, "Sedang log masuk…");
  const { error } = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value });
  busy(f, false, "Log masuk");
  if (error) { if (/Email not confirmed/i.test(error.message)) { showVerify(f.email.value.trim()); toast("Sila sahkan e-mel anda dahulu (semak peti masuk).", "bad"); } else toast(/^Demo:/.test(error.message) ? error.message : "E-mel atau kata laluan salah.", "bad"); }
});

$("#registerForm").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target;
  if (f.email.value.trim().toLowerCase() !== f.email2.value.trim().toLowerCase()) { toast("E-mel tidak sama. Sila taip semula e-mel anda.", "bad"); f.email2.focus(); return; }
  if (f.password.value !== f.password2.value) { toast("Kata laluan tidak sama. Sila taip semula.", "bad"); f.password2.focus(); return; }
  busy(f, true, "Sedang mendaftar…");
  const { data, error } = await sb.auth.signUp({
    email: f.email.value.trim(), password: f.password.value,
    options: { data: { full_name: f.full_name.value.trim(), phone: f.phone.value.trim() }, emailRedirectTo: redirect() },
  });
  busy(f, false, "Daftar akaun");
  if (error) { toast(/registered/i.test(error.message) ? "E-mel ini sudah didaftarkan. Sila log masuk." : error.message, "bad"); return; }
  // Supabase: e-mel yang sudah berdaftar dipulangkan tanpa identiti (untuk elak pendedahan akaun)
  if (data.user && Array.isArray(data.user.identities) && !data.user.identities.length) { toast("E-mel ini sudah didaftarkan. Sila log masuk atau guna 'Lupa kata laluan'.", "bad"); showForm("loginForm"); return; }
  if (!data.session) { toast("Akaun dicipta. Semak e-mel anda untuk mengesahkan akaun.", "good"); showVerify(f.email.value.trim()); f.reset(); }
});

$("#forgotForm").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target; busy(f, true);
  const { error } = await sb.auth.resetPasswordForEmail(f.email.value.trim(), { redirectTo: location.origin + "/akaun.html" });
  busy(f, false);
  if (error) {
    const m = String(error.message || "");
    toast(/rate limit|too many|seconds/i.test(m) ? "Terlalu banyak permintaan dalam masa singkat. Sila tunggu beberapa minit, kemudian cuba lagi."
      : /smtp|sending|email/i.test(m) ? "E-mel tidak dapat dihantar sekarang. Sila cuba lagi sebentar lagi atau hubungi customerservices@iqprodigital.com."
      : m, "bad");
    return;
  }
  toast("Pautan tetapan semula telah dihantar. Semak peti masuk dan folder Spam e-mel anda.", "good"); showForm("loginForm");
});
// Pautan reset dari e-mel yang tamat tempoh / sudah digunakan
if (window.__iqAuthError) {
  const code = window.__iqAuthError.get("error_code") || "";
  history.replaceState(null, "", location.pathname + location.search);
  setTimeout(() => {
    toast(/expired|otp/i.test(code) ? "Pautan dalam e-mel sudah tamat tempoh atau telah digunakan. Sila minta pautan baharu." : "Pautan tidak sah. Sila minta pautan baharu.", "bad");
    showForm("forgotForm");
  }, 300);
}

$("#resetForm").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target;
  if (f.password.value !== f.password2.value) { toast("Kata laluan tidak sama. Sila taip semula.", "bad"); return; }
  busy(f, true);
  const { error } = await sb.auth.updateUser({ password: f.password.value });
  busy(f, false);
  if (error) { toast(error.message, "bad"); return; }
  recovering = false; toast("Kata laluan dikemas kini.", "good"); render();
});

$("#profileForm").addEventListener("submit", async e => {
  e.preventDefault();
  const { data: { user } } = await sb.auth.getUser();
  const { error } = await sb.from("profiles").update({ full_name: $("#pName").value.trim(), phone: $("#pPhone").value.trim() }).eq("id", user.id);
  toast(error ? "Profil tidak dapat disimpan." : "Profil disimpan.", error ? "bad" : "good");
});
$("#logoutBtn").addEventListener("click", async () => { await sb.auth.signOut(); location.href = "index.html"; });

$("#library").addEventListener("click", async e => {
  const dl = e.target.closest("[data-dl]");
  if (dl) {
    dl.disabled = true; const t = dl.textContent; dl.textContent = "Menyediakan…";
    try { const r = await BD.worker("download-url", { product: dl.dataset.dl, file: parseInt(dl.dataset.dlf || "0", 10) }); location.href = r.url; }
    catch (err) { toast(err.message, "bad"); }
    dl.disabled = false; dl.textContent = t;
  }
  const cp = e.target.closest("[data-copy]");
  if (cp) { if (await BD.copyText(cp.dataset.copy)) toast("License key disalin.", "good"); else { toast("Salin secara manual: " + cp.dataset.copy); } }
});

// ---------- Ulasan produk ----------
let rvMine = {}, rvUser = null;
$("#library").addEventListener("click", e => {
  const b = e.target.closest("[data-rv]"); if (!b) return;
  const f = $("#rvForm"), r = rvMine[b.dataset.rv];
  f.reset(); f.dataset.product = b.dataset.rv; $("#rvTitle").textContent = b.dataset.rvt;
  if (r) { f.querySelector('[name=rating][value="' + r.rating + '"]').checked = true; f.body.value = r.body; }
  $("#rvNote").hidden = !r; $("#rvDialog").showModal();
});
$("#rvDialog").addEventListener("click", e => { if (e.target.closest("[data-rvclose]")) $("#rvDialog").close(); });
$("#rvForm").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target, b = f.querySelector("[type=submit]");
  const rating = Number((f.querySelector("[name=rating]:checked") || {}).value || 0);
  if (!rating) { toast("Pilih bilangan bintang dahulu.", "bad"); return; }
  b.disabled = true;
  const { data, error } = await sb.rpc("review_submit", { p_product: f.dataset.product, p_rating: rating, p_body: f.body.value });
  b.disabled = false;
  if (error) { toast(error.message, "bad"); return; }
  $("#rvDialog").close(); toast(data.message, "good");
  const { data: { user } } = await sb.auth.getUser(); if (user) loadDashboard(user);
});

// ---- Kad profil (avatar, statistik) ----
function renderProfileCard(user, prof, lib, orders, isAdmin) {
  const name = (prof?.full_name || "").trim() || user.email.split("@")[0];
  const ini = name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join("") || "?";
  $("#pAvatar").textContent = ini; $("#pShowName").textContent = name; $("#pShowEmail").textContent = user.email;
  $("#pStatProd").textContent = (lib || []).length;
  $("#pStatOrd").textContent = (orders || []).filter(o => o.status === "paid").length;
  const sinceRaw = user.created_at || prof?.created_at;
  const since = sinceRaw ? new Date(sinceRaw) : null;
  $("#pStatSince").textContent = since ? new Intl.DateTimeFormat("ms-MY", { month: "short", year: "numeric" }).format(since) : "—";
  $("#pBadges").innerHTML = isAdmin ? '<span class="acc-badge admin">🛠 Admin</span>' : "";
  $("#licWarn").hidden = !(lib || []).length;   // amaran lesen dipaparkan sebaik sahaja pelanggan ada produk
}
// ---- Jana pendapatan: affiliate & seller (status ikut akaun) ----
async function renderEarn() {
  let r = null; try { const { data } = await sb.rpc("my_roles"); r = data; } catch {}
  if (!r) return;
  if (r.rate_pct) { $("#earnRate").textContent = r.rate_pct + "%"; $("#lwRate").textContent = r.rate_pct + "%"; }
  const a = r.affiliate, s = r.seller, badges = [];
  if (a) {
    const ok = a.status === "active" && a.member;
    $("#earnAffTxt").textContent = ok ? "Kod referral " + a.code + " aktif. Semak klik, jualan dan komisen anda." : a.status === "active" ? "Pendaftaran berjaya — bayar yuran keahlian untuk mengaktifkan kod anda." : a.status === "suspended" ? "Akaun affiliate digantung. Lihat butiran di dashboard." : "Permohonan affiliate anda sedang diproses.";
    $("#earnAffGo").textContent = ok ? "Dashboard →" : a.status === "active" ? "Bayar →" : "Lihat →";
    $("#earnAff").querySelector("b").textContent = "Dashboard affiliate";
    $("#earnAff").classList.add("joined");
    if (ok) badges.push('<span class="acc-badge aff">🔗 Affiliate · <span data-noi18n>' + esc(a.code) + "</span></span>");
    if (ok) { $("#lwGo").textContent = "Buka dashboard affiliate →"; $("#lwGo").previousElementSibling.innerHTML = "💡 Anda affiliate — kongsi pautan kod <b data-noi18n>" + esc(a.code) + "</b> untuk jana pendapatan secara sah."; }
  }
  if (s) {
    const ok = s.status === "active";
    $("#earnSelTxt").textContent = ok ? "Kedai " + s.store_name + " aktif. Urus produk dan jualan anda." : s.status === "pending" ? "Permohonan kedai " + s.store_name + " sedang disemak admin." : s.status === "suspended" ? "Akaun seller digantung. Lihat butiran di dashboard." : "Permohonan seller tidak diluluskan.";
    $("#earnSelGo").textContent = ok ? "Dashboard →" : "Lihat →";
    $("#earnSel").querySelector("b").textContent = "Dashboard seller";
    $("#earnSel").classList.add("joined");
    if (ok) badges.push('<span class="acc-badge sel">🏪 Seller</span>');
  }
  if (badges.length) $("#pBadges").insertAdjacentHTML("beforeend", badges.join(""));
}

async function loadDashboard(user) {
  $("#pageTitle").textContent = "Akaun saya";
  $("#pageSub").textContent = "Produk yang anda beli, license key dan sejarah pembelian.";
  $("#pEmail").value = user.email;
  const [{ data: prof }, { data: lib }, { data: lic }, { data: orders }, { data: adm }] = await Promise.all([
    sb.from("profiles").select("full_name,phone").eq("id", user.id).maybeSingle(),
    sb.rpc("my_library"),
    sb.from("licenses").select("license_key,status,product_id").eq("user_id", user.id),
    sb.from("orders").select("id,order_no,created_at,total_sen,status,order_items(product_id,title,kind)").eq("user_id", user.id).order("created_at", { ascending: false }),
    sb.from("admins").select("user_id").eq("user_id", user.id),
  ]);
  $("#pName").value = prof?.full_name || ""; $("#pPhone").value = prof?.phone || "";
  $("#adminLink").hidden = !(adm && adm.length);
  renderProfileCard(user, prof, lib, orders, adm && adm.length);
  renderEarn();

  const keys = {}; (lic || []).forEach(l => (keys[l.product_id] = keys[l.product_id] || []).push(l));
  // Ulasan: hanya produk yang dibeli (pesanan dibayar) boleh diulas
  const bought = new Set(); (orders || []).filter(o => o.status === "paid").forEach(o => o.order_items.forEach(i => i.product_id && bought.add(i.product_id)));
  const { data: myRv } = await sb.rpc("my_reviews"); rvMine = {}; (myRv || []).forEach(r => (rvMine[r.product_id] = r));
  const rvBtn = p => {
    if (!bought.has(p.id)) return "";
    const r = rvMine[p.id], st = r ? { pending: "⏳ Menunggu kelulusan", approved: "✓ Dipaparkan", hidden: "Tidak dipaparkan" }[r.status] : "";
    return '<button class="btn-sm' + (r ? "" : " rv-cta") + '" type="button" data-rv="' + esc(p.id) + '" data-rvt="' + esc(p.title) + '">' + (r ? BD.stars(r.rating) + " Edit ulasan" : "⭐ Beri ulasan") + "</button>" + (r ? '<small class="rv-st">' + st + "</small>" : "");
  };
  const items = (lib || []).filter(p => p.kind !== "bundle" || p.file_path);
  // Fail utama + fail tambahan (bundle, maks 5 fail)
  const dlButtons = p => {
    const extra = Array.isArray(p.extra_files) ? p.extra_files.filter(f => f && f.path) : [];
    if (!extra.length) return '<button class="btn-sm solid" type="button" data-dl="' + esc(p.id) + '">Muat turun</button>';
    const all = [{ name: p.file_name || "Fail 1" }, ...extra];
    return '<div class="dl-files"><small class="muted">' + all.length + ' fail dalam produk ini</small>' + all.map((f, i) =>
      '<button class="btn-sm' + (i ? "" : " solid") + '" type="button" data-dl="' + esc(p.id) + '" data-dlf="' + i + '" title="' + esc(f.name) + '">⬇ ' + esc(f.name || "Fail " + (i + 1)) + "</button>").join("") + "</div>";
  };
  $("#library").innerHTML = items.length ? items.map(p => {
    const img = imageUrl(p.image_path);
    const ks = (keys[p.id] || []).map(k => k.status === "active"
      ? '<span class="key">' + esc(k.license_key) + ' <button type="button" data-copy="' + esc(k.license_key) + '">Salin</button></span>'
      : '<span class="key" style="opacity:.5">' + esc(k.license_key) + " (dibatalkan)</span>").join(" ");
    const actions = [
      p.file_path ? dlButtons(p) : "",
      p.kind === "license" && p.app_url ? '<a class="btn-sm" href="' + esc(p.app_url) + '" target="_blank" rel="noopener">Buka produk</a>' : "",
      rvBtn(p),
    ].join("");
    return '<div class="lib-item"><div class="lib-thumb" style="--c:' + esc(p.color) + '">' + (img ? BD.photoHtml(img, p.title) : iconSvg(p.icon)) + "</div>" +
      "<div><h3>" + esc(p.title) + '</h3>' + (p.via_membership ? '<span class="pill approved" style="margin-bottom:4px">Akses keahlian affiliate · hingga ' + DATE.format(new Date(p.membership_expires_at)) + "</span>" : "") + '<div class="muted">' + (p.kind === "license" ? "App berlesen — satu key, satu peranti pada satu masa" : (p.extra_files?.length ? (p.extra_files.length + 1) + " fail digital" : esc(p.file_name || "Fail digital"))) + "</div>" + ks + "</div>" +
      '<div class="lib-actions">' + (actions || '<span class="muted">Fail akan tersedia tidak lama lagi</span>') + "</div></div>";
  }).join("") : '<div class="empty-box">Belum ada produk. <a class="link-btn" href="index.html#produk">Lihat koleksi</a></div>';

  $("#orders").innerHTML = (orders || []).length ? orders.map(o =>
    "<tr><td><b>" + esc(o.order_no) + "</b></td><td>" + DATE.format(new Date(o.created_at)) + "</td><td>" + esc(o.order_items.map(i => i.title).join(", ")) +
    "</td><td>" + rm(o.total_sen) + '</td><td><span class="pill ' + o.status + '">' + (STATUS[o.status] || o.status) + "</span>" + (["paid", "refunded"].includes(o.status) ? '<br><a class="link-btn" href="resit.html?order=' + o.id + '">Resit</a>' : "") +
    (["paid", "refunded"].includes(o.status) && o.order_items.some(i => i.product_id) ? '<br><button type="button" class="link-btn" data-cp-new="' + esc(o.id) + '">Buat aduan</button>' : "") + "</td></tr>").join("")
    : '<tr><td colspan="5" class="muted">Tiada pesanan lagi.</td></tr>';
  cpOrders = orders || [];
  loadComplaints();
}

// ---------- Aduan pelanggan ----------
let cpOrders = [], cpRows = [], cpOpenId = null;
const cpItem = c => '<button type="button" class="cp-item" data-cp="' + esc(c.id) + '"><div><h4>' + esc(c.product_title) + '</h4><div class="muted">' + esc(c.ref_no) + " · " + esc(c.type_label) +
  " · " + DATE.format(new Date(c.created_at)) + '</div></div><div class="cp-side">' + Aduan.pill(c) + '<span class="muted">' + (c.messages.length) + " mesej</span></div></button>";
async function loadComplaints() {
  const { data, error } = await sb.rpc("my_complaints");
  if (error) { $("#cpList").innerHTML = '<div class="empty-box">' + esc(error.message) + "</div>"; return; }
  cpRows = data || [];
  $("#cpList").innerHTML = cpRows.length ? cpRows.map(cpItem).join("") : '<div class="empty-box">Tiada aduan. Semoga semua produk anda berfungsi dengan baik 🙂</div>';
  if (cpOpenId && $("#cpView").open) openComplaint(cpOpenId);
}
function openComplaint(id) {
  const c = cpRows.find(x => x.id === id); if (!c) return; cpOpenId = id;
  $("#cpvTitle").textContent = "Aduan " + c.ref_no;
  const done = c.status === "closed";
  $("#cpvBody").innerHTML = '<div class="cp-head">' + Aduan.pill(c) + "<span><b>" + esc(c.product_title) + '</b></span><span class="muted">Pesanan ' + esc(c.order_no || "") + " · " + esc(c.type_label) + "</span></div>" +
    (c.status === "referred" ? '<p class="cp-note" style="margin:0">Aduan anda telah dirujuk kepada seller produk ini. Seller perlu membalas dalam 2 hari bekerja.</p>' : "") +
    (c.status === "resolved" ? '<p class="cp-note" style="margin:0">Aduan ini ditanda selesai' + (c.resolution ? ": " + esc(c.resolution) : ".") + " Masih ada masalah? Balas di bawah untuk buka semula.</p>" : "") +
    Aduan.thread(c, "customer") +
    (done ? '<p class="muted" style="margin:0">Aduan ini telah ditutup. Jika ada masalah baharu, buat aduan baharu daripada Sejarah pembelian.</p>'
      : '<form class="cp-reply" id="cpReplyForm"><label class="field"><span>Balasan anda</span><textarea name="body" required maxlength="3000" placeholder="Tulis maklumat tambahan atau balasan…"></textarea></label>' +
        '<div class="row"><input type="file" name="files" accept="image/*,application/pdf" multiple><button class="button primary" type="submit">Hantar balasan</button></div></form>');
  if (!$("#cpView").open) $("#cpView").showModal();
  const t = $("#cpvBody .cp-thread"); if (t) t.scrollTop = t.scrollHeight;
}
document.addEventListener("click", e => {
  const n = e.target.closest("[data-cp-new]");
  if (n) {
    const o = cpOrders.find(x => x.id === n.dataset.cpNew); if (!o) return;
    const f = $("#cpNewForm"); f.reset(); f.dataset.order = o.id; $("#cpOrderNo").textContent = o.order_no;
    const open = cpRows.filter(c => c.order_id === o.id && !["resolved", "closed"].includes(c.status)).map(c => c.product_id);
    f.product.innerHTML = o.order_items.filter(i => i.product_id).map(i => '<option value="' + esc(i.product_id) + '"' + (open.includes(i.product_id) ? " disabled" : "") + ">" + esc(i.title) + (open.includes(i.product_id) ? " (aduan sedang dibuka)" : "") + "</option>").join("");
    const first = [...f.product.options].find(x => !x.disabled);
    if (!first) { const c = cpRows.find(x => x.order_id === o.id && !["resolved", "closed"].includes(x.status)); toast("Pesanan ini sudah ada aduan terbuka — sila balas di situ."); if (c) openComplaint(c.id); return; }
    first.selected = true;
    $("#cpNew").showModal(); return;
  }
  const v = e.target.closest("[data-cp]"); if (v) { openComplaint(v.dataset.cp); return; }
  if (e.target.closest("[data-cclose]")) e.target.closest("dialog").close();
});
$("#cpView").addEventListener("close", () => { cpOpenId = null; });
$("#cpNewForm").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target, b = f.querySelector("[type=submit]");
  if (!f.product.value || f.product.selectedOptions[0]?.disabled) { toast("Pilih produk yang belum ada aduan terbuka.", "bad"); return; }
  b.disabled = true; b.textContent = "Menghantar…";
  try {
    const files = await Aduan.upload(f.files);
    const { data, error } = await sb.rpc("complaint_create", { p_order: f.dataset.order, p_product: f.product.value, p_type: f.ctype.value, p_body: f.body.value, p_files: files });
    if (error) throw new Error(error.message);
    $("#cpNew").close(); toast(data.message, "good");
    BD.api("complaint-notify", { ref_no: data.ref_no }).catch(() => {});   // maklumkan seller jika aduan dirujuk automatik
    await loadComplaints();
    const c = cpRows.find(x => x.ref_no === data.ref_no); if (c) openComplaint(c.id);
    document.getElementById("cpCard").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (err) { toast(err.message, "bad"); }
  b.disabled = false; b.textContent = "Hantar aduan";
});
$("#cpvBody").addEventListener("submit", async e => {
  if (e.target.id !== "cpReplyForm") return;
  e.preventDefault(); const f = e.target, b = f.querySelector("[type=submit]"); b.disabled = true;
  try {
    const files = await Aduan.upload(f.files);
    const { error } = await sb.rpc("complaint_reply", { p_id: cpOpenId, p_body: f.body.value, p_files: files });
    if (error) throw new Error(error.message);
    toast("Balasan dihantar.", "good"); await loadComplaints();
  } catch (err) { toast(err.message, "bad"); b.disabled = false; }
});

async function render() {
  if (!ready) { show("demoCard"); return; }
  if (recovering) { show("authCard"); showForm("resetForm"); $("#pageTitle").textContent = "Tetapkan kata laluan"; return; }
  const s = await BD.session();
  if (!s) { show("authCard"); return; }
  if (params.get("next") === "checkout") { location.href = "index.html#checkout"; return; }
  if (params.get("next") === "affiliate") { location.href = "affiliate.html"; return; }
  if (params.get("next") === "seller") { location.href = "seller.html"; return; }
  show("dashboard");
  loadDashboard(s.user);
}

if (ready) sb.auth.onAuthStateChange((event) => {
  if (event === "PASSWORD_RECOVERY") recovering = true;
  if (["SIGNED_IN", "SIGNED_OUT", "PASSWORD_RECOVERY"].includes(event)) setTimeout(render, 0);
});
if (params.get("next") === "checkout") $("#pageSub").textContent = "Log masuk atau daftar akaun untuk meneruskan pembayaran.";
render(); BD.syncAccountLink();
