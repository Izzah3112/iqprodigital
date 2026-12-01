// POST /.netlify/functions/affiliate-notify { affiliate_id } — admin sahaja
// Hantar e-mel kepada affiliate tentang maklum balas terkini admin (dokumen tidak lengkap / permohonan ditolak).
const { handler, json, fail, parseBody, getUser, isAdmin, db, q, sendEmail, SITE_URL } = require("../lib/core");

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

exports.handler = handler(async event => {
  if (event.httpMethod !== "POST") return fail("Kaedah tidak dibenarkan.", 405);
  const user = await getUser(event);
  if (!user || !(await isAdmin(user.id))) return fail("Akses admin sahaja.", 403);
  const { affiliate_id } = parseBody(event);
  const a = await db.one("affiliates", "select=full_name,email,status,feedback&id=eq." + q(affiliate_id));
  if (!a) return fail("Affiliate tidak ditemui.", 404);
  const fb = (a.feedback || []).filter(f => f.by === "admin").pop();
  if (!fb) return fail("Tiada maklum balas untuk dihantar.");
  const reject = fb.kind === "reject";
  const items = (fb.items || []).map(i => `<li style="margin:4px 0">${esc(i)}</li>`).join("");
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1b1640">
    <h2 style="color:#5b3fd1;margin:0 0 12px">IQ Pro Digital</h2>
    <p>Salam ${esc(a.full_name)},</p>
    <p>${reject ? "Maaf, permohonan affiliate anda <b>tidak diluluskan</b> buat masa ini." : "Admin telah menyemak pendaftaran affiliate anda. <b>Ada dokumen yang perlu dilengkapkan</b> sebelum akaun bank anda boleh disahkan."}</p>
    ${items ? `<p style="margin:14px 0 4px"><b>Perkara yang perlu dibetulkan:</b></p><ul style="margin:0;padding-left:20px">${items}</ul>` : ""}
    ${fb.message ? `<p style="margin:14px 0 4px"><b>Mesej daripada admin:</b></p><div style="background:#f4efff;border-radius:10px;padding:12px 14px">${esc(fb.message)}</div>` : ""}
    <p style="margin:18px 0">${reject ? "Anda boleh mendaftar semula dengan maklumat yang betul." : "Sila log masuk dan hantar semula maklumat bank serta penyata yang betul."}</p>
    <p><a href="${SITE_URL()}/affiliate.html" style="background:#5b3fd1;color:#fff;padding:11px 18px;border-radius:10px;text-decoration:none;display:inline-block">Buka halaman affiliate</a></p>
    <p style="color:#777;font-size:12px;margin-top:24px">E-mel ini dihantar secara automatik oleh IQ Pro Digital.</p></div>`;
  const sent = await sendEmail({ to: a.email, subject: reject ? "Permohonan affiliate IQ Pro Digital tidak diluluskan" : "Tindakan diperlukan: lengkapkan dokumen affiliate IQ Pro Digital", html });
  return json({ ok: true, sent });
});
