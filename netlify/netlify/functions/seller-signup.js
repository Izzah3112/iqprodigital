// POST /.netlify/functions/seller-signup — daftar seller sekali jalan (tanpa akaun terdahulu)
//   { step: "start", email, password, full_name, phone, files: [{ type, name, mime, size }] }
//     → cipta akaun log masuk (Supabase hantar e-mel pengesahan) + pautan muat naik bertandatangan untuk setiap dokumen
//   pelayar muat naik dokumen terus ke Supabase Storage (bucket peribadi seller-docs)
//   { step: "finish", ticket, ...maklumat borang } → hantar permohonan seller (status pending, admin semak seperti biasa)
const crypto = require("crypto");
const { handler, json, fail, parseBody, checkEnv, db, env, SITE_URL, SUPABASE_URL, SERVICE_KEY } = require("../lib/core");

const MAX = 5 * 1024 * 1024, OK_MIME = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/;
const sign = data => crypto.createHmac("sha256", SERVICE_KEY()).update(data).digest("base64url");
const makeTicket = obj => { const d = Buffer.from(JSON.stringify(obj)).toString("base64url"); return d + "." + sign(d); };
function readTicket(t) {
  const [d, sig] = String(t || "").split(".");
  if (!d || !sig || sign(d) !== sig) return null;
  const o = JSON.parse(Buffer.from(d, "base64url").toString("utf8"));
  return o.exp > Date.now() ? o : null;
}
const safeName = n => String(n || "fail").toLowerCase().replace(/[^a-z0-9.]+/g, "-").replace(/^-+|-+$/g, "").slice(-60) || "fail";

exports.handler = handler(async event => {
  if (event.httpMethod !== "POST") return fail("Kaedah tidak dibenarkan.", 405);
  checkEnv(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]);
  const b = parseBody(event);

  if (b.step === "start") {
    const email = String(b.email || "").trim().toLowerCase(), password = String(b.password || "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail("E-mel tidak sah.");
    if (password.length < 8) return fail("Kata laluan minimum 8 aksara.");
    const files = Array.isArray(b.files) ? b.files.slice(0, 12) : [];
    if (!files.some(f => f.type === "ic") || !files.some(f => f.type === "bank")) return fail("Sila muat naik salinan IC dan penyata bank.");
    for (const f of files) {
      if (!["ic", "bank", "ssm", "other"].includes(f.type)) return fail("Jenis dokumen tidak sah.");
      if (!(f.size > 0) || f.size > MAX) return fail((f.name || "Fail") + " terlalu besar (maksimum 5MB).");
      if (!OK_MIME.test(f.mime || "")) return fail((f.name || "Fail") + ": hanya JPG, PNG atau PDF.");
    }
    // akaun log masuk
    const res = await fetch(SUPABASE_URL() + "/auth/v1/signup?redirect_to=" + encodeURIComponent(SITE_URL() + "/akaun.html?next=seller"), {
      method: "POST", headers: { apikey: env("SUPABASE_ANON_KEY") || SERVICE_KEY(), "content-type": "application/json" },
      body: JSON.stringify({ email, password, data: { full_name: String(b.full_name || "").trim(), phone: String(b.phone || "").trim() } }),
    });
    const su = await res.json().catch(() => ({}));
    const exists = "E-mel ini sudah mempunyai akaun. Sila log masuk — borang seller akan dipaparkan selepas log masuk.";
    if (!res.ok) {
      const m = su.msg || su.error_description || su.message || "";
      if (/registered|exists/i.test(m)) return fail(exists, 409);
      if (/rate|seconds/i.test(m)) return fail("Terlalu banyak cubaan. Tunggu sebentar dan cuba lagi.", 429);
      return fail(m || "Tidak dapat mencipta akaun.");
    }
    const user = su.user || su;
    if (!user || !user.id || (Array.isArray(user.identities) && !user.identities.length)) return fail(exists, 409);
    // pautan muat naik bertandatangan (sah 2 jam)
    const t = Date.now(), uploads = [];
    for (const [i, f] of files.entries()) {
      const path = "sellers/" + user.id + "/docs/" + (t + i) + "-" + f.type + "-" + safeName(f.name);
      const r = await fetch(SUPABASE_URL() + "/storage/v1/object/upload/sign/seller-docs/" + path.split("/").map(encodeURIComponent).join("/"), {
        method: "POST", headers: { apikey: SERVICE_KEY(), authorization: "Bearer " + SERVICE_KEY(), "content-type": "application/json" }, body: "{}",
      });
      const j = await r.json().catch(() => ({}));
      const token = j.url && new URL(j.url, "http://x").searchParams.get("token");
      if (!r.ok || !token) return fail("Akaun dicipta tetapi pautan muat naik gagal disediakan. Sahkan e-mel anda, log masuk, dan hantar permohonan seller di sana.", 502);
      uploads.push({ i, type: f.type, name: safeName(f.name), path, token });
    }
    return json({ ok: true, email, confirm: !su.access_token, uploads,
      ticket: makeTicket({ uid: user.id, email, paths: uploads.map(u => u.path), exp: Date.now() + 2 * 3600e3 }) });
  }

  if (b.step === "finish") {
    const tk = readTicket(b.ticket);
    if (!tk) return fail("Sesi pendaftaran tamat. Sahkan e-mel anda, log masuk, dan hantar permohonan seller di sana.", 400);
    const docs = (Array.isArray(b.documents) ? b.documents : []).filter(d => tk.paths.includes(d.path));
    await db.rpc("seller_apply_for", {
      p_user: tk.uid, store_name: b.store_name, seller_type: b.seller_type, full_name: b.full_name, id_no: b.id_no, phone: b.phone, address: b.address,
      bank_name: b.bank_name, bank_account_name: b.bank_account_name, bank_account_no: b.bank_account_no, declarations: b.declarations,
      signature: b.signature, about: b.about || null, ssm_no: b.ssm_no || null, documents: docs,
    });
    await require("../lib/emails").sellerApplied(tk.uid).catch(e => console.error("E-mel permohonan seller gagal:", e.message));
    return json({ ok: true, email: tk.email });
  }
  return fail("Langkah tidak dikenali.");
});
