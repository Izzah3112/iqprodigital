// POST /.netlify/functions/welcome-email
//   { kind: "customer" }                      → e-mel "Pendaftaran berjaya" (pengguna sendiri, selepas e-mel disahkan)
//   { kind: "seller_applied" }                → e-mel "Permohonan seller diterima" (pengguna sendiri)
//   { kind: "seller_approved", seller_id }    → e-mel "Kedai diluluskan" (admin sahaja)
// Setiap jenis dihantar SEKALI sahaja kepada setiap pengguna.
const { handler, json, fail, parseBody, getUser, isAdmin } = require("../lib/core");
const { welcomeCustomer, sellerApplied, sellerApproved } = require("../lib/emails");

exports.handler = handler(async event => {
  if (event.httpMethod !== "POST") return fail("Kaedah tidak dibenarkan.", 405);
  const user = await getUser(event);
  if (!user) return fail("Sila log masuk dahulu.", 401);
  const { kind, seller_id } = parseBody(event);
  if (kind === "customer") return json(await welcomeCustomer(user));
  if (kind === "seller_applied") return json(await sellerApplied(user.id));
  if (kind === "seller_approved") {
    if (!(await isAdmin(user.id))) return fail("Akses admin sahaja.", 403);
    return json(await sellerApproved(seller_id));
  }
  return fail("Jenis e-mel tidak dikenali.");
});
