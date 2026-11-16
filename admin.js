// BijakDigital — panel admin (semua kawalan keselamatan dikuatkuasa oleh database / server)
const { sb, ready, esc, rm, $, api, imageUrl, toast, iconSvg, ICONS, ICON_NAMES, onSale } = BD;
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const DATE = new Intl.DateTimeFormat("ms-MY", { day: "numeric", month: "short", year: "numeric" });
const DATETIME = new Intl.DateTimeFormat("ms-MY", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const STATUS = { paid: "Dibayar", pending: "Belum dibayar", failed: "Gagal", cancelled: "Dibatalkan", refunded: "Dipulangkan" };
const KIND = { download: "Fail", license: "App berlesen", bundle: "Bundle" };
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
  $("#adminEmail").textContent = s.user.email;
  show("overview");
}
$("#gateForm").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target;
  const { error } = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value });
  if (error) toast("E-mel atau kata laluan salah.", "bad"); else gate();
});
$("#gateLogout").addEventListener("click", async () => { await sb.auth.signOut(); location.reload(); });
$("#logout").addEventListener("click", async () => { await sb.auth.signOut(); location.reload(); });

// ======================= Navigation =======================
const loaders = {};
function show(view) {
  $$("[data-view]").forEach(b => b.classList.toggle("active", b.dataset.view === view));
  $$("[data-panel]").forEach(p => (p.hidden = p.dataset.panel !== view));
  loaders[view]?.();
}
$$("[data-view]").forEach(b => b.addEventListener("click", () => show(b.dataset.view)));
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
  const { data, error } = await sb.from("orders").select("order_no,created_at,paid_at,full_name,email,phone,subtotal_sen,discount_code,discount_sen,total_sen,status,payment_ref,order_items(title)")
    .gte("created_at", from + "T00:00:00+08:00").order("created_at", { ascending: false }).limit(5000);
  if (error) return fail(error);
  downloadCsv(`pesanan-${from}-hingga-${myt()}.csv`, [["No pesanan", "Dicipta", "Dibayar", "Nama", "E-mel", "Telefon", "Item", "Jumlah kecil (RM)", "Kod", "Diskaun (RM)", "Jumlah (RM)", "Status", "Rujukan bayaran"],
    ...data.map(o => [o.order_no, o.created_at, o.paid_at, o.full_name, o.email, o.phone, o.order_items.map(i => i.title).join("; "), fromSen(o.subtotal_sen), o.discount_code, fromSen(o.discount_sen), fromSen(o.total_sen), STATUS[o.status], o.payment_ref])]);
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
  const list = allProducts.filter(p => (p.title + " " + p.slug).toLowerCase().includes(q));
  $("#prodRows").innerHTML = list.length ? list.map(p => {
    const img = imageUrl(p.image_path);
    const promo = onSale(p) ? `<span class="pill paid">${rm(p.sale_price_sen)}</span>${p.sale_ends_at ? `<br><small class="muted">hingga ${DATE.format(new Date(p.sale_ends_at))}</small>` : ""}` : '<span class="muted">—</span>';
    const extra = p.kind === "bundle" ? `${(bundleMap[p.id] || []).length} produk` : p.kind === "license" ? (p.app_url ? "app dipautkan" : '<span class="danger">tiada pautan app</span>') : (p.file_name ? esc(p.file_name) : '<span class="danger">tiada fail</span>');
    return `<tr><td><div class="cell-title"><div class="thumb" style="--c:${esc(p.color)}">${img ? `<img src="${esc(img)}" alt="">` : iconSvg(p.icon)}</div><div><b>${esc(p.title)}</b><small>${esc(p.category)} · ${extra}</small></div></div></td>
      <td>${KIND[p.kind]}${p.featured ? ' <span class="pill pending">Pilihan</span>' : ""}</td><td class="num">${rm(p.price_sen)}</td><td>${promo}</td>
      <td><label class="switch" title="Papar di kedai"><input type="checkbox" data-active="${p.id}" ${p.active ? "checked" : ""}><i></i></label></td>
      <td><button class="btn-sm" data-edit="${p.id}" type="button">Sunting</button></td></tr>`;
  }).join("") : '<tr><td colspan="6"><div class="empty-box">Belum ada produk. Klik "+ Tambah produk" untuk mula.</div></td></tr>';
}
$("#prodSearch").addEventListener("input", renderProducts);
$("#prodRows").addEventListener("change", async e => {
  const t = e.target.closest("[data-active]"); if (!t) return;
  const { error } = await sb.from("products").update({ active: t.checked }).eq("id", t.dataset.active);
  if (error) { t.checked = !t.checked; return fail(error); }
  allProducts.find(p => p.id === t.dataset.active).active = t.checked;
  toast(t.checked ? "Produk dipaparkan di kedai." : "Produk disembunyikan dari kedai.", "good");
});
$("#prodRows").addEventListener("click", e => { const b = e.target.closest("[data-edit]"); if (b) openProduct(allProducts.find(p => p.id === b.dataset.edit)); });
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
  $("#imgPreview").innerHTML = src ? `<img src="${esc(src)}" alt="">` : iconSvg(icon || "worksheet");
}
function openProduct(p) {
  editing = p; removeImage = false; pf.reset();
  $("#prodTitle").textContent = p ? "Sunting produk" : "Produk baharu";
  pf.title.value = p?.title || ""; pf.slug.value = p?.slug || ""; pf.slug.dataset.touched = p ? "1" : "";
  pf.description.value = p?.description || ""; pf.kind.value = p?.kind || "download"; pf.category.value = p?.category || "Pendidikan";
  pf.badge.value = p?.badge || ""; pf.price.value = fromSen(p?.price_sen); pf.sale_price.value = fromSen(p?.sale_price_sen);
  pf.sale_ends_at.value = toLocalInput(p?.sale_ends_at); pf.app_url.value = p?.app_url || "";
  pf.color.value = p?.color || "#9b7bff"; pf.sort.value = p?.sort ?? 0; pf.active.checked = p ? p.active : true; pf.featured.checked = !!p?.featured;
  (pf.querySelector(`[name=icon][value="${p?.icon || "worksheet"}"]`) || pf.querySelector("[name=icon]")).checked = true;
  $("#currentFile").textContent = p?.file_name ? "Fail semasa: " + p.file_name + " (pilih fail baharu untuk menggantikan)" : "Tiada fail lagi";
  $("#removeImage").hidden = !p?.image_path;
  previewImage(imageUrl(p?.image_path), p?.icon, p?.color);
  const chosen = new Set(bundleMap[p?.id] || []);
  $("#bundleList").innerHTML = allProducts.filter(x => x.id !== p?.id && x.kind !== "bundle")
    .map(x => `<label class="check"><input type="checkbox" name="bundle_item" value="${x.id}" ${chosen.has(x.id) ? "checked" : ""}> ${esc(x.title)} <span class="hint">${rm(x.price_sen)}</span></label>`).join("") || '<span class="hint">Tambah produk biasa dahulu.</span>';
  syncKindFields();
  $("#prodDialog").showModal();
}
pf.title.addEventListener("input", () => { if (!pf.slug.dataset.touched) pf.slug.value = slugify(pf.title.value); });
pf.slug.addEventListener("input", () => (pf.slug.dataset.touched = "1"));
pf.kind.addEventListener("change", syncKindFields);
pf.image.addEventListener("change", () => { const f = pf.image.files[0]; if (f) previewImage(URL.createObjectURL(f)); });
iconPick.addEventListener("change", () => { if (!pf.image.files[0] && (!editing?.image_path || removeImage)) previewImage("", pf.icon.value, pf.color.value); });
pf.color.addEventListener("input", () => $("#imgPreview").style.setProperty("--c", pf.color.value));
$("#removeImage").addEventListener("click", () => { removeImage = true; pf.image.value = ""; $("#removeImage").hidden = true; previewImage("", pf.icon.value, pf.color.value); });

async function upload(bucket, slug, file) {
  const path = `${slug}/${Date.now()}-${safeName(file.name)}`;
  const { error } = await sb.storage.from(bucket).upload(path, file, { upsert: false, contentType: file.type || undefined });
  if (error) throw new Error((bucket === "product-files" ? "Fail" : "Gambar") + " gagal dimuat naik: " + error.message);
  return path;
}

pf.addEventListener("submit", async e => {
  e.preventDefault();
  const btn = $("#prodSave"); btn.disabled = true; btn.textContent = "Menyimpan…";
  try {
    const price = toSen(pf.price.value), sale = toSen(pf.sale_price.value);
    if (sale != null && sale >= price) throw new Error("Harga promosi mesti lebih rendah daripada harga asal.");
    const slug = slugify(pf.slug.value || pf.title.value);
    const row = {
      title: pf.title.value.trim(), slug, description: pf.description.value.trim(), kind: pf.kind.value, category: pf.category.value,
      badge: pf.badge.value.trim() || null, price_sen: price, sale_price_sen: sale, sale_ends_at: sale != null ? fromLocalInput(pf.sale_ends_at.value) : null,
      app_url: pf.kind.value === "license" ? pf.app_url.value.trim() || null : editing?.app_url || null,
      icon: pf.icon.value, color: pf.color.value, sort: parseInt(pf.sort.value || "0", 10), active: pf.active.checked, featured: pf.featured.checked,
    };
    const img = pf.image.files[0], file = pf.file.files[0];
    if (img && img.size > 5 * 1024 * 1024) throw new Error("Gambar terlalu besar (maksimum 5MB).");
    if (img) { btn.textContent = "Memuat naik gambar…"; row.image_path = await upload("product-images", slug, img); }
    else if (removeImage) row.image_path = null;
    if (file) { btn.textContent = "Memuat naik fail…"; row.file_path = await upload("product-files", slug, file); row.file_name = safeName(file.name); }
    btn.textContent = "Menyimpan…";
    const res = editing ? await sb.from("products").update(row).eq("id", editing.id).select().single()
                        : await sb.from("products").insert(row).select().single();
    if (res.error) throw new Error(/duplicate key.*slug/.test(res.error.message) ? "Slug ini sudah digunakan produk lain." : res.error.message);
    const id = res.data.id;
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
  let q = sb.from("orders").select("id,order_no,created_at,full_name,email,total_sen,status,order_items(title)").order("created_at", { ascending: false }).range(orderPage * PAGE, orderPage * PAGE + PAGE - 1);
  const st = $("#orderStatus").value, term = $("#orderSearch").value.trim().replace(/[,()%]/g, "");
  if (st) q = q.eq("status", st);
  if (term) q = q.or(`order_no.ilike.%${term}%,email.ilike.%${term}%,full_name.ilike.%${term}%`);
  const { data, error } = await q;
  if (error) return fail(error);
  const html = data.map(o => `<tr class="click" data-order="${o.id}"><td><b>${esc(o.order_no)}</b></td><td>${DATETIME.format(new Date(o.created_at))}</td><td>${esc(o.full_name || "")}<br><small class="muted">${esc(o.email)}</small></td><td>${esc(o.order_items.map(i => i.title).join(", "))}</td><td class="num">${rm(o.total_sen)}</td><td><span class="pill ${o.status}">${STATUS[o.status]}</span></td></tr>`).join("");
  $("#orderRows").innerHTML = append ? $("#orderRows").innerHTML + html : html || '<tr><td colspan="6"><div class="empty-box">Tiada pesanan ditemui.</div></td></tr>';
  $("#moreOrders").hidden = data.length < PAGE;
}
$("#orderStatus").addEventListener("change", loaders.orders);
$("#orderSearch").addEventListener("input", () => { clearTimeout(orderTimer); orderTimer = setTimeout(loaders.orders, 300); });
$("#moreOrders").addEventListener("click", () => { orderPage++; loadOrders(true); });
$("#orderRows").addEventListener("click", e => { const r = e.target.closest("[data-order]"); if (r) openOrder(r.dataset.order); });

async function openOrder(id) {
  const [{ data: o, error }, { data: lic }] = await Promise.all([
    sb.from("orders").select("*,order_items(title,price_sen,kind)").eq("id", id).single(),
    sb.from("licenses").select("id,license_key,status,products(title)").eq("order_id", id),
  ]);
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
      <div><span>Bil ToyyibPay</span><b>${esc(o.bill_code || "—")}</b></div>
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
  b.disabled = true;
  try { const r = await api("admin-order", { order: id, action: b.dataset.act }); toast(r.message, r.ok ? "good" : "info"); openOrder(id); loadOrders(); }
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
      <td><button class="btn-sm" type="button" data-code-edit="${esc(c.code)}">Sunting</button></td></tr>`;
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
  $("#codeTitle").textContent = c ? "Sunting kod " + c.code : "Kod diskaun baharu";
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

// ======================= Start =======================
if (ready) sb.auth.onAuthStateChange(ev => { if (ev === "SIGNED_OUT") location.reload(); });
gate();
