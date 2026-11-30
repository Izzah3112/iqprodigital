// IQ Pro Digital — resit rasmi (pelanggan: pesanan sendiri; admin: semua pesanan)
const { sb, ready, esc, rm, $ } = BD;
const id = new URLSearchParams(location.search).get("order") || "";
const DT = new Intl.DateTimeFormat("ms-MY", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
const KIND = { download: "Fail digital", license: "App berlesen", bundle: "Pakej bundle", membership: "Keahlian affiliate" };
const msg = (t, x) => { $("#rcMsgTitle").textContent = t; $("#rcMsgText").textContent = x; $("#rcMsg").hidden = false; $("#printBtn").hidden = true; };

async function load() {
  if (!ready) return msg("Mod demo", "Resit tersedia selepas kedai disambungkan ke Supabase.");
  const s = await BD.session();
  if (!s) return msg("Sila log masuk", "Log masuk untuk melihat resit pesanan anda.");
  if (!/^[0-9a-f-]{36}$/i.test(id) && !/^[a-z0-9-]{2,40}$/i.test(id)) return msg("Resit tidak dijumpai", "Pautan resit ini tidak lengkap.");
  const [{ data: o }, { data: shop }, { data: adm }] = await Promise.all([
    sb.from("orders").select("*,order_items(title,kind,price_sen)").eq("id", id).maybeSingle(),
    sb.from("shop_profile").select("*").maybeSingle(),
    sb.from("admins").select("user_id").eq("user_id", s.user.id),
  ]);
  if (adm && adm.length) { $("#backLink").href = "admin.html"; $("#backLink").textContent = "← Kembali ke Panel admin"; }
  if (!o) return msg("Resit tidak dijumpai", "Pesanan ini tiada atau bukan milik akaun anda.");
  if (!["paid", "refunded"].includes(o.status) || !o.receipt_no) return msg("Resit belum tersedia", "Resit dikeluarkan selepas bayaran disahkan. Status pesanan: " + o.status + ".");

  const p = shop || {};
  $("#bizName").textContent = p.business_name || "IQ Pro Digital";
  $("#bizSsm").textContent = p.ssm_no ? "No. pendaftaran: " + p.ssm_no : "";
  $("#bizAddr").textContent = p.address || "";
  $("#bizContact").textContent = [p.email, p.phone].filter(Boolean).join(" · ");
  $("#rcNo").textContent = o.receipt_no;
  $("#rcDate").textContent = DT.format(new Date(o.paid_at || o.created_at));
  $("#rcOrder").textContent = o.order_no;
  $("#toName").textContent = o.full_name || o.email;
  $("#toEmail").textContent = o.email || "";
  $("#toPhone").textContent = o.phone || "";
  $("#payMethod").textContent = o.payment_method || "ToyyibPay (FPX / kad)";
  $("#payRef").textContent = o.payment_ref && !["MANUAL", "FREE"].includes(o.payment_ref) ? "Rujukan: " + o.payment_ref : "";
  $("#payStatus").textContent = o.status === "refunded" ? "Status: Dipulangkan (refund)" : "Status: Dibayar";
  $("#rcStamp").hidden = o.status !== "refunded";
  $("#rcItems").innerHTML = o.order_items.map((i, n) =>
    "<tr><td>" + (n + 1) + "</td><td>" + esc(i.title) + "</td><td>" + esc(KIND[i.kind] || i.kind) + '</td><td class="num">' + (i.price_sen / 100).toFixed(2) + "</td></tr>").join("");
  $("#tSub").textContent = rm(o.subtotal_sen);
  $("#tDiscRow").hidden = !o.discount_sen;
  $("#tDiscLabel").textContent = "Diskaun" + (o.discount_code ? " (" + o.discount_code + ")" : "");
  $("#tDisc").textContent = "-" + rm(o.discount_sen);
  $("#tTotal").textContent = rm(o.total_sen);
  $("#rcNote").textContent = p.receipt_note || "";
  $("#rcRef").textContent = (o.referral_code ? "Kod referral: " + o.referral_code + " · " : "") + "ID: " + o.id;
  document.title = "Resit " + o.receipt_no + " | " + (p.business_name || "IQ Pro Digital");
  $("#receipt").hidden = false;
}
$("#printBtn").addEventListener("click", () => window.print());
load(); BD.syncAccountLink();
