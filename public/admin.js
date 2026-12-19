// IQ Pro Digital — panel admin (semua kawalan keselamatan dikuatkuasa oleh database / server)
const { sb, ready, esc, rm, $, api, imageUrl, toast, iconSvg, ICONS, ICON_NAMES, onSale } = BD;
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const DATE = new Intl.DateTimeFormat("ms-MY", { day: "numeric", month: "short", year: "numeric" });
const DATETIME = new Intl.DateTimeFormat("ms-MY", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const STATUS = { paid: "Dibayar", pending: "Belum dibayar", failed: "Gagal", cancelled: "Dibatalkan", refunded: "Dipulangkan" };
const CSTATUS = { pending: "Pending", approved: "Diluluskan", paid: "Dibayar", cancelled: "Dibatalkan" };
const MSTATE = { unpaid: "Yuran belum dibayar", active: "Ahli hingga", expiring: "Hampir tamat", expired: "Keahlian tamat" };
const ASTATUS = { pending: "Menunggu", active: "Aktif", suspended: "Dibuang", rejected: "Ditolak" }; // affiliate tiada status "digantung"
const KIND = { download: "Fail", license: "App berlesen", bundle: "Bundle", membership: "Keahlian affiliate" };
const toSen = v => (v === "" || v == null ? null : Math.round(parseFloat(v) * 100));
const fromSen = s => (s == null ? "" : (s / 100).toFixed(2));
const toLocalInput = iso => { if (!iso) return ""; const d = new Date(iso); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
const fromLocalInput = v => (v ? new Date(v).toISOString() : null);
const myt = (d = new Date()) => new Date(d.getTime() + 8 * 3600e3).toISOString().slice(0, 10); // YYYY-MM-DD in MYT
const slugify = s => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
const safeName = s => s.normalize("NFKD").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/-+/g, "-").slice(-90);
const fail = (err, msg) => { console.error(err); toast(msg || err.message || "Ralat berlaku.", "bad"); };

function downloadCsv(name, rows) {
  const csv = rows.map(r => r.map(v => '"' + String(v ?? "").replace(/"/g, '""') + '"').join(",")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ======================= Gate =======================
async function gate() {
  if (!ready) {
    $("#gateTitle").textContent = "Mod demo";
    $("#gateText").innerHTML = "Isi <b>config.js</b> dengan Supabase URL dan anon key untuk mengaktifkan panel admin.";
    $("#gateForm").hidden = true; return;
  }
  const s = await BD.session();
  if (!s) { $("#gate").hidden = false; $("#shell").hidden = true; $("#gateForm").hidden = false; $("#gateActions").hidden = true; return; }
  const { data } = await sb.from("admins").select("user_id").eq("user_id", s.user.id);
  if (!data || !data.length) {
    $("#gateTitle").textContent = "Akses ditolak";
    $("#gateText").textContent = "Akaun " + s.user.email + " bukan admin. Panel ini hanya untuk pemilik kedai.";
    $("#gateForm").hidden = true; $("#gateActions").hidden = false; return;
  }
  $("#gate").hidden = true; $("#shell").hidden = false;
  $("#adminEmail").textContent = s.user.email; $("#topEmail").textContent = s.user.email;
  show("overview"); refreshAffBadge(); window.refreshSelBadge?.(); window.startAdminAlerts?.(s.user.id);
}
$("#gateForm").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target;
  const { error } = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value });
  if (error) toast("E-mel atau kata laluan salah.", "bad"); else gate();
});
$("#gateLogout").addEventListener("click", async () => { await sb.auth.signOut(); location.reload(); });
$("#logout").addEventListener("click", async () => { await sb.auth.signOut(); location.reload(); });
$("#topLogout").addEventListener("click", async () => { await sb.auth.signOut(); location.reload(); });

// ======================= Navigation =======================
const loaders = {};
const viewStack = [];
const VIEW_NAME = { overview: "Ringkasan", products: "Produk", orders: "Pesanan", customers: "Pelanggan", codes: "Kod diskaun", shop: "Tetapan kedai", affiliates: "Affiliate", sellers: "Seller", complaints: "Aduan", reviews: "Ulasan", activity: "Aktiviti ahli", finance: "Kewangan" };
function show(view, fromBack) {
  if (!fromBack && viewStack[viewStack.length - 1] !== view) viewStack.push(view);
  const prev = viewStack[viewStack.length - 2];
  const bl = document.getElementById("backLabel"); if (bl) bl.textContent = prev ? "Kembali ke " + VIEW_NAME[prev] : "Kembali ke kedai";
  $$("[data-view]").forEach(b => b.classList.toggle("active", b.dataset.view === view));
  $$("[data-panel]").forEach(p => (p.hidden = p.dataset.panel !== view));
  loaders[view]?.();
}
$$("[data-view]").forEach(b => b.addEventListener("click", () => show(b.dataset.view)));
document.querySelector("[data-admin-back]")?.addEventListener("click", e => {
  if (viewStack.length > 1) { e.preventDefault(); viewStack.pop(); show(viewStack[viewStack.length - 1], true); scrollTo({ top: 0, behavior: "smooth" }); }
});
$$("dialog [data-close]").forEach(b => b.addEventListener("click", () => b.closest("dialog").close()));

// ======================= Overview & reports =======================
let range = "day";
$$("#rangeSeg button").forEach(b => b.addEventListener("click", () => { range = b.dataset.range; $$("#rangeSeg button").forEach(x => x.classList.toggle("active", x === b)); loaders.overview(); }));

function drawChart(rows, from, to, group) {
  const svg = $("#chart"), W = svg.clientWidth || 640, H = 240, pad = { l: 62, r: 8, t: 10, b: 26 };
  const series = [];
  const d = new Date(from + "T00:00:00Z"), end = new Date(to + "T00:00:00Z");
  const map = Object.fromEntries(rows.map(r => [r.period.slice(0, group === "month" ? 7 : 10), r]));
  while (d <= end) {
    const key = d.toISOString().slice(0, group === "month" ? 7 : 10);
    series.push({ key, v: map[key]?.revenue_sen || 0, n: map[key]?.orders || 0 });
    if (group === "month") d.setUTCMonth(d.getUTCMonth() + 1); else d.setUTCDate(d.getUTCDate() + 1);
  }
  const max = Math.max(100, ...series.map(s => s.v));
  const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b, bw = iw / series.length;
  const ticks = [0, .5, 1].map(f => Math.round(max * f));
  let out = ticks.map(t => { const y = pad.t + ih - (t / max) * ih; return `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y}" y2="${y}"/><text x="${pad.l - 6}" y="${y + 3}" text-anchor="end">${rm(t).replace(".00", "")}</text>`; }).join("");
  series.forEach((s, i) => {
    const h = (s.v / max) * ih, x = pad.l + i * bw + bw * 0.15, w = Math.max(2, bw * 0.7);
    out += `<rect class="bar" x="${x}" y="${pad.t + ih - h}" width="${w}" height="${Math.max(h, s.v ? 2 : 0)}" rx="3"><title>${s.key}: ${rm(s.v)} (${s.n} pesanan)</title></rect>`;
    const every = group === "month" ? 1 : 5;
    if (i % every === 0 || i === series.length - 1) {
      const label = group === "month" ? new Date(s.key + "-01").toLocaleDateString("ms-MY", { month: "short" }) : s.key.slice(8, 10) + "/" + s.key.slice(5, 7);
      out += `<text x="${x + w / 2}" y="${H - 8}" text-anchor="middle">${label}</text>`;
    }
  });
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.innerHTML = out;
}

loaders.overview = async () => {
  try {
    const today = myt();
    const d30 = myt(new Date(Date.now() - 29 * 864e5));
    const y = new Date(); y.setUTCMonth(y.getUTCMonth() - 11); const m12 = myt(y).slice(0, 8) + "01";
    const [daily, monthly, cust] = await Promise.all([
      sb.rpc("admin_sales", { p_from: d30, p_to: today, p_group: "day" }),
      sb.rpc("admin_sales", { p_from: m12, p_to: today, p_group: "month" }),
      sb.rpc("admin_customers"),
    ]);
    if (daily.error) throw daily.error;
    const t = daily.data.find(r => r.period === today);
    const m = monthly.data.find(r => r.period.slice(0, 7) === today.slice(0, 7));
    const yr = monthly.data.reduce((a, r) => ({ v: a.v + r.revenue_sen, n: a.n + r.orders }), { v: 0, n: 0 });
    $("#kToday").textContent = rm(t?.revenue_sen || 0); $("#kTodayN").textContent = (t?.orders || 0) + " pesanan";
    $("#kMonth").textContent = rm(m?.revenue_sen || 0); $("#kMonthN").textContent = (m?.orders || 0) + " pesanan";
    $("#kYear").textContent = rm(yr.v); $("#kYearN").textContent = yr.n + " pesanan";
    const buyers = (cust.data || []).filter(c => c.orders > 0).length;
    $("#kCust").textContent = (cust.data || []).length; $("#kCustN").textContent = buyers + " pernah membeli";

    const isMonth = range === "month";
    const rows = isMonth ? monthly.data : daily.data, from = isMonth ? m12 : d30;
    $("#chartTitle").textContent = isMonth ? "Jualan bulanan (12 bulan)" : "Jualan harian (30 hari)";
    drawChart(rows, from, today, range);
    $("#reportHint").textContent = isMonth ? "bulanan" : "harian";
    $("#reportRows").innerHTML = rows.length ? [...rows].reverse().map(r => `<tr><td>${isMonth ? new Date(r.period).toLocaleDateString("ms-MY", { month: "long", year: "numeric" }) : DATE.format(new Date(r.period))}</td><td class="num">${r.orders}</td><td class="num">${rm(r.revenue_sen)}</td></tr>`).join("")
      : '<tr><td colspan="3" class="muted">Belum ada jualan dalam tempoh ini.</td></tr>';
    const top = await sb.rpc("admin_top_products", { p_from: from, p_to: today });
    $("#topProducts").innerHTML = (top.data || []).length ? top.data.map(r => `<tr><td>${esc(r.title)}</td><td class="num">${r.sold}</td><td class="num">${rm(r.revenue_sen)}</td></tr>`).join("")
      : '<tr><td colspan="3" class="muted">Belum ada jualan.</td></tr>';
  } catch (e) { fail(e, "Laporan tidak dapat dimuatkan."); }
};

$("#csvOrders").addEventListener("click", async () => {
  const isMonth = range === "month";
  const from = isMonth ? (() => { const y = new Date(); y.setUTCMonth(y.getUTCMonth() - 11); return myt(y).slice(0, 8) + "01"; })() : myt(new Date(Date.now() - 29 * 864e5));
  const { data, error } = await sb.from("orders").select("order_no,created_at,paid_at,full_name,email,phone,subtotal_sen,discount_code,discount_sen,total_sen,status,payment_ref,referral_code,order_items(title)")
    .gte("created_at", from + "T00:00:00+08:00").order("created_at", { ascending: false }).limit(5000);
  if (error) return fail(error);
  downloadCsv(`pesanan-${from}-hingga-${myt()}.csv`, [["No pesanan", "Dicipta", "Dibayar", "Nama", "E-mel", "Telefon", "Item", "Jumlah kecil (RM)", "Kod", "Diskaun (RM)", "Jumlah (RM)", "Status", "Rujukan bayaran", "Kod referral"],
    ...data.map(o => [o.order_no, o.created_at, o.paid_at, o.full_name, o.email, o.phone, o.order_items.map(i => i.title).join("; "), fromSen(o.subtotal_sen), o.discount_code, fromSen(o.discount_sen), fromSen(o.total_sen), STATUS[o.status], o.payment_ref, o.referral_code])]);
});

// ======================= Products =======================
let allProducts = [], bundleMap = {}, editing = null;
const iconPick = $("#iconPick");
iconPick.innerHTML = Object.keys(ICONS).map(k => `<label><input type="radio" name="icon" value="${k}">${iconSvg(k)}${esc(ICON_NAMES[k])}</label>`).join("");

loaders.products = async () => {
  const [{ data, error }, { data: bi }] = await Promise.all([
    sb.from("products").select("*").order("sort").order("created_at", { ascending: false }),
    sb.from("bundle_items").select("bundle_id,product_id"),
  ]);
  if (error) return fail(error);
  allProducts = data; bundleMap = {};
  (bi || []).forEach(r => (bundleMap[r.bundle_id] = bundleMap[r.bundle_id] || []).push(r.product_id));
  renderProducts();
};
function renderProducts() {
  const q = $("#prodSearch").value.trim().toLowerCase();
  const own = $("#prodOwner").value;
  const list = allProducts.filter(p => !p.archived_at && (!own || (own === "seller") === !!p.seller_id) && (p.title + " " + p.slug + " " + (p.seller_name || "")).toLowerCase().includes(q));
  $("#prodRows").innerHTML = list.length ? list.map(p => {
    const img = imageUrl(p.image_path);
    const promo = onSale(p) ? `<span class="pill paid">${rm(p.sale_price_sen)}</span>${p.sale_ends_at ? `<br><small class="muted">hingga ${DATE.format(new Date(p.sale_ends_at))}</small>` : ""}` : '<span class="muted">—</span>';
    const extra = p.kind === "bundle" ? `${(bundleMap[p.id] || []).length} produk` : p.kind === "license" ? (p.app_url ? "app dipautkan" : '<span class="danger">tiada pautan app</span>') : (p.file_name ? esc(p.file_name) : '<span class="danger">tiada fail</span>');
    return `<tr><td><div class="cell-title"><div class="thumb" style="--c:${esc(p.color)}">${img ? BD.photoHtml(img, p.title) : iconSvg(p.icon)}</div><div><b>${esc(p.title)}</b><small>${esc(BD.catOf(p))}${p.subject ? " · " + esc(p.subject) : ""}${BD.levelTags(p).length ? " · " + esc(BD.levelTags(p).join(", ")) : ""} · ${extra}</small>${p.seller_id ? `<small><span class="pill approved">Seller · ${esc(p.seller_name || "")}</span>${p.review_status && p.review_status !== "approved" ? ` <span class="pill pending">${esc(REVIEW_LABEL[p.review_status] || p.review_status)}</span>` : ""}</small>` : ""}${readyIssue(p) ? `<small class="danger">⚠ ${esc(readyIssue(p))}</small>` : ""}</div></div></td>
      <td>${KIND[p.kind]}${p.featured ? ' <span class="pill pending">Pilihan</span>' : ""}</td><td class="num">${rm(p.price_sen)}</td><td>${promo}</td>
      <td><label class="switch" title="Papar di kedai"><input type="checkbox" data-active="${p.id}" ${p.active ? "checked" : ""}><i></i></label></td>
      <td><div class="act-row"><button class="btn-sm" data-edit="${p.id}" type="button">Edit</button><button class="btn-sm danger" data-del="${p.id}" type="button" title="Padam produk">🗑</button></div></td></tr>`;
  }).join("") : '<tr><td colspan="6"><div class="empty-box">Belum ada produk. Klik "+ Tambah produk" untuk mula.</div></td></tr>';
}
$("#prodSearch").addEventListener("input", renderProducts);
$("#prodOwner").addEventListener("change", renderProducts);
const REVIEW_LABEL = { pending: "Menunggu semakan", changes: "Perlu pembetulan", rejected: "Ditolak" };
// Semakan "sedia dijual": produk aktif mesti boleh dihantar kepada pembeli
function readyIssue(p, { file, appUrl, bundleItems } = {}) {
  const kind = p.kind, hasFile = !!(file || p.file_path), url = appUrl ?? p.app_url, items = bundleItems ?? (bundleMap[p.id] || []).length;
  if (kind === "download" && !hasFile) return "Tiada fail untuk dimuat turun";
  if (kind === "license" && !/^https?:\/\/\S+\.\S+/.test(url || "")) return "Tiada pautan app";
  if (kind === "bundle" && !items) return "Bundle belum ada isi";
  return "";
}
$("#prodRows").addEventListener("change", async e => {
  const t = e.target.closest("[data-active]"); if (!t) return;
  const prod = allProducts.find(p => p.id === t.dataset.active);
  if (t.checked && readyIssue(prod)) { t.checked = false; return toast("Belum boleh dipaparkan: " + readyIssue(prod) + ". Klik Edit untuk lengkapkan.", "bad"); }
  if (t.checked && prod.seller_id && prod.review_status !== "approved") { t.checked = false; return toast("Produk seller ini belum diluluskan. Semak di Seller → Semakan produk.", "bad"); }
  const { error } = await sb.from("products").update({ active: t.checked }).eq("id", t.dataset.active);
  if (error) { t.checked = !t.checked; return fail(error); }
  allProducts.find(p => p.id === t.dataset.active).active = t.checked;
  toast(t.checked ? "Produk dipaparkan di kedai." : "Produk disembunyikan dari kedai.", "good");
});
$("#prodRows").addEventListener("click", e => { const b = e.target.closest("[data-edit]"); if (b) openProduct(allProducts.find(p => p.id === b.dataset.edit)); });
// Padam produk (admin) — produk yang sudah ada pembeli diarkibkan supaya pembeli lama masih boleh muat turun
window.adminDeleteProduct = async (p, after) => {
  const ok = await BD.confirmBox("Padam produk?", `<p style="margin:0 0 8px"><b>${esc(p.title)}</b>${p.seller_id ? ` <span class="pill approved">Seller · ${esc(p.seller_name || "")}</span>` : ""}</p><p class="muted" style="margin:0">Belum pernah dibeli → dipadam terus bersama failnya. Sudah ada pembeli → diarkibkan: dibuang dari kedai, tetapi pembeli lama masih boleh memuat turunnya.</p><p class="muted" style="margin:8px 0 0">Tindakan ini tidak boleh dibatalkan.</p>`, "Ya, padam");
  if (!ok) return false;
  const { data: r, error } = await sb.rpc("admin_delete_product", { p_id: p.id });
  if (error) { fail(error); return false; }
  if (r.mode === "deleted" && r.files) {
    try { const fls = [r.files.file, ...(r.files.extra || [])].filter(Boolean); if (fls.length) await sb.storage.from("product-files").remove(fls);
      const imgs = [r.files.image, ...(r.files.gallery || [])].filter(Boolean); if (imgs.length) await sb.storage.from("product-images").remove(imgs); } catch {}
  }
  toast(r.message, "good"); after && after(); window.refreshAdminTasks?.(); return true;
};
$("#prodRows").addEventListener("click", e => { const b = e.target.closest("[data-del]"); if (b) window.adminDeleteProduct(allProducts.find(p => p.id === b.dataset.del), () => loaders.products()); });
$("#newProduct").addEventListener("click", () => openProduct(null));

const pf = $("#prodForm");
let removeImage = false;
function syncKindFields() {
  const k = pf.kind.value;
  $("#appField").hidden = k !== "license";
  $("#bundleField").hidden = k !== "bundle";
}
function previewImage(src, icon, color) {
  $("#imgPreview").style.setProperty("--c", color || "#9b7bff");
  $("#imgPreview").innerHTML = src ? BD.photoHtml(src, "") : iconSvg(icon || "worksheet");
}
const mediaEd = BD.mediaEditor($("#mediaBox"));
const xFiles = ExtraFiles($("#extraFiles"), { accept: pf.file.getAttribute("accept") || "", maxMB: 500 });
function openProduct(p) {
  editing = p; removeImage = false; pf.reset(); mediaEd.set(p); xFiles.set(p);
  $("#prodTitle").textContent = p ? "Edit produk" : "Produk baharu";
  pf.title.value = p?.title || ""; pf.slug.value = p?.slug || ""; pf.slug.dataset.touched = p ? "1" : "";
  pf.description.value = p?.description || ""; pf.title_en.value = p?.title_en || ""; pf.description_en.value = p?.description_en || "";
  pf.querySelector(".en-box").open = !!(p?.title_en || p?.description_en); pf.kind.value = p?.kind || "download"; pf.category.value = p ? BD.catOf(p) : "Pendidikan";
  BD.fillLevelPickers(pf, p);
  pf.badge.value = p?.badge || ""; pf.price.value = fromSen(p?.price_sen); pf.sale_price.value = fromSen(p?.sale_price_sen);
  pf.sale_ends_at.value = toLocalInput(p?.sale_ends_at); pf.app_url.value = p?.app_url || "";
  pf.color.value = p?.color || "#9b7bff"; pf.sort.value = p?.sort ?? 0; pf.active.checked = p ? p.active : true; pf.featured.checked = !!p?.featured;
  (pf.querySelector(`[name=icon][value="${p?.icon || "worksheet"}"]`) || pf.querySelector("[name=icon]")).checked = true;
  $("#currentFile").textContent = p?.file_name ? "Fail semasa: " + p.file_name + " (pilih fail baharu untuk menggantikan)" : "Tiada fail lagi";
  $("#removeImage").hidden = !p?.image_path;
  pf.image.required = !p?.image_path; // gambar produk wajib
  previewImage(imageUrl(p?.image_path), p?.icon, p?.color);
  const chosen = new Set(bundleMap[p?.id] || []);
  $("#bundleList").innerHTML = allProducts.filter(x => x.id !== p?.id && x.kind !== "bundle" && !x.seller_id)
    .map(x => `<label class="check"><input type="checkbox" name="bundle_item" value="${x.id}" ${chosen.has(x.id) ? "checked" : ""}> ${esc(x.title)} <span class="hint">${rm(x.price_sen)}</span></label>`).join("") || '<span class="hint">Tambah produk biasa dahulu.</span>';
  const sellerP = !!p?.seller_id;
  $("#prodSellerNote").hidden = !sellerP;
  $("#prodSellerNote").innerHTML = sellerP ? `Produk seller <b>${esc(p.seller_name || "")}</b>${p.review_status !== "approved" ? ` · status: <b>${esc(REVIEW_LABEL[p.review_status] || p.review_status)}</b>` : ""}. Perubahan oleh admin disimpan terus tanpa semakan. Tetapan komisen affiliate diurus oleh seller.` : "";
  pf.kind.querySelector('[value="bundle"]').disabled = sellerP;
  syncKindFields();
  $("#prodDialog").showModal();
}
pf.title.addEventListener("input", () => { if (!pf.slug.dataset.touched) pf.slug.value = slugify(pf.title.value); });
pf.slug.addEventListener("input", () => (pf.slug.dataset.touched = "1"));
pf.kind.addEventListener("change", syncKindFields);
pf.image.addEventListener("change", () => { const f = pf.image.files[0]; if (f) previewImage(URL.createObjectURL(f)); });
iconPick.addEventListener("change", () => { if (!pf.image.files[0] && (!editing?.image_path || removeImage)) previewImage("", pf.icon.value, pf.color.value); });
pf.color.addEventListener("input", () => $("#imgPreview").style.setProperty("--c", pf.color.value));
$("#removeImage").addEventListener("click", () => { removeImage = true; pf.image.value = ""; $("#removeImage").hidden = true; pf.image.required = true; previewImage("", pf.icon.value, pf.color.value); });

async function upload(bucket, slug, file) {
  const path = `${slug}/${Date.now()}-${safeName(file.name)}`;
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
  const btn = $("#prodSave"); btn.disabled = true; btn.textContent = "Menyimpan…";
  try {
    const price = toSen(pf.price.value), sale = toSen(pf.sale_price.value);
    if (!(price >= 0)) throw new Error("Sila isi harga yang sah.");
    if (sale != null && sale >= price) throw new Error("Harga promosi mesti lebih rendah daripada harga asal.");
    if (sale != null && pf.sale_ends_at.value && new Date(pf.sale_ends_at.value) <= new Date()) throw new Error("Tarikh tamat promosi sudah lepas. Kosongkan atau pilih tarikh akan datang.");
    mediaEd.validate();
    if (pf.kind.value === "license" && pf.app_url.value.trim() && !/^https?:\/\/\S+\.\S+/.test(pf.app_url.value.trim())) throw new Error("Pautan app mesti bermula dengan https://");
    if (pf.active.checked && pf.category.value === "Pendidikan" && !BD.readLevels(pf).length) throw new Error("Pilih sekurang-kurangnya satu Tahap untuk produk Pendidikan.");
    if (pf.active.checked) {
      const issue = readyIssue({ ...(editing || {}), kind: pf.kind.value }, { file: pf.file.files[0], appUrl: pf.app_url.value.trim(), bundleItems: $$("[name=bundle_item]:checked", pf).length });
      if (issue) throw new Error(issue + ". Lengkapkan dahulu, atau nyahtanda \"Papar di kedai\" untuk simpan sebagai draf.");
      if (editing?.seller_id && editing.review_status !== "approved") throw new Error("Produk seller ini belum diluluskan. Nyahtanda \"Papar di kedai\", atau luluskan di Seller → Semakan produk.");
    }
    const slug = slugify(pf.slug.value || pf.title.value);
    const row = {
      title: pf.title.value.trim(), slug, description: pf.description.value.trim(),
      title_en: pf.title_en.value.trim() || null, description_en: pf.description_en.value.trim() || null, kind: pf.kind.value, category: pf.category.value,
      levels: BD.readLevels(pf), subject: pf.subject.value || null,
      badge: pf.badge.value.trim() || null, price_sen: price, sale_price_sen: sale, sale_ends_at: sale != null ? fromLocalInput(pf.sale_ends_at.value) : null,
      app_url: pf.kind.value === "license" ? pf.app_url.value.trim() || null : editing?.app_url || null,
      icon: pf.icon.value, color: pf.color.value, sort: parseInt(pf.sort.value || "0", 10), active: pf.active.checked, featured: pf.featured.checked,
    };
    const img = pf.image.files[0], file = pf.file.files[0];
    if (img && img.size > 5 * 1024 * 1024) throw new Error("Gambar terlalu besar (maksimum 5MB).");
    if (file && file.size > 500 * 1024 * 1024) throw new Error("Fail terlalu besar (maksimum 500MB). Untuk video panjang, guna jenis \"App / kursus\" dengan pautan.");
    if (img) { btn.textContent = "Memuat naik gambar…"; row.image_path = await upload("product-images", slug, img); }
    else if (removeImage) row.image_path = null;
    if (file) { btn.textContent = "Memuat naik fail…"; row.file_path = await upload("product-files", slug, file); row.file_name = safeName(file.name); }
    let xRemoved = [];
    if (row.kind === "download") {
      if (xFiles.changed(editing)) { btn.textContent = "Memuat naik fail tambahan…"; row.extra_files = await xFiles.values(f => upload("product-files", slug, f)); xRemoved = xFiles.removed(editing, row.extra_files); }
    } else if (editing?.extra_files?.length) { row.extra_files = []; xRemoved = editing.extra_files.map(f => f.path); }
    btn.textContent = "Memuat naik galeri…";
    Object.assign(row, await mediaEd.values(f => upload("product-images", slug, f)));
    btn.textContent = "Menyimpan…";
    const res = editing ? await sb.from("products").update(row).eq("id", editing.id).select().single()
                        : await sb.from("products").insert(row).select().single();
    if (res.error) throw new Error(/duplicate key.*slug/.test(res.error.message) ? "Slug ini sudah digunakan produk lain." : res.error.message);
    const id = res.data.id;
    if (xRemoved.length) { try { await sb.storage.from("product-files").remove(xRemoved); } catch {} }
    if (row.kind === "bundle") {
      const picked = $$("[name=bundle_item]:checked", pf).map(i => i.value);
      await sb.from("bundle_items").delete().eq("bundle_id", id);
      if (picked.length) { const r = await sb.from("bundle_items").insert(picked.map(pid => ({ bundle_id: id, product_id: pid }))); if (r.error) throw r.error; }
    }
    $("#prodDialog").close(); toast("Produk disimpan.", "good"); loaders.products();
  } catch (err) { fail(err); }
  btn.disabled = false; btn.textContent = "Simpan produk";
});

// ======================= Orders =======================
let orderPage = 0, orderTimer;
const PAGE = 50;
loaders.orders = () => { orderPage = 0; loadOrders(); };
async function loadOrders(append = false) {
  let q = sb.from("orders").select("id,order_no,created_at,full_name,email,total_sen,status,referral_code,referral_type,order_items(title)").order("created_at", { ascending: false }).range(orderPage * PAGE, orderPage * PAGE + PAGE - 1);
  const st = $("#orderStatus").value, term = $("#orderSearch").value.trim().replace(/[,()%]/g, ""), sid = $("#orderSeller").value;
  if (st) q = q.eq("status", st);
  const hintEl = $("#orderSellerHint"); hintEl.hidden = true;
  if ($("#orderSeller").options.length < 2 && window.ensureSellerData) await window.ensureSellerData();
  if (sid && window.sellerOrderFilter) {
    const f = await window.sellerOrderFilter(sid);
    hintEl.innerHTML = f.hint; hintEl.hidden = false;
    if (!f.ids.length) { $("#orderRows").innerHTML = '<tr><td colspan="6"><div class="empty-box">' + esc(f.name) + " belum ada jualan.</div></td></tr>"; $("#moreOrders").hidden = true; return; }
    q = q.in("id", f.ids);
  }
  if (term) q = q.or(`order_no.ilike.%${term}%,email.ilike.%${term}%,full_name.ilike.%${term}%`);
  const { data, error } = await q;
  if (error) return fail(error);
  const html = data.map(o => `<tr class="click" data-order="${o.id}"><td><b>${esc(o.order_no)}</b></td><td>${DATETIME.format(new Date(o.created_at))}</td><td>${esc(o.full_name || "")}<br><small class="muted">${esc(o.email)}</small></td><td>${esc((o.order_items || []).map(i => i.title).join(", "))}${o.referral_code ? `<br><small class="ref-tag ${o.referral_type || ""}">${o.referral_type === "seller" ? "🏪 Kod seller" : o.referral_type === "store" ? "Kod kedai" : "🔗 Affiliate"} · ${esc(o.referral_code)}</small>` : ""}</td><td class="num">${rm(o.total_sen)}</td><td><span class="pill ${o.status}">${STATUS[o.status]}</span></td></tr>`).join("");
  $("#orderRows").innerHTML = append ? $("#orderRows").innerHTML + html : html || '<tr><td colspan="6"><div class="empty-box">Tiada pesanan ditemui.</div></td></tr>';
  $("#moreOrders").hidden = data.length < PAGE;
}
$("#orderStatus").addEventListener("change", loaders.orders);
$("#orderSeller").addEventListener("change", loaders.orders);
$("#orderSearch").addEventListener("input", () => { clearTimeout(orderTimer); orderTimer = setTimeout(loaders.orders, 300); });
$("#moreOrders").addEventListener("click", () => { orderPage++; loadOrders(true); });
$("#orderRows").addEventListener("click", e => { const r = e.target.closest("[data-order]"); if (r) openOrder(r.dataset.order); });

async function openOrder(id) {
  const [{ data: o, error }, { data: lic }, coms] = await Promise.all([
    sb.from("orders").select("*,order_items(title,price_sen,kind)").eq("id", id).single(),
    sb.from("licenses").select("id,license_key,status,products(title)").eq("order_id", id),
    sb.rpc("admin_commissions"),
  ]);
  const mine = (coms.data || []).filter(c => c.order_id === id);
  const comLine = () => mine.length ? mine.map(c => rm(c.amount_sen) + " · " + esc(c.code) + " · " + (CSTATUS[c.status] || c.status)).join("<br>") : "—";
  if (error) return fail(error);
  $("#oTitle").textContent = "Pesanan " + o.order_no;
  $("#oBody").innerHTML = `
    <div class="detail-grid">
      <div><span>Status</span><b><span class="pill ${o.status}">${STATUS[o.status]}</span></b></div>
      <div><span>Jumlah</span><b>${rm(o.total_sen)}</b></div>
      <div><span>Dibayar</span><b>${o.paid_at ? DATETIME.format(new Date(o.paid_at)) : "—"}</b></div>
      <div><span>Pelanggan</span><b>${esc(o.full_name || "—")}</b></div>
      <div><span>E-mel</span><b>${esc(o.email)}</b></div>
      <div><span>Telefon</span><b>${esc(o.phone || "—")}</b></div>
      <div><span>Kod diskaun</span><b>${o.discount_code ? esc(o.discount_code) + " (-" + rm(o.discount_sen) + ")" : "—"}</b></div>
      <div><span>Kod referral</span><b>${o.referral_code ? esc(o.referral_code) + (o.referral_type === "store" ? " (kedai)" : o.referral_type === "seller" ? " (kod seller — tiada komisen affiliate)" : o.self_referral ? " (kod sendiri — tiada komisen)" : "") : o.referral_type === "direct" ? "Tiada — beli terus (tiada komisen affiliate)" : "—"}</b></div>
      <div><span>Komisen affiliate</span><b>${comLine(o.id)}</b></div>
      <div><span>Rujukan gateway</span><b>${esc(o.bill_code || "—")}</b></div>
      <div><span>Rujukan bayaran</span><b>${esc(o.payment_ref || "—")}</b></div>
    </div>
    <table class="atable"><thead><tr><th>Item</th><th>Jenis</th><th class="num">Harga</th></tr></thead><tbody>
      ${o.order_items.map(i => `<tr><td>${esc(i.title)}</td><td>${KIND[i.kind] || i.kind}</td><td class="num">${rm(i.price_sen)}</td></tr>`).join("")}</tbody></table>
    ${(lic || []).length ? `<h3 style="margin:6px 0 0;font-size:15px">License key</h3><table class="atable"><tbody>${lic.map(l => `<tr><td>${esc(l.products?.title)}</td><td><code>${esc(l.license_key)}</code></td><td><span class="pill ${l.status === "active" ? "paid" : "failed"}">${l.status === "active" ? "Aktif" : "Dibatalkan"}</span></td>
      <td class="num"><button class="btn-sm" type="button" data-lic="${l.id}" data-to="${l.status === "active" ? "revoked" : "active"}">${l.status === "active" ? "Batalkan" : "Aktifkan"}</button> <button class="btn-sm" type="button" data-reset="${l.id}" title="Benarkan pelanggan log masuk semula di peranti lain serta-merta">Reset sesi</button></td></tr>`).join("")}</tbody></table>` : ""}
    <p class="hint">E-mel resit ${o.email_sent_at ? "dihantar pada " + DATETIME.format(new Date(o.email_sent_at)) : "belum dihantar"}.</p>`;
  const acts = [];
  if (o.status === "paid") acts.push(`<button class="btn-sm" data-act="resend" type="button">Hantar semula e-mel</button>`);
  if (["pending", "failed"].includes(o.status)) acts.push(`<button class="btn-sm" data-act="mark_paid" type="button">Tandakan dibayar (manual)</button>`);
  if (o.status === "pending") acts.push(`<button class="btn-sm danger" data-act="cancel" type="button">Batalkan pesanan</button>`);
  if (o.status === "paid") acts.push(`<button class="btn-sm danger" data-act="refund" type="button">Tandakan refund</button>`);
  if (["paid", "refunded"].includes(o.status)) acts.unshift(`<a class="btn-sm" href="resit.html?order=${o.id}" target="_blank" rel="noopener">Lihat resit${o.receipt_no ? " " + esc(o.receipt_no) : ""}</a>`);
  acts.push(`<button class="button primary" type="button" data-close-o>Tutup</button>`);
  $("#oActions").innerHTML = acts.join("");
  $("#oActions").dataset.order = id;
  $("#orderDialog").showModal();
}
$("#oActions").addEventListener("click", async e => {
  if (e.target.closest("[data-close-o]")) { $("#orderDialog").close(); return; }
  const b = e.target.closest("[data-act]"); if (!b) return;
  const id = $("#oActions").dataset.order;
  if (b.dataset.act === "mark_paid" && !confirmBox("Tandakan pesanan ini sebagai DIBAYAR? Pelanggan akan dapat akses produk dan e-mel resit.")) return;
  if (b.dataset.act === "cancel" && !confirmBox("Batalkan pesanan ini?")) return;
  if (b.dataset.act === "refund" && !confirmBox("Tandakan pesanan ini sebagai REFUND? Komisen affiliate berkaitan akan dibatalkan atau ditolak semula.")) return;
  b.disabled = true;
  try { const r = await api("admin-order", { order: id, action: b.dataset.act }); toast(r.message, r.ok ? "good" : "info");
    if (b.dataset.act === "resend") openOrder(id); else $("#orderDialog").close(); // keputusan → kembali ke senarai
    loadOrders(); }
  catch (err) { fail(err); b.disabled = false; }
});
$("#oBody").addEventListener("click", async e => {
  const lb = e.target.closest("[data-lic]"), rb = e.target.closest("[data-reset]");
  const id = $("#oActions").dataset.order;
  if (lb) { const { error } = await sb.from("licenses").update({ status: lb.dataset.to }).eq("id", lb.dataset.lic); if (error) return fail(error); toast("License dikemas kini.", "good"); openOrder(id); }
  if (rb) { const { error } = await sb.from("license_sessions").delete().eq("license_id", rb.dataset.reset); if (error) return fail(error); toast("Sesi dikosongkan. Pelanggan boleh buka di peranti lain sekarang.", "good"); }
});
function confirmBox(msg) { return window.confirm(msg); }

// ======================= Customers =======================
let customers = [];
loaders.customers = async () => {
  const { data, error } = await sb.rpc("admin_customers");
  if (error) return fail(error);
  customers = data; renderCustomers();
};
function renderCustomers() {
  const q = $("#custSearch").value.trim().toLowerCase();
  const list = customers.filter(c => [c.full_name, c.email, c.phone].join(" ").toLowerCase().includes(q));
  $("#custRows").innerHTML = list.length ? list.map(c => `<tr><td><b>${esc(c.full_name || "—")}</b><br><small class="muted">${esc(c.email)}</small></td><td>${esc(c.phone || "—")}</td><td>${DATE.format(new Date(c.created_at))}</td><td class="num">${c.orders}</td><td class="num">${rm(c.spent_sen)}</td><td>${c.last_order ? DATE.format(new Date(c.last_order)) : "—"}</td></tr>`).join("")
    : '<tr><td colspan="6"><div class="empty-box">Tiada pelanggan ditemui.</div></td></tr>';
}
$("#custSearch").addEventListener("input", renderCustomers);
$("#csvCust").addEventListener("click", () => downloadCsv(`pelanggan-${myt()}.csv`, [["Nama", "E-mel", "Telefon", "Daftar", "Pesanan dibayar", "Jumlah belanja (RM)", "Terakhir beli"],
  ...customers.map(c => [c.full_name, c.email, c.phone, c.created_at, c.orders, fromSen(c.spent_sen), c.last_order])]));

// ======================= Discount codes =======================
let codes = [], editingCode = null;
// ======================= Shop settings (resit) =======================
loaders.shop = async () => {
  const { data, error } = await sb.from("shop_profile").select("*").maybeSingle();
  if (error || !data) return fail(error || new Error("x"), "Tetapan kedai belum ada. Jalankan 01-kedai.sql dalam Supabase.");
  const f = $("#shopForm");
  ["business_name", "ssm_no", "address", "email", "phone", "receipt_prefix", "receipt_note"].forEach(k => (f[k].value = data[k] || ""));
};
$("#shopForm").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target;
  const row = {}; ["business_name", "ssm_no", "address", "email", "phone", "receipt_prefix", "receipt_note"].forEach(k => (row[k] = f[k].value.trim() || null));
  row.receipt_prefix = (row.receipt_prefix || "IQ-R-").toUpperCase(); row.updated_at = new Date().toISOString();
  if (!row.business_name) return toast("Nama perniagaan wajib diisi.", "bad");
  const { error } = await sb.from("shop_profile").update(row).eq("id", 1);
  if (error) return fail(error, /check/.test(error.message) ? "Awalan resit: huruf besar, nombor dan sengkang sahaja (maks 10)." : null);
  toast("Tetapan kedai disimpan. Resit dikemas kini serta-merta.", "good");
});

loaders.codes = async () => {
  const { data, error } = await sb.from("discount_codes").select("*").order("created_at", { ascending: false });
  if (error) return fail(error);
  codes = data;
  const now = new Date();
  $("#codeRows").innerHTML = codes.length ? codes.map(c => {
    const expired = c.ends_at && new Date(c.ends_at) < now, full = c.max_uses != null && c.used_count >= c.max_uses;
    const period = (c.starts_at ? DATE.format(new Date(c.starts_at)) : "Sekarang") + " – " + (c.ends_at ? DATE.format(new Date(c.ends_at)) : "Tiada had");
    return `<tr><td><b>${esc(c.code)}</b>${c.note ? `<br><small class="muted">${esc(c.note)}</small>` : ""}</td><td>${c.kind === "percent" ? c.value + "%" : rm(c.value)}</td><td class="num">${rm(c.min_total_sen)}</td>
      <td class="num">${c.used_count}${c.max_uses != null ? " / " + c.max_uses : ""}</td><td>${period}${expired ? ' <span class="pill failed">Tamat</span>' : full ? ' <span class="pill failed">Habis</span>' : ""}</td>
      <td><label class="switch"><input type="checkbox" data-code-active="${esc(c.code)}" ${c.active ? "checked" : ""}><i></i></label></td>
      <td><button class="btn-sm" type="button" data-code-edit="${esc(c.code)}">Edit</button></td></tr>`;
  }).join("") : '<tr><td colspan="7"><div class="empty-box">Belum ada kod diskaun.</div></td></tr>';
};
$("#codeRows").addEventListener("change", async e => {
  const t = e.target.closest("[data-code-active]"); if (!t) return;
  const { error } = await sb.from("discount_codes").update({ active: t.checked }).eq("code", t.dataset.codeActive);
  if (error) { t.checked = !t.checked; return fail(error); }
  toast(t.checked ? "Kod diaktifkan." : "Kod dinyahaktifkan.", "good");
});
const cf = $("#codeForm");
function openCode(c) {
  editingCode = c; cf.reset();
  $("#codeTitle").textContent = c ? "Edit kod " + c.code : "Kod diskaun baharu";
  cf.code.value = c?.code || ""; cf.code.disabled = !!c; cf.kind.value = c?.kind || "percent";
  cf.value.value = c ? (c.kind === "percent" ? c.value : fromSen(c.value)) : ""; cf.min_total.value = fromSen(c?.min_total_sen ?? 0);
  cf.max_uses.value = c?.max_uses ?? ""; cf.active.checked = c ? c.active : true;
  cf.starts_at.value = toLocalInput(c?.starts_at); cf.ends_at.value = toLocalInput(c?.ends_at); cf.note.value = c?.note || "";
  $("#codeDialog").showModal();
}
$("#newCode").addEventListener("click", () => openCode(null));
$("#codeRows").addEventListener("click", e => { const b = e.target.closest("[data-code-edit]"); if (b) openCode(codes.find(c => c.code === b.dataset.codeEdit)); });
cf.addEventListener("submit", async e => {
  e.preventDefault();
  try {
    const kind = cf.kind.value, value = kind === "percent" ? Math.round(parseFloat(cf.value.value)) : toSen(cf.value.value);
    if (kind === "percent" && (value < 1 || value > 100)) throw new Error("Peratus mesti antara 1 hingga 100.");
    const row = { kind, value, min_total_sen: toSen(cf.min_total.value) || 0, max_uses: cf.max_uses.value ? parseInt(cf.max_uses.value, 10) : null,
      active: cf.active.checked, starts_at: fromLocalInput(cf.starts_at.value), ends_at: fromLocalInput(cf.ends_at.value), note: cf.note.value.trim() || null };
    const res = editingCode ? await sb.from("discount_codes").update(row).eq("code", editingCode.code)
                            : await sb.from("discount_codes").insert({ ...row, code: cf.code.value.trim().toUpperCase() });
    if (res.error) throw new Error(/duplicate/.test(res.error.message) ? "Kod ini sudah wujud." : res.error.message);
    $("#codeDialog").close(); toast("Kod disimpan.", "good"); loaders.codes();
  } catch (err) { fail(err); }
});


// ======================= Affiliates =======================
let affs = [], coms = [], affTab = "list";
// Selepas sebarang tindakan admin (lulus, sahkan, bayar, padam …), kemas kini senarai tugasan & badge
let taskT = 0;
const arpc = async (n, a) => {
  const { data, error } = await sb.rpc(n, a); if (error) throw new Error(error.message);
  if (/^admin_/.test(n) && /(action|bank|delete|feature|review|payout|approve|reject|verify|rename|mark|pay|settle|reply|status|suspend|feedback|complaint|clear|inviter)/.test(n) && n !== "admin_pending_tasks" && n !== "admin_affiliate_bank_queue") {
    clearTimeout(taskT); taskT = setTimeout(() => window.refreshAdminTasks?.(), 600);
  }
  return data;
};
$$("#affSeg button").forEach(b => b.addEventListener("click", () => {
  affTab = b.dataset.aff; $$("#affSeg button").forEach(x => x.classList.toggle("active", x === b));
  $$("[data-aff-panel]").forEach(p => (p.hidden = p.dataset.affPanel !== affTab));
  ({ list: renderAffs, coms: renderComs, pay: loadPayouts, set: loadAffSettings, kpi: () => window.loadKpi && window.loadKpi() })[affTab]();
}));

async function refreshAffBadge() {
  try { const list = await arpc("admin_affiliates"); const n = list.filter(a => a.status === "pending").length; $("#affBadge").hidden = !n; $("#affBadge").textContent = n; window.applyTaskBadges?.(); } catch {}
}

loaders.affiliates = async () => {
  try {
    [affs, coms] = await Promise.all([arpc("admin_affiliates"), arpc("admin_commissions")]);
    try { const inv = await arpc("admin_affiliate_invites"); const m = new Map(inv.map(x => [x.id, x])); affs.forEach(a => Object.assign(a, m.get(a.id) || {})); window.__affInvites = m; } catch {}
    const act = affs.filter(a => a.status === "active"), pend = affs.filter(a => a.status === "pending");
    const sum = st => coms.filter(c => c.status === st).reduce((x, c) => x + c.amount_sen, 0);
    $("#aActive").textContent = act.length; $("#aPendingN").textContent = pend.length + " menunggu kelulusan";
    $("#aSales").textContent = rm(affs.reduce((x, a) => x + a.sales_sen, 0)); $("#aOrders").textContent = affs.reduce((x, a) => x + a.orders, 0) + " pesanan";
    $("#aOwed").textContent = rm(sum("pending") + sum("approved")); $("#aOwedN").textContent = rm(sum("pending")) + " pending · " + rm(sum("approved")) + " diluluskan";
    $("#aPaid").textContent = rm(sum("paid")); $("#aPaidN").textContent = coms.filter(c => c.status === "paid").length + " komisen";
    $("#affBadge").hidden = !pend.length; $("#affBadge").textContent = pend.length; window.applyTaskBadges?.();
    ({ list: renderAffs, coms: renderComs, pay: loadPayouts, set: loadAffSettings, kpi: () => window.loadKpi && window.loadKpi() })[affTab]();
  } catch (e) { fail(e); }
};

function renderAffs() {
  const q = $("#affSearch").value.trim().toLowerCase(), st = $("#affStatus").value;
  const list = affs.filter(a => (!st || a.status === st || (st === "invited" && a.inviter_id)) && [a.full_name, a.email, a.code, a.inviter_name, a.inviter_code].join(" ").toLowerCase().includes(q));
  $("#affRows").innerHTML = list.length ? list.map(a => {
    const btn = (act, label, cls = "") => `<button class="btn-sm ${cls}" type="button" data-aff-act="${act}" data-id="${a.id}">${label}</button>`;
    const view = `<button class="btn-sm ${a.status === "pending" ? "solid" : ""}" type="button" data-aff-view="${a.id}">Semak</button>`;
    const acts = view + (a.status === "pending" ? ""
      : a.status === "active" ? (a.bank_verified ? "" : `<button class="btn-sm solid" type="button" data-aff-view="${a.id}">📄 Semak penyata</button>`)
      : a.status === "suspended" ? btn("reactivate", "Pulihkan") : "");
    const flags = [a.refunds ? a.refunds + " refund" : "", a.clicks > 50 && a.conversion > 30 ? "penukaran luar biasa" : ""].filter(Boolean);
    return `<tr><td><b>${esc(a.full_name)}</b><br><small class="muted">${esc(a.email)} · ${esc(a.promo_channel || "")}</small>${a.inviter_id ? `<br><span class="inv-tag">👥 Dijemput oleh ${esc(a.inviter_name || "")} <code>${esc(a.inviter_code || "")}</code></span>` : ""}${a.invited_count ? `<br><span class="inv-tag own">🤝 ${a.invited_count} affiliate jemputan</span>` : ""}${flags.length ? `<br><span class="flag">⚠ ${esc(flags.join(", "))}</span>` : ""}</td>
      <td>${a.code ? `<code>${esc(a.code)}</code>` : '<span class="muted">—</span>'}</td>
      <td><span class="pill ${a.status}">${ASTATUS[a.status]}</span>${a.status === "active" ? `<br><small class="${a.membership_state === "active" ? "muted" : "flag"}">${MSTATE[a.membership_state]}${a.membership_expires_at ? " · " + DATE.format(new Date(a.membership_expires_at)) : ""}</small>` : ""}${a.suspended_reason ? `<br><small class="muted">${esc(a.suspended_reason)}</small>` : ""}</td>
      <td>${esc(a.bank_name)} ····${esc(a.bank_account_last4)} ${(() => { const c = window.affDocCheck?.(a, { emailOk: null, paid: a.membership_state && a.membership_state !== "unpaid" }); return c ? (c.complete ? '<span class="doc-chip ok" title="Dokumen lengkap">📄 Lengkap</span>' : '<span class="doc-chip bad" title="' + esc(c.missing.map(m => m.label).join(", ") || "Penyata ditolak") + '">⚠ Tak lengkap</span>') : ""; })()}<br>${a.bank_verified ? '<small class="muted">✓ disahkan</small>' : a.bank_doc_note ? '<small class="flag">diminta betulkan</small>' : a.bank_doc_path ? '<small class="flag">penyata menunggu semakan</small>' : '<small class="flag">tiada penyata</small>'}</td>
      <td class="num">${a.clicks}</td><td class="num">${a.orders}</td><td class="num">${rm(a.sales_sen)}</td><td class="num">${rm(a.pending_sen + a.approved_sen + a.paid_sen)}</td>
      <td><div class="act-row">${acts}</div></td></tr>`;
  }).join("") : '<tr><td colspan="9"><div class="empty-box">Tiada affiliate ditemui.</div></td></tr>';
}
$("#affSearch").addEventListener("input", renderAffs);
$("#affStatus").addEventListener("change", renderAffs);
$("#affRows").addEventListener("click", async e => {
  const v = e.target.closest("[data-aff-view]"); if (v) return window.openAffDetail?.(v.dataset.affView);
  const b = e.target.closest("[data-aff-act]"); if (!b) return;
  const a = affs.find(x => x.id === b.dataset.id), act = b.dataset.affAct;
  if (act === "suspend") { $("#suspendTitle").textContent = "Gantung " + a.code; $("#suspendForm").reason.value = ""; $("#suspendForm").dataset.id = a.id; $("#suspendDialog").showModal(); return; }
  const reason = null;
  if (act === "reject" && !confirmBox("Tolak permohonan " + a.full_name + "?")) return;
  b.disabled = true;
  try { const r = await arpc("admin_affiliate_action", { p_id: a.id, p_action: act, p_reason: reason }); toast(r.message, "good"); loaders.affiliates(); }
  catch (err) { fail(err); b.disabled = false; }
});

$("#suspendForm").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target;
  try { const r = await arpc("admin_affiliate_action", { p_id: f.dataset.id, p_action: "suspend", p_reason: f.reason.value.trim() || null }); $("#suspendDialog").close(); toast(r.message, "good"); loaders.affiliates(); }
  catch (err) { fail(err); }
});

function renderComs() {
  const st = $("#comStatus").value;
  const list = coms.filter(c => !st || c.status === st);
  $("#comRows").innerHTML = list.length ? list.map(c => `<tr><td>${DATE.format(new Date(c.created_at))}</td><td><b>${esc(c.code)}</b><br><small class="muted">${esc(c.name)}</small></td>
    <td>${esc(c.order_no)}${c.note ? `<br><small class="muted">${esc(c.note)}</small>` : ""}${BD.comBreakdown(c)}</td><td class="num">${rm(c.base_sen)}</td><td class="num">${(c.items || []).length > 1 && new Set(c.items.map(i => i.rate_pct)).size > 1 ? "campuran" : c.rate_pct + "%"}</td><td class="num"><b>${rm(c.amount_sen)}</b></td>
    <td><span class="pill ${c.status}">${CSTATUS[c.status]}</span></td><td>${c.status === "pending" ? DATE.format(new Date(c.mature_at)) : "—"}</td></tr>`).join("")
    : '<tr><td colspan="8"><div class="empty-box">Tiada komisen.</div></td></tr>';
}
$("#comStatus").addEventListener("change", renderComs);
$("#matureNow").addEventListener("click", async () => {
  try { const r = await arpc("admin_mature"); toast(r.approved ? r.approved + " komisen diluluskan." : "Tiada komisen yang sudah matang.", "good"); loaders.affiliates(); } catch (e) { fail(e); }
});
$("#csvComs").addEventListener("click", () => downloadCsv(`komisen-${myt()}.csv`, [["Tarikh", "Kod affiliate", "Nama", "Pesanan", "Jualan (RM)", "Kadar %", "Komisen (RM)", "Status", "Matang"],
  ...coms.map(c => [c.created_at, c.code, c.name, c.order_no, fromSen(c.base_sen), c.rate_pct, fromSen(c.amount_sen), CSTATUS[c.status], c.mature_at])]));

let payoutList = [];
const PSTAT = { pending: ["pending", "Menunggu transfer"], paid: ["paid", "Dibayar"], failed: ["failed", "Gagal"] };
async function loadPayouts() {
  try {
    const [pv, list] = await Promise.all([arpc("admin_payout_preview"), arpc("admin_payouts")]);
    payoutList = list;
    $("#payNext").textContent = DATE.format(new Date(pv.next_payout));
    $("#payPreview").innerHTML = pv.rows.length ? pv.rows.map(r => `<tr><td><b>${esc(r.code || "—")}</b> <small class="muted">${esc(r.name)}</small></td><td class="num">${rm(r.amount_sen)}</td>
      <td>${r.ready ? '<span class="pill paid">Layak dibayar</span>' : `<span class="pill pending">${esc(r.reason)}</span>`}</td></tr>`).join("")
      : '<tr><td colspan="3" class="muted">Tiada baki komisen diluluskan yang belum disenaraikan.</td></tr>';
    const pend = list.filter(p => p.status === "pending");
    $("#csvBank").hidden = !pend.length;
    $("#payRows").innerHTML = list.length ? list.map(p => `<tr><td>${DATE.format(new Date(p.created_at))}</td><td><b>${esc(p.code)}</b><br><small class="muted">${esc(p.name)}</small></td><td><code>${esc(p.ref || "")}</code></td>
      <td>${esc(p.bank_name || p.method)} ····${esc(p.bank_last4 || "")}</td><td class="num">${p.commission_count}</td><td class="num"><b>${rm(p.amount_sen)}</b></td>
      <td><span class="pill ${PSTAT[p.status][0]}">${PSTAT[p.status][1]}</span>${p.paid_at ? `<br><small class="muted">${DATE.format(new Date(p.paid_at))}</small>` : ""}</td>
      <td>${p.status === "pending" ? `<button class="btn-sm solid" type="button" data-pay-mark="${p.id}">Tanda</button>` : ""}</td></tr>`).join("")
      : '<tr><td colspan="8"><div class="empty-box">Belum ada payout.</div></td></tr>';
  } catch (e) { fail(e); }
}
$("#runPayout").addEventListener("click", async e => {
  if (!confirmBox("Sediakan senarai payout sekarang untuk semua affiliate yang layak?")) return;
  const b = e.currentTarget; b.disabled = true;
  try {
    const r = await arpc("admin_run_payout");
    toast(r.paid.length ? r.paid.length + " payout disediakan: " + r.paid.map(p => p.code + " " + rm(p.amount_sen)).join(", ") + ". Pindahkan wang, kemudian tandakan dibayar." : "Tiada affiliate yang layak sekarang.", r.paid.length ? "good" : "info");
    loaders.affiliates();
  } catch (err) { fail(err); }
  b.disabled = false;
});
$("#csvBank").addEventListener("click", () => {
  const pend = payoutList.filter(p => p.status === "pending");
  downloadCsv(`payout-bank-${myt()}.csv`, [["Nama penerima", "Bank", "No akaun", "Jumlah (RM)", "Rujukan", "E-mel", "Kod affiliate"],
    ...pend.map(p => [p.bank_account_name, p.bank_name, p.bank_account_no, fromSen(p.amount_sen), p.ref, p.email, p.code])]);
});
$("#payRows").addEventListener("click", e => {
  const b = e.target.closest("[data-pay-mark]"); if (!b) return;
  const p = payoutList.find(x => x.id === b.dataset.payMark);
  $("#payMarkForm").dataset.id = p.id;
  $("#pmTitle").textContent = "Payout " + p.code + " · " + rm(p.amount_sen);
  $("#pmInfo").innerHTML = `<div><span>Penerima</span><b>${esc(p.bank_account_name || p.name)}</b></div><div><span>Bank</span><b>${esc(p.bank_name || "—")}</b></div>
    <div><span>No. akaun</span><b>${esc(p.bank_account_no || "····" + (p.bank_last4 || ""))}</b></div><div><span>Jumlah</span><b>${rm(p.amount_sen)}</b></div>`;
  $("#pmRef").value = "";
  $("#payMarkDialog").showModal();
});
async function markPayout(status) {
  const f = $("#payMarkForm");
  if (status === "paid" && !$("#pmRef").value.trim()) { toast("Masukkan rujukan transaksi bank dahulu.", "bad"); $("#pmRef").focus(); return; }
  try { const r = await arpc("admin_payout_mark", { p_id: f.dataset.id, p_status: status, p_ref: $("#pmRef").value.trim() || null }); $("#payMarkDialog").close(); toast(r.message, "good"); loaders.affiliates(); }
  catch (err) { fail(err); }
}
$("#payMarkForm").addEventListener("submit", e => { e.preventDefault(); markPayout("paid"); });
$("#pmFail").addEventListener("click", () => { if (confirmBox("Tandakan transfer ini GAGAL? Baki akan kembali untuk payout seterusnya.")) markPayout("failed"); });

async function loadAffSettings() {
  try {
    const st = await arpc("admin_aff_settings"), f = $("#affSetForm");
    f.rate_pct.value = st.rate_pct; f.store_code.value = st.store_code; f.hold_days.value = st.hold_days;
    f.min_payout.value = fromSen(st.min_payout_sen); f.membership_fee.value = fromSen(st.membership_fee_sen); f.payout_day.value = st.payout_day; f.auto_payout.checked = !!st.auto_payout; f.member_discount_pct.value = st.member_discount_pct ?? 10;
    f.querySelector(`[name=ref_required][value="${st.ref_required === false ? 0 : 1}"]`).checked = true;
  } catch (e) { fail(e); }
}
$("#affSetForm").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target;
  try {
    await arpc("admin_aff_settings", { p_settings: { rate_pct: parseInt(f.rate_pct.value, 10), store_code: f.store_code.value.trim().toUpperCase(), hold_days: parseInt(f.hold_days.value, 10),
      min_payout_sen: toSen(f.min_payout.value), payout_day: parseInt(f.payout_day.value, 10), auto_payout: f.auto_payout.checked, membership_fee_sen: toSen(f.membership_fee.value), member_discount_pct: parseInt(f.member_discount_pct.value, 10), ref_required: f.querySelector("[name=ref_required]:checked")?.value !== "0" } });
    toast("Tetapan affiliate disimpan.", "good"); loaders.affiliates();
  } catch (err) { fail(err); }
});

// ======================= Start =======================
if (ready) sb.auth.onAuthStateChange(ev => { if (ev === "SIGNED_OUT") location.reload(); });
gate();
