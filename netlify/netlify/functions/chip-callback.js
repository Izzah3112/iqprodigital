// POST /.netlify/functions/chip-callback — CHIP memaklumkan bayaran berjaya (success_callback, pelayan ke pelayan)
// Data callback TIDAK dipercayai: status disahkan semula terus dengan CHIP (GET /purchases/{id}/) menggunakan secret key.
const { handler, parseBody, db, q, isUuid, verifyBill, markPaid } = require("../lib/core");
const ok = (t = "OK") => ({ statusCode: 200, headers: { "content-type": "text/plain" }, body: t });

exports.handler = handler(async event => {
  const b = parseBody(event) || {};
  const pid = b.id, ref = b.reference;
  if (!pid || !isUuid(pid)) return ok("IGNORED");
  const o = (isUuid(ref) && await db.one("orders", "select=id,status,total_sen,bill_code,gateway&id=eq." + q(ref)))
    || await db.one("orders", "select=id,status,total_sen,bill_code,gateway&bill_code=eq." + q(pid));
  if (!o || o.status !== "pending" || o.bill_code !== pid) return ok();
  const v = await verifyBill(pid, { ...o, gateway: "chip" });
  if (v.status === "paid") await markPaid(o.id, v.ref, v.method, v.fee_sen);
  else if (v.status === "failed") await db.update("orders", "id=eq." + q(o.id) + "&status=eq.pending", { status: "failed" });
  return ok();
});
