// IQ Pro Digital — e-mel alu-aluan & status pendaftaran (dihantar sekali sahaja setiap jenis)
// Rekod "sudah dihantar" disimpan dalam profiles.emails_sent (jsonb) — lihat supabase/07-kemaskini.sql §13.
const { db, q, sendEmail, SITE_URL, env } = require("./core");

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const first = n => String(n || "").trim().split(/\s+/)[0] || "";

function layout({ title, hello, body, button, buttonUrl, foot }) {
  const site = SITE_URL();
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:auto;color:#1d1640;background:#ffffff">
    <div style="background:linear-gradient(135deg,#2a1d6e,#5a3fd8);border-radius:14px 14px 0 0;padding:20px 24px">
      <img src="${site}/img/logo-full.png" alt="IQ Pro Digital" style="height:34px;display:block">
    </div>
    <div style="border:1px solid #ece8f8;border-top:0;border-radius:0 0 14px 14px;padding:24px">
      <h2 style="margin:0 0 12px;color:#1d1640">${title}</h2>
      <p style="margin:0 0 12px">${hello}</p>
      ${body}
      ${button ? `<p style="margin:22px 0"><a href="${buttonUrl}" style="background:#5a3fd8;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;display:inline-block;font-weight:bold">${button}</a></p>` : ""}
      ${foot ? `<p style="font-size:13px;color:#555;background:#f6f3ff;border-radius:10px;padding:10px 14px">${foot}</p>` : ""}
      <hr style="border:0;border-top:1px solid #eee;margin:20px 0">
      <p style="font-size:12px;color:#888;margin:0">E-mel ini dihantar secara automatik oleh IQ Pro Digital · <a href="${site}" style="color:#888">${site.replace(/^https?:\/\//, "")}</a></p>
    </div></div>`;
}

// Tanda sekali sahaja. Pulangkan true jika jenis ini BELUM pernah dihantar (dan kini ditanda).
async function claim(userId, kind) {
  const p = await db.one("profiles", "select=id,emails_sent&id=eq." + q(userId));
  if (!p) return false;
  const sent = p.emails_sent || {};
  if (sent[kind]) return false;
  await db.update("profiles", "id=eq." + q(userId), { emails_sent: { ...sent, [kind]: new Date().toISOString() } });
  return true;
}
async function unclaim(userId, kind) {
  const p = await db.one("profiles", "select=emails_sent&id=eq." + q(userId));
  if (!p) return;
  const sent = { ...(p.emails_sent || {}) }; delete sent[kind];
  await db.update("profiles", "id=eq." + q(userId), { emails_sent: sent });
}
async function once(userId, kind, fn) {
  if (!(await claim(userId, kind))) return { sent: false, already: true };
  try { const ok = await fn(); if (!ok) await unclaim(userId, kind); return { sent: !!ok }; }
  catch (e) { await unclaim(userId, kind); throw e; }
}

// 1) Pelanggan: selamat datang (selepas e-mel disahkan)
async function welcomeCustomer(user) {
  if (!user.email_confirmed_at && !user.confirmed_at) return { sent: false, reason: "unconfirmed" };
  // akaun lama (didaftar sebelum ciri ini wujud) → tanda sahaja, tidak dihantar
  if (user.created_at && Date.now() - new Date(user.created_at) > 14 * 864e5) { await claim(user.id, "welcome"); return { sent: false, reason: "old_account" }; }
  const p = (await db.one("profiles", "select=full_name&id=eq." + q(user.id))) || {};
  const site = SITE_URL();
  return once(user.id, "welcome", () => sendEmail({
    to: user.email, subject: "Selamat datang ke IQ Pro Digital 🎉",
    html: layout({
      title: "Pendaftaran berjaya!", hello: `Salam ${esc(first(p.full_name) || "dan hai")},`,
      body: `<p style="margin:0 0 10px">Terima kasih kerana mendaftar. Akaun anda (<b>${esc(user.email)}</b>) kini aktif.</p>
        <ul style="margin:0;padding-left:20px;line-height:1.7"><li>Beli bahan digital & muat turun di <b>Akaun saya</b></li><li>Semua pembelian, resit & license key disimpan dalam akaun anda</li><li>Lupa kata laluan? Guna pautan <b>Lupa kata laluan</b> di halaman log masuk</li></ul>`,
      button: "Mula membeli-belah", buttonUrl: site + "/index.html",
      foot: `💡 Mahu jana pendapatan? Daftar sebagai <a href="${site}/affiliate.html">affiliate</a> atau jual bahan anda sendiri sebagai <a href="${site}/seller.html">seller</a>.`,
    }),
  }));
}

// 2) Seller: permohonan diterima (+ makluman kepada admin)
async function sellerApplied(userId) {
  const s = await db.one("sellers", "select=id,store_name,full_name,email,status,seller_type&user_id=eq." + q(userId));
  if (!s || s.status !== "pending") return { sent: false };
  const site = SITE_URL();
  const r = await once(userId, "seller_applied", () => sendEmail({
    to: s.email, subject: "Permohonan seller diterima — " + s.store_name,
    html: layout({
      title: "Permohonan seller diterima ✅", hello: `Salam ${esc(first(s.full_name))},`,
      body: `<p style="margin:0 0 10px">Terima kasih! Permohonan untuk kedai <b>${esc(s.store_name)}</b> telah kami terima dan sedang disemak oleh admin (biasanya 1–2 hari bekerja).</p>
        <p style="margin:0 0 6px"><b>Apa seterusnya?</b></p>
        <ol style="margin:0;padding-left:20px;line-height:1.7"><li>Sahkan e-mel anda (jika belum) melalui pautan pengesahan yang dihantar berasingan.</li><li>Admin menyemak dokumen & akaun bank anda.</li><li>Jika ada dokumen yang tidak lengkap, anda akan menerima e-mel dan boleh membetulkannya di halaman seller.</li><li>Selepas diluluskan, anda terus boleh memuat naik produk.</li></ol>`,
      button: "Semak status permohonan", buttonUrl: site + "/seller.html",
    }),
  }));
  if (r.sent && env("ADMIN_EMAIL")) {
    sendEmail({ to: env("ADMIN_EMAIL"), subject: "🏪 Permohonan seller baru — " + s.store_name,
      html: `<p><b>${esc(s.full_name)}</b> (${esc(s.email)}) memohon menjadi seller: <b>${esc(s.store_name)}</b> · ${esc(s.seller_type)}.</p><p><a href="${site}/admin.html">Buka panel admin untuk semak</a></p>` })
      .catch(e => console.error("E-mel admin gagal:", e.message));
  }
  return r;
}

// 3) Seller: diluluskan
async function sellerApproved(sellerId) {
  const s = await db.one("sellers", "select=id,user_id,store_name,full_name,email,status,seller_code,store_slug&id=eq." + q(sellerId));
  if (!s || s.status !== "active") return { sent: false };
  const site = SITE_URL();
  return once(s.user_id, "seller_approved", () => sendEmail({
    to: s.email, subject: "Tahniah! " + s.store_name + " telah diluluskan sebagai seller 🎉",
    html: layout({
      title: "Kedai anda telah diluluskan! 🎉", hello: `Salam ${esc(first(s.full_name))},`,
      body: `<p style="margin:0 0 10px">Tahniah! Permohonan seller untuk <b>${esc(s.store_name)}</b> telah diluluskan.</p>
        <div style="background:#f4f1ff;border-radius:10px;padding:12px 14px;margin:0 0 12px">ID seller anda: <b style="font-size:18px;letter-spacing:1px">${esc(s.seller_code || "—")}</b>${s.store_slug ? `<br>Halaman kedai: <a href="${site}/kedai.html?s=${encodeURIComponent(s.store_slug)}">${site.replace(/^https?:\/\//, "")}/kedai.html?s=${esc(s.store_slug)}</a>` : ""}</div>
        <p style="margin:0 0 6px"><b>Langkah seterusnya:</b></p>
        <ol style="margin:0;padding-left:20px;line-height:1.7"><li>Log masuk ke dashboard seller.</li><li>Muat naik produk pertama anda — setiap produk disemak admin sebelum dipaparkan.</li><li>Kongsi kod / pautan kedai anda untuk mula menjual.</li></ol>`,
      button: "Buka dashboard seller", buttonUrl: site + "/seller.html",
      foot: "⚠️ Pastikan semua bahan yang dijual adalah hak milik anda sendiri atau anda mempunyai lesen untuk menjualnya (Akta Hak Cipta 1987).",
    }),
  }));
}

module.exports = { layout, welcomeCustomer, sellerApplied, sellerApproved };
