// /.netlify/functions/senangpay-callback — senangPay maklumkan status bayaran (Callback URL, pelayan ke pelayan)
// Tandatangan (hash) disemak dahulu. senangPay perlukan jawapan "OK" (teks biasa).
const { handler, spHandleReturn } = require("../lib/core");

exports.handler = handler(async event => {
  const b = { ...(event.queryStringParameters || {}) };
  if (event.body) {
    const raw = event.isBase64Encoded ? Buffer.from(event.body, "base64").toString() : event.body;
    try { Object.assign(b, raw.trim().startsWith("{") ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw))); } catch {}
  }
  await spHandleReturn(b).catch(() => {});
  return { statusCode: 200, headers: { "content-type": "text/html" }, body: "OK" };
});
