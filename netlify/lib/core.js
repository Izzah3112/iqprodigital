// IQ Pro Digital — fungsi bersama untuk semua fungsi Netlify.
// Tiada pakej luar: panggil terus REST API Supabase, CHIP / senangPay / ToyyibPay dan Resend dengan fetch (Node 18+).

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

async function tpCreateBill(order, { name, description }) {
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
  return { billCode, url: TP_BASE() + "/" + billCode, gateway: "toyyibpay" };
}

// Sahkan bayaran terus dengan ToyyibPay (jangan percaya data callback semata-mata)
async function tpVerifyBill(billCode, order) {
  const form = new URLSearchParams({ userSecretKey: env("TOYYIBPAY_SECRET_KEY"), billCode });
  const res = await fetch(TP_BASE() + "/index.php/api/getBillTransactions", { method: "POST", body: form });
  let rows; try { rows = await res.json(); } catch { rows = []; }
  if (!Array.isArray(rows)) rows = [];
  const ok = rows.find(r => String(r.billpaymentStatus) === "1" &&
    Math.round(parseFloat(r.billpaymentAmount || "0") * 100) === order.total_sen &&
    (!r.billExternalReferenceNo || r.billExternalReferenceNo === order.id));
  if (ok) return { status: "paid", ref: ok.billpaymentInvoiceNo || ok.billpaymentRefNo || ok.refno || "TP", method: "ToyyibPay (FPX / kad)", fee_sen: null };
  if (rows.length && rows.every(r => String(r.billpaymentStatus) === "3")) return { status: "failed" };
  return { status: "pending" };
}
const callbackHashOk = b => !b.hash || crypto.createHash("md5")
  .update(env("TOYYIBPAY_SECRET_KEY") + (b.status || b.status_id || "") + (b.order_id || "") + (b.refno || b.transaction_id || "") + "ok").digest("hex") === String(b.hash).toLowerCase();

// ---------- CHIP Collect (https://gate.chip-in.asia) — gateway UTAMA ----------
// Env: CHIP_BRAND_ID, CHIP_SECRET_KEY (kunci test = mod ujian; kunci live = bayaran sebenar)
//      CHIP_FPX_FEE_SEN (default 100 = RM1), CHIP_CARD_FEE_PCT (default 2) — anggaran caj untuk laporan Kewangan
const CHIP_BASE = () => (env("CHIP_BASE_URL") || "https://gate.chip-in.asia/api/v1").replace(/\/+$/, "");
const chipHeaders = () => ({ authorization: "Bearer " + env("CHIP_SECRET_KEY"), "content-type": "application/json" });
async function chipCreateBill(order, { name, description }) {
  checkEnv(["CHIP_SECRET_KEY", "CHIP_BRAND_ID"]);
  const site = SITE_URL(), back = site + "/bayaran.html?order=" + order.id;
  const body = {
    brand_id: env("CHIP_BRAND_ID"),
    reference: order.id,
    client: { email: order.email || undefined, full_name: String(order.full_name || "").slice(0, 128) || undefined,
      phone: String(order.phone || "").replace(/[^\d+]/g, "").slice(0, 32) || undefined },
    purchase: { currency: "MYR", language: "ms",
      products: [{ name: String((name ? name + " — " : "") + (description || "")).slice(0, 256) || "IQ Pro Digital", price: order.total_sen, quantity: 1 }] },
    success_callback: site + "/.netlify/functions/chip-callback",
    success_redirect: back, failure_redirect: back, cancel_redirect: back,
    send_receipt: false,
  };
  const res = await fetch(CHIP_BASE() + "/purchases/", { method: "POST", headers: chipHeaders(), body: JSON.stringify(body) });
  const text = await res.text(); let data; try { data = JSON.parse(text); } catch { data = null; }
  if (!res.ok || !data || !data.id || !data.checkout_url) throw Object.assign(new Error("CHIP tidak dapat mencipta bayaran. " + (text || "").slice(0, 200)), { status: 502 });
  return { billCode: data.id, url: data.checkout_url, gateway: "chip" };
}
// Sahkan terus dengan CHIP (GET /purchases/{id}/) — data callback tidak dipercayai semata-mata
async function chipVerifyBill(id, order) {
  if (!env("CHIP_SECRET_KEY")) return { status: "pending" };
  const res = await fetch(CHIP_BASE() + "/purchases/" + encodeURIComponent(id) + "/", { headers: chipHeaders() });
  let p; try { p = await res.json(); } catch { p = null; }
  if (!res.ok || !p) return { status: "pending" };
  const total = p.purchase && (p.purchase.total ?? p.purchase.total_override);
  if (p.status === "paid" && Number(total) === Number(order.total_sen) && (!p.reference || p.reference === order.id)) {
    const pm = String((p.transaction_data && p.transaction_data.payment_method) || p.payment_method || "").toLowerCase();
    const isFpx = !pm || /fpx/.test(pm);
    const fee = isFpx ? parseInt(env("CHIP_FPX_FEE_SEN", "100"), 10) : Math.round(order.total_sen * parseFloat(env("CHIP_CARD_FEE_PCT", "2")) / 100);
    const label = isFpx ? "CHIP (FPX)" : "CHIP (" + (/visa|master|card/.test(pm) ? "kad" : pm) + ")";
    return { status: "paid", ref: p.id, method: label, fee_sen: fee };
  }
  if (["error", "cancelled", "expired", "blocked", "payment_failure"].includes(p.status)) return { status: "failed" };
  return { status: "pending" };
}

// ---------- senangPay (Open API) — gateway SIMPANAN ----------
// Env: SENANGPAY_MERCHANT_ID, SENANGPAY_SECRET_KEY, SENANGPAY_SANDBOX ("true" = sandbox.senangpay.my)
//      SENANGPAY_FPX_FEE_PCT (default 1.5), SENANGPAY_CARD_FEE_PCT (default 2.5) — anggaran caj untuk laporan Kewangan
// Dashboard senangPay: Hash Type = SHA256; Return URL = SITE_URL/.netlify/functions/senangpay-return;
//      Callback URL = SITE_URL/.netlify/functions/senangpay-callback
const SP_BASE = () => (env("SENANGPAY_SANDBOX") === "true" ? "https://sandbox.senangpay.my" : "https://app.senangpay.my");
const spHmac = str => crypto.createHmac("sha256", env("SENANGPAY_SECRET_KEY")).update(str).digest("hex");
const spSafeEq = (a, b) => { a = String(a || "").toLowerCase(); b = String(b || "").toLowerCase();
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b)); };
const spFee = (sen, card) => Math.round(sen * parseFloat(env(card ? "SENANGPAY_CARD_FEE_PCT" : "SENANGPAY_FPX_FEE_PCT", card ? "2.5" : "1.5")) / 100);

async function spCreateBill(order, { name, description }) {
  checkEnv(["SENANGPAY_MERCHANT_ID", "SENANGPAY_SECRET_KEY"]);
  // senangPay hanya terima A-Z a-z 0-9 . , - _ dalam "detail" (underscore dipaparkan sebagai ruang)
  const detail = String((name ? name + " - " : "") + (description || "")).normalize("NFKD")
    .replace(/[^A-Za-z0-9.,\- ]/g, "").trim().replace(/\s+/g, "_").slice(0, 500) || "IQ_Pro_Digital";
  const amount = (order.total_sen / 100).toFixed(2), orderId = String(order.id);
  const p = new URLSearchParams({ detail, amount, order_id: orderId, hash: spHmac(env("SENANGPAY_SECRET_KEY") + detail + amount + orderId) });
  if (order.full_name) p.set("name", String(order.full_name).slice(0, 100));
  if (order.email) p.set("email", order.email);
  if (order.phone) p.set("phone", String(order.phone).replace(/[^\d+]/g, "").slice(0, 15));
  return { billCode: orderId, url: SP_BASE() + "/payment/" + encodeURIComponent(env("SENANGPAY_MERCHANT_ID")) + "?" + p, gateway: "senangpay" };
}
// Semak tandatangan data yang senangPay hantar ke Return URL / Callback URL
// hash = HMAC-SHA256(secret, secret + status_id + order_id + transaction_id + msg)
function spReturnOk(b) {
  if (!env("SENANGPAY_SECRET_KEY") || !b || !b.hash) return false;
  return spSafeEq(b.hash, spHmac(env("SENANGPAY_SECRET_KEY") + (b.status_id ?? "") + (b.order_id ?? "") + (b.transaction_id ?? "") + (b.msg ?? "")));
}
// Tanya terus senangPay (query_order_status) — digunakan oleh halaman bayaran jika callback lambat
async function spVerifyBill(orderId, order) {
  const mid = env("SENANGPAY_MERCHANT_ID"), sk = env("SENANGPAY_SECRET_KEY");
  if (!mid || !sk) return { status: "pending" };
  const url = SP_BASE() + "/apiv1/query_order_status?" + new URLSearchParams({ merchant_id: mid, order_id: String(orderId), hash: spHmac(mid + sk + orderId) });
  let r; try { r = await (await fetch(url)).json(); } catch { return { status: "pending" }; }
  const rows = Array.isArray(r && r.data) ? r.data : (r && r.data ? [r.data] : []);
  let failed = false;
  for (const d of rows) {
    const pi = d.payment_info || {}, st = String(pi.status || d.status || "").toLowerCase();
    if (st === "paid") {
      const g = d.order_detail && d.order_detail.grand_total;
      if (g != null && g !== "") {
        const sen = /\./.test(String(g)) ? Math.round(parseFloat(g) * 100) : parseInt(g, 10);
        if (sen !== Number(order.total_sen)) continue;          // jumlah tidak sepadan — jangan luluskan
      }
      const card = /card|kad|visa|master/i.test(pi.payment_mode || "");
      return { status: "paid", ref: pi.transaction_reference || d.transaction_reference || "SP", method: "senangPay (" + (card ? "kad" : (pi.payment_mode || "FPX")) + ")", fee_sen: spFee(order.total_sen, card) };
    }
    if (st === "failed") failed = true;
  }
  return { status: failed ? "failed" : "pending" };
}
// Proses data Return / Callback senangPay (sudah disemak tandatangan). Pulangkan order id.
async function spHandleReturn(b) {
  if (!spReturnOk(b)) return { ok: false };
  const o = isUuid(b.order_id) && await db.one("orders", "select=id,status,total_sen,bill_code,gateway&id=eq." + q(b.order_id));
  if (!o) return { ok: false };
  if (o.status === "pending") {
    if (String(b.status_id) === "1") {
      const v = await spVerifyBill(o.id, o).catch(() => ({ status: "pending" }));
      await markPaid(o.id, (v.status === "paid" && v.ref) || b.transaction_id || "SP", v.status === "paid" ? v.method : "senangPay (FPX / kad)",
        v.status === "paid" ? v.fee_sen : spFee(o.total_sen, false));
    } else if (String(b.status_id) === "0") {
      await db.update("orders", "id=eq." + q(o.id) + "&status=eq.pending", { status: "failed" });
    }
  }
  return { ok: true, id: o.id };
}

// ---------- Pilih gateway ----------
// PAYMENT_GATEWAY = "chip" | "senangpay" | "toyyibpay". Jika tidak ditetapkan, ikut kunci yang ada: CHIP → senangPay → ToyyibPay.
const GATEWAY = () => (env("PAYMENT_GATEWAY") || (env("CHIP_SECRET_KEY") ? "chip" : env("SENANGPAY_SECRET_KEY") ? "senangpay" : "toyyibpay")).toLowerCase().trim();
const createBill = (order, info) => { const g = GATEWAY();
  return g === "chip" ? chipCreateBill(order, info) : g === "senangpay" ? spCreateBill(order, info) : tpCreateBill(order, info); };
// Setiap pesanan disahkan mengikut gateway asalnya (walaupun gateway utama sudah ditukar)
const verifyBill = (billCode, order) => (order.gateway === "chip" ? chipVerifyBill(billCode, order)
  : order.gateway === "senangpay" ? spVerifyBill(order.id, order) : tpVerifyBill(billCode, order));

// ---------- Tandakan dibayar (sekali sahaja) + e-mel ----------
async function markPaid(orderId, ref, method, feeSen) {
  const rows = await db.update("orders", "id=eq." + q(orderId) + "&status=eq.pending",
    { status: "paid", payment_ref: ref || null, payment_method: method || null, paid_at: new Date().toISOString(),
      ...(feeSen != null ? { payment_fee_sen: feeSen } : {}) });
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
  const aff = isMember && o.user_id ? await db.one("affiliates", "select=code,full_name&user_id=eq." + q(o.user_id)).catch(() => null) : null;
  const affBox = aff && aff.code ? `<div style="background:#eefaf4;border:1px solid #bfe6d3;border-radius:12px;padding:14px 16px;margin:18px 0">
      <b style="font-size:15px">🎉 Selamat datang ke program affiliate IQ Pro Digital!</b><br>
      Kod referral anda: <b style="font-size:20px;letter-spacing:1px">${escH(aff.code)}</b><br>
      Pautan anda: <a href="${site}/index.html?ref=${encodeURIComponent(aff.code)}">${site.replace(/^https?:\/\//, "")}/index.html?ref=${escH(aff.code)}</a><br>
      <span style="font-size:13px;color:#555">Kongsi pautan ini — setiap pembelian melalui kod anda direkodkan sebagai komisen dalam dashboard affiliate. Admin akan mengesahkan akaun bank anda sebelum payout pertama.</span></div>` : "";
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:auto;color:#1d1640">
    <h2 style="margin:0 0 4px">Terima kasih, ${escH((o.full_name || "").split(" ")[0] || "pelanggan")}! <span style="color:#888;font-weight:normal;font-size:16px">· Thank you!</span></h2>
    <p style="color:#555;margin:0 0 18px">Bayaran untuk pesanan <b>${escH(o.order_no)}</b> telah diterima.<br><span style="color:#888;font-size:13px">Payment for order <b>${escH(o.order_no)}</b> has been received.</span></p>
    <table style="width:100%;border-collapse:collapse;font-size:14px">${items}
      ${o.discount_sen ? `<tr><td style="padding:8px 0">Diskaun / Discount${o.discount_code ? " (" + escH(o.discount_code) + ")" : ""}</td><td style="text-align:right">-${rm(o.discount_sen)}</td></tr>` : ""}
      <tr><td style="padding:10px 0;font-weight:bold">Jumlah dibayar / Amount paid</td><td style="text-align:right;font-weight:bold">${rm(o.total_sen)}</td></tr></table>
    ${keys}${affBox}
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

// Cipta pesanan yuran keahlian affiliate + bil payment gateway (CHIP / senangPay / ToyyibPay) → pulangkan URL bayaran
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
  await db.update("orders", "id=eq." + order.id, { bill_code: bill.billCode, gateway: bill.gateway });
  return bill.url;
}

// Bungkus handler: tangkap ralat dan pulangkan mesej yang kemas
const handler = fn => async event => {
  try { return await fn(event); }
  catch (e) { console.error(e); return fail(e.status && e.status < 500 ? e.message : (e.message || "Ralat pelayan. Sila cuba lagi."), e.status || 500); }
};

module.exports = { env, SITE_URL, json, fail, parseBody, checkEnv, sb, db, q, getUser, isAdmin, signedUrl, rm, cleanCode, isUuid, orderNo,
  priceNow, buildQuote, checkReferral, createBill, verifyBill, callbackHashOk, markPaid, sendReceipt, sendEmail, handler, TP_BASE, GATEWAY, spHandleReturn, startMembership, SUPABASE_URL, SERVICE_KEY };
