// IQ Pro Digital — halaman selepas payment gateway (semak status pesanan)
const { ready, esc, rm, $, api, cart } = BD;
const id = new URLSearchParams(location.search).get("order");
const set = (icon, cls, title, text, actions) => {
  $("#sIcon").textContent = icon; $("#sIcon").className = "status-icon " + cls;
  $("#sTitle").textContent = title; $("#sText").innerHTML = text; $("#sActions").innerHTML = actions || "";
};
async function check(attempt = 0) {
  if (!ready || !id) { set("!", "bad", "Pesanan tidak dijumpai", "Pautan ini tidak lengkap.", '<a class="button primary" href="index.html">Kembali ke kedai</a>'); return; }
  const loggedIn = !!(await BD.session());
  let signup = null; try { signup = JSON.parse(sessionStorage.getItem("iq_aff_signup") || "null"); } catch {}
  if (!loggedIn && !signup) { set("!", "bad", "Sila log masuk", "Log masuk untuk melihat status pesanan anda.", '<a class="button primary" href="akaun.html">Log masuk</a>'); return; }
  try {
    const r = await api("order-status", { id }, "GET");
    // Pendaftaran affiliate sekali jalan (belum log masuk)
    if (!loggedIn) {
      const login = '<a class="button primary" href="akaun.html?next=affiliate">Log masuk ke dashboard affiliate</a>';
      if (r.status === "paid") {
        set("✓", "", "Pendaftaran affiliate berjaya!", "Bayaran <b>" + esc(r.order_no) + "</b> (" + rm(r.total_sen) + ") disahkan dan kod referral anda sudah aktif." +
          (signup.confirm ? "<br><br><b>Langkah terakhir:</b> buka e-mel <b>" + esc(signup.email) + "</b> dan klik pautan pengesahan (semak juga folder Spam). Selepas itu log masuk untuk membuka dashboard affiliate." : ""), login);
        try { sessionStorage.removeItem("iq_aff_signup"); } catch {}
        return;
      }
      if (r.status === "failed" || r.status === "cancelled") {
        set("✕", "bad", "Bayaran tidak berjaya", "Akaun affiliate anda sudah dicipta, tetapi yuran keahlian belum dibayar. " + (signup.confirm ? "Sahkan e-mel anda, kemudian " : "") + "log masuk — anda boleh terus bayar semula di halaman affiliate.", login);
        return;
      }
      if (attempt < 20) { setTimeout(() => check(attempt + 1), 3000); return; }
      set("…", "", "Bayaran masih diproses", "Bank belum mengesahkan bayaran untuk <b>" + esc(r.order_no) + "</b>. Log masuk ke halaman affiliate sebentar lagi untuk menyemak status.", login);
      return;
    }
    if (r.status === "paid" && r.order_type === "membership") {
      set("✓", "", "Keahlian affiliate aktif!", "Pembayaran <b>" + esc(r.order_no) + "</b> (" + rm(r.total_sen) + ") disahkan. Kod referral anda kini aktif dan produk dalam akses keahlian boleh dibuka di halaman Akaun.",
        '<a class="button primary" href="affiliate.html">Buka dashboard affiliate</a><a class="button light" style="border:1px solid var(--line-2)" href="akaun.html">Produk saya</a>');
      return;
    }
    if (r.status === "paid") {
      cart.clear(); showEarn();
      set("✓", "", "Bayaran berjaya!", "Pesanan <b>" + esc(r.order_no) + "</b> (" + rm(r.total_sen) + ") telah disahkan. Resit dan license key (jika ada) dihantar ke e-mel anda." +
        '<span class="pay-lic">⚠️ <b>Untuk kegunaan peribadi sahaja.</b> Menjual semula, berkongsi atau mengedarkan produk ini adalah melanggar Akta Hak Cipta 1987 — boleh dikenakan tindakan undang-undang dan akses anda akan dibatalkan.</span>' +
        '<span class="pay-earn">💰 <b>Nak jana pendapatan?</b> Kongsi pautan sebagai affiliate dan dapat komisen setiap jualan, atau jual produk digital anda sendiri sebagai seller.</span>',
        '<a class="button primary" href="akaun.html">Muat turun produk <span>↗</span></a><a class="button light" style="border:1px solid var(--line-2)" href="affiliate.html">Jadi affiliate</a><a class="button light" style="border:1px solid var(--line-2)" href="seller.html">Daftar sebagai seller</a>');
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
// Selepas pembelian: tunjuk ajakan affiliate / seller (sembunyi pilihan yang sudah disertai)
async function showEarn() {
  const box = $("#earnStrip"); if (!box) return;
  let r = null; try { const { data } = await BD.sb.rpc("my_roles"); r = data; } catch {}
  const [aff, sel] = box.querySelectorAll(".earn-opt");
  if (r && r.affiliate) aff.remove();
  if (r && r.seller) sel.remove();
  if (r && r.rate_pct && aff.isConnected) aff.querySelector("small").textContent = "Kongsi pautan, dapat komisen " + r.rate_pct + "% setiap jualan.";
  box.hidden = !box.querySelector(".earn-opt");
}
check(); BD.syncAccountLink();
