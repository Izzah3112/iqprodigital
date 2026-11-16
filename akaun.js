// BijakDigital — halaman akaun pelanggan
const { sb, ready, esc, rm, $, api, imageUrl, toast, iconSvg } = BD;
const params = new URLSearchParams(location.search);
const show = id => ["authCard", "dashboard", "demoCard"].forEach(x => ($("#" + x).hidden = x !== id));
const forms = ["loginForm", "registerForm", "forgotForm", "resetForm"];
const showForm = id => { forms.forEach(f => ($("#" + f).hidden = f !== id)); document.querySelectorAll("[data-tab]").forEach(b => b.classList.toggle("active", b.dataset.tab + "Form" === id)); };
const busy = (form, on, label) => { const b = form.querySelector("[type=submit]"); b.disabled = on; if (label) b.textContent = label; };
const DATE = new Intl.DateTimeFormat("ms-MY", { day: "numeric", month: "short", year: "numeric" });
const STATUS = { paid: "Dibayar", pending: "Belum dibayar", failed: "Gagal", cancelled: "Dibatalkan", refunded: "Dipulangkan" };
let recovering = false;

document.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => showForm(b.dataset.tab + "Form")));
$("#forgotBtn").addEventListener("click", () => showForm("forgotForm"));
document.querySelector("[data-back]").addEventListener("click", () => showForm("loginForm"));

$("#loginForm").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target; busy(f, true, "Sedang log masuk…");
  const { error } = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value });
  busy(f, false, "Log masuk");
  if (error) toast(/Email not confirmed/i.test(error.message) ? "Sila sahkan e-mel anda dahulu (semak peti masuk)." : "E-mel atau kata laluan salah.", "bad");
});

$("#registerForm").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target; busy(f, true, "Sedang mendaftar…");
  const { data, error } = await sb.auth.signUp({
    email: f.email.value.trim(), password: f.password.value,
    options: { data: { full_name: f.full_name.value.trim(), phone: f.phone.value.trim() }, emailRedirectTo: location.origin + "/akaun.html" + (params.get("next") ? "?next=" + params.get("next") : "") },
  });
  busy(f, false, "Daftar akaun");
  if (error) { toast(/registered/i.test(error.message) ? "E-mel ini sudah didaftarkan. Sila log masuk." : error.message, "bad"); return; }
  if (!data.session) { toast("Akaun dicipta. Semak e-mel anda untuk mengesahkan akaun.", "good"); showForm("loginForm"); }
});

$("#forgotForm").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target; busy(f, true);
  await sb.auth.resetPasswordForEmail(f.email.value.trim(), { redirectTo: location.origin + "/akaun.html" });
  busy(f, false); toast("Jika e-mel itu berdaftar, pautan tetapan semula telah dihantar.", "good"); showForm("loginForm");
});

$("#resetForm").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target; busy(f, true);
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
    try { const r = await api("download", { product: dl.dataset.dl }); location.href = r.url; }
    catch (err) { toast(err.message, "bad"); }
    dl.disabled = false; dl.textContent = t;
  }
  const cp = e.target.closest("[data-copy]");
  if (cp) { try { await navigator.clipboard.writeText(cp.dataset.copy); toast("License key disalin.", "good"); } catch { toast("Salin secara manual: " + cp.dataset.copy); } }
});

async function loadDashboard(user) {
  $("#pageTitle").textContent = "Akaun saya";
  $("#pageSub").textContent = "Produk yang anda beli, license key dan sejarah pembelian.";
  $("#pEmail").value = user.email;
  const [{ data: prof }, { data: lib }, { data: lic }, { data: orders }, { data: adm }] = await Promise.all([
    sb.from("profiles").select("full_name,phone").eq("id", user.id).maybeSingle(),
    sb.rpc("my_library"),
    sb.from("licenses").select("license_key,status,product_id").eq("user_id", user.id),
    sb.from("orders").select("id,order_no,created_at,total_sen,status,order_items(title)").eq("user_id", user.id).order("created_at", { ascending: false }),
    sb.from("admins").select("user_id").eq("user_id", user.id),
  ]);
  $("#pName").value = prof?.full_name || ""; $("#pPhone").value = prof?.phone || "";
  $("#adminLink").hidden = !(adm && adm.length);

  const keys = {}; (lic || []).forEach(l => (keys[l.product_id] = keys[l.product_id] || []).push(l));
  const items = (lib || []).filter(p => p.kind !== "bundle" || p.file_path);
  $("#library").innerHTML = items.length ? items.map(p => {
    const img = imageUrl(p.image_path);
    const ks = (keys[p.id] || []).map(k => k.status === "active"
      ? '<span class="key">' + esc(k.license_key) + ' <button type="button" data-copy="' + esc(k.license_key) + '">Salin</button></span>'
      : '<span class="key" style="opacity:.5">' + esc(k.license_key) + " (dibatalkan)</span>").join(" ");
    const actions = [
      p.file_path ? '<button class="btn-sm solid" type="button" data-dl="' + esc(p.id) + '">Muat turun</button>' : "",
      p.kind === "license" && p.app_url ? '<a class="btn-sm" href="' + esc(p.app_url) + '" target="_blank" rel="noopener">Buka produk</a>' : "",
    ].join("");
    return '<div class="lib-item"><div class="lib-thumb" style="--c:' + esc(p.color) + '">' + (img ? '<img src="' + esc(img) + '" alt="">' : iconSvg(p.icon)) + "</div>" +
      "<div><h3>" + esc(p.title) + '</h3><div class="muted">' + (p.kind === "license" ? "App berlesen — satu key, satu peranti pada satu masa" : esc(p.file_name || "Fail digital")) + "</div>" + ks + "</div>" +
      '<div class="lib-actions">' + (actions || '<span class="muted">Fail akan tersedia tidak lama lagi</span>') + "</div></div>";
  }).join("") : '<div class="empty-box">Belum ada produk. <a class="link-btn" href="index.html#produk">Lihat koleksi</a></div>';

  $("#orders").innerHTML = (orders || []).length ? orders.map(o =>
    "<tr><td><b>" + esc(o.order_no) + "</b></td><td>" + DATE.format(new Date(o.created_at)) + "</td><td>" + esc(o.order_items.map(i => i.title).join(", ")) +
    "</td><td>" + rm(o.total_sen) + '</td><td><span class="pill ' + o.status + '">' + (STATUS[o.status] || o.status) + "</span></td></tr>").join("")
    : '<tr><td colspan="5" class="muted">Tiada pesanan lagi.</td></tr>';
}

async function render() {
  if (!ready) { show("demoCard"); return; }
  if (recovering) { show("authCard"); showForm("resetForm"); $("#pageTitle").textContent = "Tetapkan kata laluan"; return; }
  const s = await BD.session();
  if (!s) { show("authCard"); return; }
  if (params.get("next") === "checkout") { location.href = "index.html#checkout"; return; }
  show("dashboard");
  loadDashboard(s.user);
}

if (ready) sb.auth.onAuthStateChange((event) => {
  if (event === "PASSWORD_RECOVERY") recovering = true;
  if (["SIGNED_IN", "SIGNED_OUT", "PASSWORD_RECOVERY"].includes(event)) setTimeout(render, 0);
});
if (params.get("next") === "checkout") $("#pageSub").textContent = "Log masuk atau daftar akaun untuk meneruskan pembayaran.";
render(); BD.syncAccountLink();
