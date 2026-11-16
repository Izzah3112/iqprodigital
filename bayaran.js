// BijakDigital — halaman selepas ToyyibPay (semak status pesanan)
const { ready, esc, rm, $, api, cart } = BD;
const id = new URLSearchParams(location.search).get("order");
const set = (icon, cls, title, text, actions) => {
  $("#sIcon").textContent = icon; $("#sIcon").className = "status-icon " + cls;
  $("#sTitle").textContent = title; $("#sText").innerHTML = text; $("#sActions").innerHTML = actions || "";
};
async function check(attempt = 0) {
  if (!ready || !id) { set("!", "bad", "Pesanan tidak dijumpai", "Pautan ini tidak lengkap.", '<a class="button primary" href="index.html">Kembali ke kedai</a>'); return; }
  if (!(await BD.session())) { set("!", "bad", "Sila log masuk", "Log masuk untuk melihat status pesanan anda.", '<a class="button primary" href="akaun.html">Log masuk</a>'); return; }
  try {
    const r = await api("order-status", { id }, "GET");
    if (r.status === "paid") {
      cart.clear();
      set("✓", "", "Bayaran berjaya!", "Pesanan <b>" + esc(r.order_no) + "</b> (" + rm(r.total_sen) + ") telah disahkan. Resit dan license key (jika ada) dihantar ke e-mel anda.",
        '<a class="button primary" href="akaun.html">Muat turun produk <span>↗</span></a><a class="button light" style="border:1px solid var(--line-2)" href="index.html">Teruskan membeli</a>');
      return;
    }
    if (r.status === "failed" || r.status === "cancelled") {
      set("✕", "bad", "Bayaran tidak berjaya", "Tiada caj dibuat untuk pesanan <b>" + esc(r.order_no) + "</b>. Produk masih dalam troli anda — anda boleh cuba sekali lagi.",
        '<a class="button primary" href="index.html#checkout">Cuba bayar semula</a>');
      return;
    }
    if (attempt < 20) { setTimeout(() => check(attempt + 1), 3000); return; }
    set("…", "", "Bayaran masih diproses", "Bank belum mengesahkan bayaran untuk <b>" + esc(r.order_no) + "</b>. Kami akan e-mel anda sebaik sahaja ia disahkan. Anda juga boleh semak di halaman Akaun.",
      '<a class="button primary" href="akaun.html">Pergi ke Akaun</a>');
  } catch (e) {
    set("!", "bad", "Tidak dapat menyemak status", esc(e.message), '<a class="button primary" href="">Cuba lagi</a>');
  }
}
check(); BD.syncAccountLink();
