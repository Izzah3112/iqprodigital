// POST /.netlify/functions/download — pautan muat turun sementara (10 minit) untuk produk yang dimiliki
// body: { product: uuid, file?: 0..4 }  — 0 = fail utama, 1..4 = fail tambahan (bundle)
const { handler, json, fail, parseBody, getUser, db, q, isUuid, signedUrl } = require("../lib/core");

exports.handler = handler(async event => {
  const user = await getUser(event);
  if (!user) return fail("Sila log masuk dahulu.", 401);
  const { product, file } = parseBody(event);
  if (!isUuid(product)) return fail("Produk tidak dijumpai.", 404);
  const idx = Number.isInteger(file) ? file : parseInt(file || "0", 10) || 0;
  if (idx < 0 || idx > 4) return fail("Fail tidak dijumpai.", 404);
  const p = await db.one("products", "select=id,title,file_path,file_name,extra_files&id=eq." + q(product));
  if (!p || !p.file_path) return fail("Produk ini tiada fail untuk dimuat turun.", 404);
  const allowed = await db.rpc("user_can_download", { p_user: user.id, p_product: p.id });
  if (!allowed) return fail("Anda belum memiliki produk ini.", 403);
  if (idx === 0) return json({ url: await signedUrl("product-files", p.file_path, 600, p.file_name || undefined) });
  const extra = (Array.isArray(p.extra_files) ? p.extra_files : [])[idx - 1];
  if (!extra || !extra.path) return fail("Fail tidak dijumpai.", 404);
  return json({ url: await signedUrl("product-files", extra.path, 600, extra.name || undefined) });
});
