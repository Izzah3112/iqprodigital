// POST /.netlify/functions/create-order — cipta pesanan (pending) + bil payment gateway (CHIP / senangPay / ToyyibPay), pulangkan pautan bayaran
const { handler, json, fail, parseBody, getUser, buildQuote, db, orderNo, createBill, markPaid } = require("../lib/core");

exports.handler = handler(async event => {
  if (event.httpMethod !== "POST") return fail("Kaedah tidak dibenarkan.", 405);
  const user = await getUser(event);
  if (!user) return fail("Sila log masuk dahulu.", 401);
  const body = parseBody(event);
  const fullName = String(body.full_name || "").trim().slice(0, 100);
  const phone = String(body.phone || "").replace(/[^\d+]/g, "").slice(0, 15);
  if (fullName.length < 2) return fail("Sila isi nama penuh.");
  if (phone.replace(/\D/g, "").length < 9) return fail("Sila isi nombor telefon yang sah.");

  const qt = await buildQuote({ items: body.items, code: body.code, ref: body.ref, userId: user.id });
  if (!qt.items.length) return fail("Troli kosong atau produk tidak lagi dijual.");
  if (!qt.referral.valid) return fail(qt.referral.message || "Kod referral tidak sah.");

  const [order] = await db.insert("orders", {
    order_no: orderNo(), user_id: user.id, email: user.email, full_name: fullName, phone,
    subtotal_sen: qt.subtotal_sen, discount_sen: qt.discount_sen, total_sen: qt.total_sen, discount_code: qt.code,
    member_discount_sen: qt.member_discount ? qt.member_discount.sen : 0,
    referral_code: qt.referral.code || null, referral_type: qt.referral.type || null,
    affiliate_id: qt.referral.type === "affiliate" ? qt.referral.affiliate_id : null,
    referral_seller_id: qt.referral.type === "seller" ? qt.referral.seller_id : null,
    self_referral: !!qt.referral.self,
  });
  await db.insert("order_items", qt.items.map(i => ({ order_id: order.id, product_id: i.id, title: i.title, price_sen: i.price_sen, kind: i.kind })));
  // simpan nama & telefon dalam profil untuk pembelian akan datang
  db.update("profiles", "id=eq." + user.id, { full_name: fullName, phone }).catch(() => {});

  if (order.total_sen === 0) {               // percuma (kod diskaun 100%)
    await markPaid(order.id, "FREE", "Percuma (kod diskaun)");
    return json({ redirect: "bayaran.html?order=" + order.id });
  }
  const first = qt.items[0].title, more = qt.items.length > 1 ? " +" + (qt.items.length - 1) + " lagi" : "";
  const bill = await createBill(order, { name: "IQ Pro Digital " + order.order_no.slice(-5), description: first + more });
  await db.update("orders", "id=eq." + order.id, { bill_code: bill.billCode, gateway: bill.gateway });
  return json({ redirect: bill.url, order: order.id });
});
