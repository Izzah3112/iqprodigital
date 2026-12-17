// POST /.netlify/functions/complaint-notify { id } atau { ref_no }
// Maklumkan seller melalui e-mel bila aduan pelanggan dirujuk kepadanya (oleh admin atau secara automatik).
// Boleh dipanggil oleh admin atau pelanggan yang membuat aduan; e-mel dihantar sekali sahaja bagi setiap rujukan.
const { handler, json, fail, parseBody, getUser, isAdmin, db, q, sendEmail, SITE_URL } = require("../lib/core");

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dt = d => new Date(d).toLocaleString("ms-MY", { timeZone: "Asia/Kuala_Lumpur", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

exports.handler = handler(async event => {
  if (event.httpMethod !== "POST") return fail("Kaedah tidak dibenarkan.", 405);
  const user = await getUser(event);
  if (!user) return fail("Sila log masuk dahulu.", 401);
  const { id, ref_no } = parseBody(event);
  const sel = "select=id,ref_no,user_id,seller_id,product_title,type,status,referred_at,due_at,seller_notified_at";
  const c = id ? await db.one("complaints", sel + "&id=eq." + q(id)) : ref_no ? await db.one("complaints", sel + "&ref_no=eq." + q(ref_no)) : null;
  if (!c) return fail("Aduan tidak ditemui.", 404);
  if (c.user_id !== user.id && !(await isAdmin(user.id))) return fail("Akses tidak dibenarkan.", 403);
  if (c.status !== "referred" || !c.referred_at || !c.seller_id) return json({ ok: true, sent: false, reason: "not_referred" });
  if (c.seller_notified_at && new Date(c.seller_notified_at) >= new Date(c.referred_at)) return json({ ok: true, sent: false, reason: "already_sent" });

  const s = await db.one("sellers", "select=user_id,full_name,store_name,email&id=eq." + q(c.seller_id));
  if (!s) return fail("Seller tidak ditemui.", 404);
  if (!s.email) { const p = await db.one("profiles", "select=email&id=eq." + q(s.user_id)); s.email = p && p.email; }
  if (!s.email) return json({ ok: true, sent: false, reason: "no_email" });
  const first = await db.one("complaint_messages", "select=body&complaint_id=eq." + q(c.id) + "&author_role=eq.customer&order=created_at.asc");
  const TYPES = { file: "Fail tidak boleh dimuat turun / dibuka", license: "License key tidak berfungsi", content: "Kandungan tidak seperti diterangkan", access: "Tidak dapat akses produk", other: "Lain-lain" };

  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1b1640">
    <h2 style="color:#5b3fd1;margin:0 0 12px">IQ Pro Digital</h2>
    <p>Salam ${esc(s.full_name || s.store_name)},</p>
    <p>Seorang pelanggan telah membuat <b>aduan</b> tentang produk kedai anda <b>${esc(s.store_name)}</b>. Sila semak dan balas aduan ini.</p>
    <table style="width:100%;border-collapse:collapse;font-size:14px;margin:10px 0">
      <tr><td style="padding:6px 0;color:#666;width:140px">No. aduan</td><td style="padding:6px 0"><b>${esc(c.ref_no)}</b></td></tr>
      <tr><td style="padding:6px 0;color:#666">Produk</td><td style="padding:6px 0">${esc(c.product_title)}</td></tr>
      <tr><td style="padding:6px 0;color:#666">Jenis masalah</td><td style="padding:6px 0">${esc(TYPES[c.type] || c.type)}</td></tr>
      ${c.due_at ? `<tr><td style="padding:6px 0;color:#666">Balas sebelum</td><td style="padding:6px 0;color:#b3285e"><b>${esc(dt(c.due_at))}</b></td></tr>` : ""}
    </table>
    ${first ? `<p style="margin:14px 0 4px"><b>Aduan pelanggan:</b></p><div style="background:#f4efff;border-radius:10px;padding:12px 14px;white-space:pre-wrap">${esc(String(first.body).slice(0, 800))}</div>` : ""}
    <p style="margin:18px 0">Balas melalui tab <b>💬 Aduan</b> di halaman seller. Pelanggan dan admin akan nampak balasan anda.</p>
    <p><a href="${SITE_URL()}/seller.html" style="background:#5b3fd1;color:#fff;padding:11px 18px;border-radius:10px;text-decoration:none;display:inline-block">Buka aduan</a></p>
    <p style="color:#777;font-size:12px;margin-top:24px">E-mel ini dihantar secara automatik oleh IQ Pro Digital.</p></div>`;
  const sent = await sendEmail({ to: s.email, subject: "Aduan pelanggan " + c.ref_no + " — sila balas dalam 2 hari bekerja", html });
  if (sent) await db.update("complaints", "id=eq." + q(c.id), { seller_notified_at: new Date().toISOString() });
  return json({ ok: true, sent: !!sent });
});
