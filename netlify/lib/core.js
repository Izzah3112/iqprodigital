// IQ Pro Digital — fungsi bersama untuk semua fungsi Netlify.
// Tiada pakej luar: panggil terus REST API Supabase, ToyyibPay dan Resend dengan fetch (Node 18+).

const crypto = require("crypto");

const env = (k, d) => (process.env[k] ?? d ?? "").trim();
const SUPABASE_URL = () => env("SUPABASE_URL").replace(/\/$/, "");
const SERVICE_KEY = () => env("SUPABASE_SERVICE_ROLE_KEY");
const SITE_URL = () => (env("SITE_URL") || env("URL")).replace(/\/$/, "");

// ---------- Respons ----------
const json = (data, status = 200, extra = {}) => ({
  statusCode: status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  body: JSON.stringify(data),
});
const fail = (msg, status = 400) => json({ error: msg }, status);
const parseBody = event => {
  if (!event.body) return {};
  const raw = event.isBase64Encoded ? Buffer.from(event.body, "base64").toString("utf8") : event.body;
  const ct = (event.headers["content-type"] || event.headers["Content-Type"] || "").toLowerCase();
  if (ct.includes("application/x-www-form-urlencoded")) return Object.fromEntries(new URLSearchParams(raw));
  try { return JSON.parse(raw); } catch { return Object.fromEntries(new URLSearchParams(raw)); }
};

function checkEnv(keys) {
  const miss = keys.filter(k => !env(k));
  if (miss.length) throw Object.assign(new Error("Tetapan pelayan belum lengkap: " + miss.join(", ") + ". Tambah di Netlify → Site configuration → Environment variables."), { status: 500 });
}

// ---------- Supabase REST (service role: memintas RLS, hanya di pelayan) ----------
async function sb(path, { method = "GET", body, prefer, headers = {} } = {}) {
  checkEnv(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]);
  const res = await fetch(SUPABASE_URL() + path, {
    method,
    headers: { apikey: SERVICE_KEY(), authorization: "Bearer " + SERVICE_KEY(), "content-type": "application/json",
      ...(prefer ? { prefer } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const msg = (data && (data.message || data.error_description || data.error)) || ("Ralat pangkalan data (" + res.status + ")");
    throw Object.assign(new Error(msg), { status: res.status >= 500 ? 502 : 400, details: data });
  }
  return data;
}
const q = v => encodeURIComponent(v);
const db = {
  select: (table, query) => sb(`/rest/v1/${table}?${query}`),
  one: async (table, query) => (await sb(`/rest/v1/${table}?${query}&limit=1`))[0] || null,
  insert: (table, rows) => sb(`/rest/v1/${table}`, { method: "POST", body: rows, prefer: "return=representation" }),
  update: (table, filter, values) => sb(`/rest/v1/${table}?${filter}`, { method: "PATCH", body: values, prefer: "return=representation" }),
  rpc: (fn, args = {}) => sb(`/rest/v1/rpc/${fn}`, { method: "POST", body: args }),
};

// Pengguna log masuk (token daripada pelayar)
async function getUser(event) {
  const h = event.headers.authorization || event.headers.Authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!token) return null;
  const res = await fetch(SUPABASE_URL() + "/auth/v1/user", { headers: { apikey: SERVICE_KEY(), authorization: "Bearer " + token } });
  if (!res.ok) return null;
  const u = await res.json();
  return u && u.id ? u : null;
}
async function isAdmin(userId) {
  return !!(await db.one("admins", "select=user_id&user_id=eq." + q(userId)));
}

// Pautan muat turun sementara (bucket peribadi)
async function signedUrl(bucket, path, seconds, downloadName) {
  const enc = path.split("/").map(encodeURIComponent).join("/");
  const r = await sb(`/storage/v1/object/sign/${bucket}/${enc}`, { method: "POST", body: { expiresIn: seconds } });
  const url = SUPABASE_URL() + "/storage/v1" + (r.signedURL || r.signedUrl);
  return downloadName ? url + "&download=" + encodeURIComponent(downloadName) : url;
}

// ---------- Utiliti ----------
const rm = sen => "RM" + ((sen || 0) / 100).toFixed(2);
const cleanCode = c => String(c || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
const isUuid = s => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s || ""));
function orderNo(prefix = "") {
  const d = new Date(Date.now() + 8 * 3600e3).toISOString().slice(2, 10).replace(/-/g, "");
  const r = crypto.randomBytes(4).toString("hex").toUpperCase().slice(0, 5);
  return "IQ" + d + "-" + prefix + r;
}
const priceNow = p => (p.sale_price_sen != null && p.sale_price_sen < p.price_sen && (!p.sale_ends_at || new Date(p.sale_ends_at) > new Date()) ? p.sale_price_sen : p.price_sen);

// ---------- Sebut harga troli (dikongsi oleh quote & create-order) ----------
async function buildQuote({ items, code, ref, userId }) {
  const ids = [...new Set((Array.isArray(items) ? items : []).filter(isUuid))].slice(0, 50);
  const prods = ids.length ? await db.select("products", "select=*&active=eq.true&id=in.(" + ids.join(",") + ")") : [];
  const list = ids.map(id => prods.find(p => p.id === id)).filter(Boolean);
  const subtotal = list.reduce((a, p) => a + priceNow(p), 0);

  // kod diskaun
  let discount = 0, codeOk = null, msg = "";
  const c = cleanCode(code);
  if (c) {
    const row = await db.one("discount_codes", "select=*&code=eq." + q(c));
    const now = new Date();
    if (!row || !row.active) msg = "Kod tidak sah.";
    else if (row.starts_at && new Date(row.starts_at) > now) msg = "Kod ini belum bermula.";
    else if (row.ends_at && new Date(row.ends_at) <= now) msg = "Kod ini telah tamat.";
    else if (row.max_uses != null && row.used_count >= row.max_uses) msg = "Kod ini telah mencapai had penggunaan.";
    else if (subtotal < (row.min_total_sen || 0)) msg = "Belian minimum " + rm(row.min_total_sen) + " untuk kod ini.";
    else {
      discount = Math.min(subtotal, row.kind === "percent" ? Math.round(subtotal * row.value / 100) : row.value);
      codeOk = row.code; msg = "Kod " + row.code + " digunakan.";
    }
  }
  // diskaun ahli affiliate — tidak digabung dengan kod, yang lebih jimat digunakan
  let member = null;
  if (userId && subtotal > 0) {
    const sen = await db.rpc("member_discount_sen", { p_user: userId, p_subtotal_sen: subtotal });
    if (sen > 0 && sen >= discount) {
      const st = await db.one("affiliate_settings", "select=member_discount_pct&id=eq.1");
      if (codeOk) msg = "Diskaun ahli affiliate lebih jimat — kod " + codeOk + " tidak digunakan (tidak boleh digabung).";
      member = { pct: st ? st.member_discount_pct : null, sen }; discount = sen; codeOk = null;
    }
  }
  const st = (await db.one("affiliate_settings", "select=store_code,ref_required&id=eq.1")) || { store_code: "", ref_required: true };
  const referral = await checkReferral(ref, userId, st);
  return {
    items: list.map(p => ({ id: p.id, title: p.title, price_sen: priceNow(p), kind: p.kind })),
    subtotal_sen: subtotal, discount_sen: discount, total_sen: Math.max(0, subtotal - discount),
    code: codeOk, code_message: msg, member_discount: member,
    referral, store_code: st.store_code, ref_required: st.ref_required !== false,
  };
}

// Urutan semakan kod referral: kosong → kod rasmi kedai → kod seller → kod affiliate
async function checkReferral(raw, userId, st) {
  const code = cleanCode(raw);
  if (!code) return st.ref_required === false
    ? { valid: true, type: "direct", code: null, message: "" }
    : { valid: false, code: null, message: "Kod referral wajib diisi sebelum membuat pembayaran." };
  if (code === st.store_code) return { valid: true, type: "store", code, message: "Kod rasmi kedai digunakan." };
  const s = await db.rpc("seller_ref_check", { p_code: code, p_user: userId || null });
  if (s && (s.valid || s.matched)) return s.valid ? s : { valid: false, code: null, message: s.message };
  const a = await db.rpc("affiliate_ref_check", { p_code: code, p_user: userId || null });
  return a && a.valid ? a : { valid: false, code: null, message: (a && a.message) || "Kod referral tidak sah. Semak semula kod anda." };
}

// ---------- ToyyibPay ----------
const TP_BASE = () => env("TOYYIBPAY_BASE_URL") || (env("TOYYIBPAY_SANDBOX", "true") === "false" ? "https://toyyibpay.com" : "https://dev.toyyibpay.com");
const tpText = (s, n) => String(s || "").normalize("NFKD").replace(/[^A-Za-z0-9 _]/g, " ").replace(/\s+/g, " ").trim().slice(0, n) || "IQ Pro Digital";

async function createBill(order, { name, description }) {
  checkEnv(["TOYYIBPAY_SECRET_KEY", "TOYYIBPAY_CATEGORY_CODE"]);
  const site = SITE_URL();
  const form = new URLSearchParams({
    userSecretKey: env("TOYYIBPAY_SECRET_KEY"),
    categoryCode: env("TOYYIBPAY_CATEGORY_CODE"),
    billName: tpText(name, 30),
    billDescription: tpText(description, 100),
    billPriceSetting: "1",
    billPayorInfo: "1",
    billAmount: String(order.total_sen),
    billReturnUrl: site + "/bayaran.html?order=" + order.id,
    billCallbackUrl: site + "/.netlify/functions/toyyibpay-callback",
    billExternalReferenceNo: order.id,
    billTo: tpText(order.full_name, 60),
    billEmail: order.email || "",
    billPhone: String(order.phone || "").replace(/\D/g, "").slice(0, 15) || "0000000000",
    billSplitPayment: "0",
    billSplitPaymentArgs: "",
    billPaymentChannel: env("TOYYIBPAY_CHANNEL", "2"),   // 0 = FPX, 1 = kad, 2 = kedua-dua
    billChargeToCustomer: env("TOYYIBPAY_CHARGE_CUSTOMER", ""), // kosong = caj ditanggung kedai
    billExpiryDays: "3",
  });
  const res = await fetch(TP_BASE() + "/index.php/api/createBill", { method: "POST", body: form });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = null; }
  const billCode = Array.isArray(data) && data[0] && data[0].BillCode;
  if (!billCode) throw Object.assign(new Error("ToyyibPay tidak dapat mencipta bil. " + (text || "").slice(0, 160)), { status: 502 });
  return { billCode, url: TP_BASE() + "/" + billCode };
}

// Sahkan bayaran terus dengan ToyyibPay (jangan percaya data callback semata-mata)
async function verifyBill(billCode, order) {
  const form = new URLSearchParams({ userSecretKey: env("TOYYIBPAY_SECRET_KEY"), billCode });
  const res = await fetch(TP_BASE() + "/index.php/api/getBillTransactions", { method: "POST", body: form });
  let rows; try { rows = await res.json(); } catch { rows = []; }
  if (!Array.isArray(rows)) rows = [];
  const ok = rows.find(r => String(r.billpaymentStatus) === "1" &&
    Math.round(parseFloat(r.billpaymentAmount || "0") * 100) === order.total_sen &&
    (!r.billExternalReferenceNo || r.billExternalReferenceNo === order.id));
  if (ok) return { status: "paid", ref: ok.billpaymentInvoiceNo || ok.billpaymentRefNo || ok.refno || "TP" };
  if (rows.length && rows.every(r => String(r.billpaymentStatus) === "3")) return { status: "failed" };
  return { status: "pending" };
}
const callbackHashOk = b => !b.hash || crypto.createHash("md5")
  .update(env("TOYYIBPAY_SECRET_KEY") + (b.status || b.status_id || "") + (b.order_id || "") + (b.refno || b.transaction_id || "") + "ok").digest("hex") === String(b.hash).toLowerCase();

// ---------- Tandakan dibayar (sekali sahaja) + e-mel ----------
async function markPaid(orderId, ref, method) {
  const rows = await db.update("orders", "id=eq." + q(orderId) + "&status=eq.pending",
    { status: "paid", payment_ref: ref || null, payment_method: method || null, paid_at: new Date().toISOString() });
  if (rows && rows[0]) { await sendReceipt(rows[0].id).catch(e => console.error("E-mel gagal:", e.message)); return rows[0]; }
  return null;   // sudah dibayar sebelum ini (callback berganda)
}

// ---------- E-mel (Resend) ----------
const escH = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
async function sendEmail({ to, subject, html, replyTo }) {
  if (!env("RESEND_API_KEY") || !env("MAIL_FROM")) { console.warn("RESEND_API_KEY / MAIL_FROM belum ditetapkan — e-mel tidak dihantar."); return false; }
  const res = await fetch(env("RESEND_API_URL") || "https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: "Bearer " + env("RESEND_API_KEY"), "content-type": "application/json" },
    body: JSON.stringify({ from: env("MAIL_FROM"), to: [].concat(to), subject, html, ...(replyTo ? { reply_to: replyTo } : {}) }),
  });
  if (!res.ok) throw new Error("Resend " + res.status + ": " + (await res.text()).slice(0, 200));
  return true;
}

async function sendReceipt(orderId) {
  const o = await db.one("orders", "select=*,order_items(title,price_sen,kind,product_id)&id=eq." + q(orderId));
  if (!o || !o.email) return false;
  const shop = (await db.one("shop_profile", "select=*&id=eq.1")) || {};
  const lic = await db.select("licenses", "select=license_key,status,products(title,app_url)&order_id=eq." + q(o.id));
  const site = SITE_URL(), name = shop.business_name || "IQ Pro Digital";
  const items = (o.order_items || []).map(i => `<tr><td style="padding:8px 0;border-bottom:1px solid #eee">${escH(i.title)}</td><td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right">${rm(i.price_sen)}</td></tr>`).join("");
  const keys = lic.length ? `<h3 style="margin:24px 0 8px">License key anda <span style="color:#888;font-weight:normal;font-size:13px">/ Your license key</span></h3>` + lic.map(l =>
    `<div style="background:#f4f1ff;border-radius:10px;padding:12px 14px;margin-bottom:8px"><b>${escH(l.products && l.products.title)}</b><br><code style="font-size:16px;letter-spacing:1px">${escH(l.license_key)}</code>${l.products && l.products.app_url ? `<br><a href="${escH(l.products.app_url)}">Buka produk / Open product →</a>` : ""}</div>`).join("") : "";
  const isMember = o.order_type === "membership";
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:auto;color:#1d1640">
    <h2 style="margin:0 0 4px">Terima kasih, ${escH((o.full_name || "").split(" ")[0] || "pelanggan")}! <span style="color:#888;font-weight:normal;font-size:16px">· Thank you!</span></h2>
    <p style="color:#555;margin:0 0 18px">Bayaran untuk pesanan <b>${escH(o.order_no)}</b> telah diterima.<br><span style="color:#888;font-size:13px">Payment for order <b>${escH(o.order_no)}</b> has been received.</span></p>
    <table style="width:100%;border-collapse:collapse;font-size:14px">${items}
      ${o.discount_sen ? `<tr><td style="padding:8px 0">Diskaun / Discount${o.discount_code ? " (" + escH(o.discount_code) + ")" : ""}</td><td style="text-align:right">-${rm(o.discount_sen)}</td></tr>` : ""}
      <tr><td style="padding:10px 0;font-weight:bold">Jumlah dibayar / Amount paid</td><td style="text-align:right;font-weight:bold">${rm(o.total_sen)}</td></tr></table>
    ${keys}
    <p style="margin:24px 0">${isMember
      ? `<a href="${site}/affiliate.html" style="background:#5a3fd8;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none">Buka dashboard affiliate / Open affiliate dashboard</a>`
      : `<a href="${site}/akaun.html" style="background:#5a3fd8;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none">Muat turun di Akaun saya / Download in My account</a>`}</p>
    ${isMember ? "" : `<p style="font-size:13px;color:#555;background:#fff8e6;border-radius:10px;padding:10px 14px">⭐ Suka produk ini? <a href="${site}/akaun.html">Beri ulasan di Akaun saya</a>. Ulasan anda membantu pembeli lain.<br><span style="color:#888">Enjoyed it? <a href="${site}/akaun.html">Leave a review in My account</a> — it helps other buyers.</span></p>`}
    <p style="font-size:13px;color:#555">Resit rasmi / Official receipt: <a href="${site}/resit.html?order=${o.id}">${escH(o.receipt_no || "lihat resit")}</a></p>
    <hr style="border:0;border-top:1px solid #eee;margin:20px 0">
    <p style="font-size:12px;color:#888">${escH(name)}${shop.ssm_no ? " · " + escH(shop.ssm_no) : ""}${shop.email ? " · " + escH(shop.email) : ""}</p></div>`;
  await sendEmail({ to: o.email, subject: (isMember ? "Keahlian affiliate aktif / Affiliate membership active — " : "Resit pembelian / Purchase receipt ") + o.order_no, html, replyTo: shop.email || undefined });
  await db.update("orders", "id=eq." + q(o.id), { email_sent_at: new Date().toISOString() });
  if (env("ADMIN_EMAIL")) {
    sendEmail({ to: env("ADMIN_EMAIL"), subject: "🧾 Pesanan baru " + rm(o.total_sen) + " — " + o.order_no,
      html: `<p><b>${escH(o.full_name || o.email)}</b> (${escH(o.email)}) membayar ${rm(o.total_sen)}.</p><ul>${(o.order_items || []).map(i => "<li>" + escH(i.title) + "</li>").join("")}</ul><p>Kod referral: ${escH(o.referral_code || "—")}</p><p><a href="${site}/admin.html">Buka panel admin</a></p>` })
      .catch(e => console.error("E-mel admin gagal:", e.message));
  }
  return true;
}

// Cipta pesanan yuran keahlian affiliate + bil ToyyibPay → pulangkan URL bayaran
async function startMembership(user) {
  const m = await db.rpc("affiliate_membership_quote", { p_user: user.id });
  if (!m || !m.ok) throw Object.assign(new Error((m && m.error) || "Tidak dapat memproses keahlian."), { status: 400 });
  const title = "Keahlian Affiliate (" + m.days + " hari)";
  const [order] = await db.insert("orders", {
    order_no: orderNo("AF"), user_id: user.id, email: user.email || m.email, full_name: m.full_name, phone: m.phone,
    order_type: "membership", subtotal_sen: m.fee_sen, total_sen: m.fee_sen, referral_type: "direct",
  });
  await db.insert("order_items", [{ order_id: order.id, product_id: null, title, price_sen: m.fee_sen, kind: "membership" }]);
  if (order.total_sen === 0) { await markPaid(order.id, "FREE", "Percuma"); return "bayaran.html?order=" + order.id; }
  const bill = await createBill(order, { name: "Keahlian Affiliate IQ Pro", description: title });
  await db.update("orders", "id=eq." + order.id, { bill_code: bill.billCode });
  return bill.url;
}

// Bungkus handler: tangkap ralat dan pulangkan mesej yang kemas
const handler = fn => async event => {
  try { return await fn(event); }
  catch (e) { console.error(e); return fail(e.status && e.status < 500 ? e.message : (e.message || "Ralat pelayan. Sila cuba lagi."), e.status || 500); }
};

module.exports = { env, SITE_URL, json, fail, parseBody, checkEnv, sb, db, q, getUser, isAdmin, signedUrl, rm, cleanCode, isUuid, orderNo,
  priceNow, buildQuote, checkReferral, createBill, verifyBill, callbackHashOk, markPaid, sendReceipt, sendEmail, handler, TP_BASE, startMembership, SUPABASE_URL, SERVICE_KEY };
