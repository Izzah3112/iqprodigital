// Fungsi berjadual (jadual dalam netlify.toml: setiap hari 12:15 pagi waktu Malaysia):
// matangkan komisen affiliate & hak seller, sediakan senarai payout affiliate pada tarikh payout.
const { db } = require("../lib/core");

exports.handler = async () => {
  try {
    const aff = await db.rpc("aff_daily");
    const seller = await db.rpc("seller_mature");
    console.log("Tugas harian:", JSON.stringify({ aff, seller_matured: seller }));
    return { statusCode: 200, body: "OK" };
  } catch (e) { console.error("Tugas harian gagal:", e.message); return { statusCode: 500, body: e.message }; }
};
