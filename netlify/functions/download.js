// POST /.netlify/functions/download — pautan muat turun sementara (10 minit) untuk produk yang dimiliki
const { handler, json, fail, parseBody, getUser, db, q, isUuid, signedUrl } = require("../lib/core");

exports.handler = handler(async event => {
  const user = await getUser(event);
  if (!user) return fail("Sila log masuk dahulu.", 401);
  const { product } = parseBody(event);
  if (!isUuid(product)) return fail("Produk tidak dijumpai.", 404);
  const p = await db.one("products", "select=id,title,file_path,file_name&id=eq." + q(product));
  if (!p || !p.file_path) return fail("Produk ini tiada fail untuk dimuat turun.", 404);
  const allowed = await db.rpc("user_can_download", { p_user: user.id, p_product: p.id });
  if (!allowed) return fail("Anda belum memiliki produk ini.", 403);
  return json({ url: await signedUrl("product-files", p.file_path, 600, p.file_name || undefined) });
});
