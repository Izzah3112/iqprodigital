// GET /.netlify/functions/order-status?id=… — halaman bayaran.html menyemak status (dan sahkan terus jika callback lambat)
const { handler, json, fail, db, q, isUuid, verifyBill, markPaid } = require("../lib/core");

exports.handler = handler(async event => {
  const id = (event.queryStringParameters || {}).id;
  if (!isUuid(id)) return fail("Pesanan tidak dijumpai.", 404);
  let o = await db.one("orders", "select=id,order_no,status,total_sen,order_type,bill_code,gateway,created_at&id=eq." + q(id));
  if (!o) return fail("Pesanan tidak dijumpai.", 404);
  if (o.status === "pending" && o.bill_code) {
    const v = await verifyBill(o.bill_code, o).catch(() => ({ status: "pending" }));
    if (v.status === "paid") { await markPaid(o.id, v.ref, v.method, v.fee_sen); o.status = "paid"; }
    else if (v.status === "failed") { await db.update("orders", "id=eq." + q(o.id) + "&status=eq.pending", { status: "failed" }); o.status = "failed"; }
  }
  return json({ status: o.status, order_no: o.order_no, total_sen: o.total_sen, order_type: o.order_type });
});
