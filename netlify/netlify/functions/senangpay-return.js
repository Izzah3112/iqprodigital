// GET /.netlify/functions/senangpay-return — senangPay menghantar pembeli ke sini selepas bayaran (Return URL)
// Semak tandatangan, kemas kini pesanan, kemudian hantar pembeli ke halaman status bayaran.
const { handler, spHandleReturn, isUuid } = require("../lib/core");
const go = loc => ({ statusCode: 302, headers: { location: loc, "cache-control": "no-store" }, body: "" });

exports.handler = handler(async event => {
  const b = { ...(event.queryStringParameters || {}) };
  if (event.httpMethod === "POST" && event.body) {
    const raw = event.isBase64Encoded ? Buffer.from(event.body, "base64").toString() : event.body;
    Object.assign(b, Object.fromEntries(new URLSearchParams(raw)));
  }
  const r = await spHandleReturn(b).catch(() => ({ ok: false }));
  const id = r.id || (isUuid(b.order_id) ? b.order_id : "");
  return go(id ? "/bayaran.html?order=" + id : "/akaun.html");
});
