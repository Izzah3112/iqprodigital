// POST /.netlify/functions/affiliate-signup — daftar affiliate sekali jalan (tanpa akaun terdahulu)
// 1) cipta akaun log masuk (Supabase hantar e-mel pengesahan)  2) simpan penyata bank (bucket peribadi)
// 3) daftar affiliate + jana kod referral  4) cipta bil yuran keahlian → pulangkan URL ToyyibPay
const { handler, json, fail, parseBody, checkEnv, db, env, SITE_URL, startMembership, SUPABASE_URL, SERVICE_KEY } = require("../lib/core");

const MAX_DOC = 4 * 1024 * 1024;
const TYPES = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };

exports.handler = handler(async event => {
  if (event.httpMethod !== "POST") return fail("Kaedah tidak dibenarkan.", 405);
  checkEnv(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]);
  const b = parseBody(event);
  const email = String(b.email || "").trim().toLowerCase(), password = String(b.password || "");
  // ---- semak semua dahulu supaya akaun tidak dicipta separuh jalan ----
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail("E-mel tidak sah.");
  if (password.length < 8) return fail("Kata laluan minimum 8 aksara.");
  if (!b.agree) return fail("Sila bersetuju dengan terma program affiliate.");
  if (String(b.full_name || "").trim().length < 3) return fail("Nama penuh diperlukan.");
  if (String(b.phone || "").replace(/\D/g, "").length < 9) return fail("Nombor telefon tidak lengkap.");
  if (!b.bank_name || String(b.bank_account_name || "").trim().length < 3) return fail("Lengkapkan maklumat bank.");
  if (String(b.bank_account_no || "").replace(/\D/g, "").length < 8) return fail("Nombor akaun bank tidak lengkap.");
  const doc = b.doc || {}, ext = TYPES[doc.type];
  if (!ext || !doc.data) return fail("Sila muat naik penyata bank (PDF, JPG atau PNG).");
  const bytes = Buffer.from(String(doc.data), "base64");
  if (!bytes.length || bytes.length > MAX_DOC) return fail("Fail penyata terlalu besar (maksimum 4MB).");

  // ---- 1. akaun log masuk ----
  const anon = env("SUPABASE_ANON_KEY") || SERVICE_KEY();
  const res = await fetch(SUPABASE_URL() + "/auth/v1/signup?redirect_to=" + encodeURIComponent(SITE_URL() + "/akaun.html?next=affiliate"), {
    method: "POST", headers: { apikey: anon, "content-type": "application/json" },
    body: JSON.stringify({ email, password, data: { full_name: String(b.full_name).trim(), phone: String(b.phone).trim() } }),
  });
  const su = await res.json().catch(() => ({}));
  if (!res.ok) {
    const m = su.msg || su.error_description || su.message || "";
    if (/registered|exists/i.test(m)) return fail("E-mel ini sudah mempunyai akaun. Sila log masuk — borang affiliate akan dipaparkan selepas log masuk.", 409);
    if (/rate|seconds/i.test(m)) return fail("Terlalu banyak cubaan. Tunggu sebentar dan cuba lagi.", 429);
    return fail(m || "Tidak dapat mencipta akaun.");
  }
  const user = su.user || su;
  if (!user || !user.id || (Array.isArray(user.identities) && !user.identities.length))
    return fail("E-mel ini sudah mempunyai akaun. Sila log masuk — borang affiliate akan dipaparkan selepas log masuk.", 409);

  // ---- 2. penyata bank ----
  const path = "affiliates/" + user.id + "/bank/" + Date.now() + "-penyata." + ext;
  const up = await fetch(SUPABASE_URL() + "/storage/v1/object/seller-docs/" + path, {
    method: "POST", headers: { apikey: SERVICE_KEY(), authorization: "Bearer " + SERVICE_KEY(), "content-type": doc.type, "x-upsert": "false" }, body: bytes,
  });
  if (!up.ok) return fail("Akaun dicipta tetapi penyata gagal disimpan. Sahkan e-mel anda, log masuk, dan lengkapkan pendaftaran affiliate di sana.", 502);

  // ---- 3. affiliate + kod referral ----
  await db.rpc("affiliate_join_for", { p_user: user.id, p_full_name: b.full_name, p_phone: b.phone, p_channel: b.promo_channel || "",
    p_bank_name: b.bank_name, p_bank_account_name: b.bank_account_name, p_bank_account_no: b.bank_account_no, p_bank_doc: path });
  // affiliate yang mendaftar melalui pautan jemputan affiliate lain (?ref=KOD) → rekod penjemput
  if (b.ref) await db.rpc("iq_set_inviter", { p_user: user.id, p_code: String(b.ref).slice(0, 20) }).catch(e => console.error("Rekod penjemput gagal:", e.message));

  // ---- 4. bil yuran keahlian ----
  const redirect = await startMembership({ id: user.id, email });
  return json({ ok: true, redirect, email, confirm: !su.access_token });
});
