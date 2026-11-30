// POST /.netlify/functions/admin-order — tindakan admin: hantar semula e-mel, tanda dibayar, batal, refund
const { handler, json, fail, parseBody, getUser, isAdmin, db, q, isUuid, markPaid, sendReceipt } = require("../lib/core");

exports.handler = handler(async event => {
  const user = await getUser(event);
  if (!user || !(await isAdmin(user.id))) return fail("Akses admin sahaja.", 403);
  const { order, action } = parseBody(event);
  if (!isUuid(order)) return fail("Pesanan tidak dijumpai.", 404);
  const o = await db.one("orders", "select=id,status&id=eq." + q(order));
  if (!o) return fail("Pesanan tidak dijumpai.", 404);

  if (action === "resend") {
    if (o.status !== "paid") return fail("Hanya pesanan yang dibayar boleh dihantar e-mel.");
    const sent = await sendReceipt(o.id);
    return json({ ok: sent, message: sent ? "E-mel resit dihantar semula." : "E-mel tidak dihantar — semak RESEND_API_KEY dan MAIL_FROM." });
  }
  if (action === "mark_paid") {
    if (!["pending", "failed"].includes(o.status)) return fail("Pesanan ini tidak boleh ditanda dibayar.");
    if (o.status === "failed") await db.update("orders", "id=eq." + q(o.id), { status: "pending" });
    await markPaid(o.id, "MANUAL", "Bayaran manual");
    return json({ ok: true, message: "Pesanan ditandakan dibayar. Pelanggan kini boleh akses produk." });
  }
  if (action === "cancel") {
    if (!["pending", "failed"].includes(o.status)) return fail("Hanya pesanan belum dibayar boleh dibatalkan.");
    await db.update("orders", "id=eq." + q(o.id), { status: "cancelled" });
    return json({ ok: true, message: "Pesanan dibatalkan." });
  }
  if (action === "refund") {
    if (o.status !== "paid") return fail("Hanya pesanan yang dibayar boleh direfund.");
    await db.update("orders", "id=eq." + q(o.id), { status: "refunded" });
    return json({ ok: true, message: "Pesanan ditanda refund. Komisen & hak seller berkaitan dibatalkan, license dibatalkan. Pulangkan wang kepada pelanggan secara manual." });
  }
  return fail("Tindakan tidak dikenali.");
});
