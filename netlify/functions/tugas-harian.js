// Fungsi berjadual (jadual dalam netlify.toml: setiap hari 12:15 pagi waktu Malaysia):
// matangkan komisen affiliate & hak seller, sediakan senarai payout affiliate pada tarikh payout.
const { db, sendEmail, env, SITE_URL } = require("../lib/core");

exports.handler = async () => {
  try {
    const aff = await db.rpc("aff_daily");
    const seller = await db.rpc("seller_mature");
    // Seller tidak aktif 6 bulan (tiada jualan & tiada log masuk) → maklumkan admin sekali sahaja bagi setiap seller
    let inactive = [];
    try { inactive = (await db.rpc("seller_inactive_scan")) || []; } catch (e) { console.error("Imbasan seller tidak aktif gagal:", e.message); }
    if (inactive.length && env("ADMIN_EMAIL")) {
      const esc = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
      const d = x => x ? new Date(x).toLocaleDateString("ms-MY", { timeZone: "Asia/Kuala_Lumpur", day: "numeric", month: "short", year: "numeric" }) : "—";
      await sendEmail({ to: env("ADMIN_EMAIL"), subject: "🔴 " + inactive.length + " seller tidak aktif 6 bulan — IQ Pro Digital",
        html: `<p>Seller berikut tiada jualan <b>dan</b> tiada log masuk selama 6 bulan berturut-turut:</p><ul>${inactive.map(s =>
          `<li><b>${esc(s.store_name)}</b>${s.code ? " (" + esc(s.code) + ")" : ""} — ${esc(s.owner)} · ${esc(s.email)} · aktiviti terakhir ${d(s.last_activity)}</li>`).join("")}</ul>
          <p>Semak dan ambil tindakan di <a href="${SITE_URL()}/admin.html">Panel admin → Aktiviti ahli</a>.</p>` }).catch(e => console.error("E-mel admin gagal:", e.message));
    }
    console.log("Tugas harian:", JSON.stringify({ aff, seller_matured: seller, seller_inactive_new: inactive.length }));
    return { statusCode: 200, body: "OK" };
  } catch (e) { console.error("Tugas harian gagal:", e.message); return { statusCode: 500, body: e.message }; }
};
