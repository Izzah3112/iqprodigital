// POST /.netlify/functions/toyyibpay-callback — ToyyibPay memaklumkan status bayaran (pelayan ke pelayan)
const { handler, parseBody, db, q, isUuid, verifyBill, callbackHashOk, markPaid } = require("../lib/core");
const ok = (t = "OK") => ({ statusCode: 200, headers: { "content-type": "text/plain" }, body: t });

exports.handler = handler(async event => {
  const b = { ...(event.queryStringParameters || {}), ...parseBody(event) };
  if (!callbackHashOk(b)) { console.warn("Callback hash tidak sah", b.billcode); return ok("IGNORED"); }
  const id = b.order_id, bill = b.billcode;
  const o = isUuid(id) ? await db.one("orders", "select=id,status,total_sen,bill_code,gateway&id=eq." + q(id))
    : bill ? await db.one("orders", "select=id,status,total_sen,bill_code,gateway&bill_code=eq." + q(bill)) : null;
  if (!o || o.status !== "pending" || !o.bill_code) return ok();
  // Sahkan terus dengan ToyyibPay — jangan bergantung pada data callback sahaja
  const v = await verifyBill(o.bill_code, o);
  if (v.status === "paid") await markPaid(o.id, v.ref || b.refno, v.method, v.fee_sen);
  else if (v.status === "failed") await db.update("orders", "id=eq." + q(o.id) + "&status=eq.pending", { status: "failed" });
  return ok();
});
