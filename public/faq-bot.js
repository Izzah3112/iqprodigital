// IQ Pro Digital — Pembantu FAQ (butang 💬 di bawah kanan).
// Jawapan disediakan terlebih dahulu (tiada AI, tiada kos). Pelanggan pilih soalan atau taip soalan;
// jika tiada jawapan yang sesuai, butang e-mel kepada customerservices@iqprodigital.com.
(() => {
  if (window.__iqFaqBot) return; window.__iqFaqBot = 1;
  let en = false; try { en = localStorage.getItem("iq_lang") === "en"; } catch {}
  const L = (ms, e) => en ? e : ms;
  const EMAIL = "customerservices@iqprodigital.com";
  const mail = (subj, body) => "mailto:" + EMAIL + "?subject=" + encodeURIComponent(subj) + (body ? "&body=" + encodeURIComponent(body) : "");
  const A = (h, t) => '<a href="' + h + '">' + t + "</a>";

  const QA = [
    { id: "beli", k: "beli cara order pesan tempah checkout troli cart buy purchase how order",
      q: L("Bagaimana cara membeli?", "How do I buy?"),
      a: L("<ol><li>Pilih produk dan tekan <b>🛒 Add to cart</b>.</li><li>Buka troli (ikon troli di atas kanan).</li><li>Masukkan <b>kod referral</b> jika ada, kemudian tekan <b>Sahkan</b>.</li><li>Log masuk atau daftar akaun percuma.</li><li>Isi nama &amp; no. telefon, kemudian bayar melalui FPX atau kad.</li></ol>Selepas bayaran disahkan, produk terus ada di " + A("akaun.html", "Akaun saya → Produk saya") + ".",
           "<ol><li>Choose a product and tap <b>🛒 Add to cart</b>.</li><li>Open the cart (cart icon, top right).</li><li>Enter a <b>referral code</b> if you have one, then tap <b>Verify</b>.</li><li>Log in or sign up for a free account.</li><li>Fill in your name &amp; phone, then pay by FPX or card.</li></ol>Once payment is confirmed, the product appears in " + A("akaun.html", "My account → My products") + ".") },
    { id: "bayar", k: "bayar bayaran fpx kad card bank online banking payment pay selamat secure kaedah method",
      q: L("Apakah kaedah bayaran?", "What payment methods are accepted?"),
      a: L("Bayaran melalui <b>FPX (perbankan dalam talian)</b> atau <b>kad debit/kredit</b> menerusi gerbang pembayaran berlesen. Kami tidak menyimpan maklumat kad anda.",
           "Pay by <b>FPX (online banking)</b> or <b>debit/credit card</b> through a licensed payment gateway. We never store your card details.") },
    { id: "muat", k: "muat turun download fail file dapat terima produk mana where license key lesen akses access pdf",
      q: L("Di mana saya muat turun produk?", "Where do I download my product?"),
      a: L("Log masuk ke " + A("akaun.html", "Akaun saya") + " → bahagian <b>Produk saya</b> → tekan butang <b>Muat turun</b>. License key (jika ada) dipaparkan di situ dan dalam e-mel pesanan.",
           "Log in to " + A("akaun.html", "My account") + " → <b>My products</b> → tap <b>Download</b>. License keys (if any) are shown there and in your order email.") },
    { id: "emel", k: "email e-mel emel tak terima tidak dapat resit receipt spam inbox not received",
      q: L("Saya tak terima e-mel pesanan", "I didn't receive the order email"),
      a: L("Semak folder <b>Spam</b> atau <b>Promotions</b>. E-mel dihantar ke e-mel akaun anda. Walaupun tiada e-mel, produk tetap ada di " + A("akaun.html", "Akaun saya → Produk saya") + " selepas bayaran disahkan.",
           "Check your <b>Spam</b> or <b>Promotions</b> folder. Emails go to your account email. Even without the email, the product is in " + A("akaun.html", "My account → My products") + " once payment is confirmed.") },
    { id: "pending", k: "duit tolak potong deducted charged pending belum sah disahkan gagal failed bayaran tidak masuk",
      q: L("Duit dah ditolak tapi pesanan belum disahkan", "I was charged but the order isn't confirmed"),
      a: L("Tunggu 5–10 minit dan muat semula halaman " + A("akaun.html", "Akaun saya") + ". Jika masih belum disahkan, e-mel kami dengan <b>no. pesanan</b> dan <b>bukti bayaran</b> — kami akan semak dengan segera.",
           "Wait 5–10 minutes and refresh " + A("akaun.html", "My account") + ". If it's still not confirmed, email us your <b>order number</b> and <b>proof of payment</b> — we'll check right away.") },
    { id: "rosak", k: "rosak masalah problem buka cannot open corrupt error aduan complaint salah wrong broken",
      q: L("Fail rosak atau produk ada masalah", "The file is broken or has a problem"),
      a: L("Log masuk ke " + A("akaun.html", "Akaun saya") + " → <b>Sejarah pembelian</b> → tekan <b>Buat aduan</b> pada pesanan tersebut. Terangkan masalah dan lampirkan tangkapan skrin. Kami (atau seller) akan membalas dalam masa 2 hari bekerja.",
           "Log in to " + A("akaun.html", "My account") + " → <b>Purchase history</b> → tap <b>Make a complaint</b> on that order. Describe the problem and attach a screenshot. We (or the seller) will reply within 2 working days.") },
    { id: "refund", k: "refund bayaran balik pulang duit money back return batal cancel",
      q: L("Boleh saya minta refund?", "Can I get a refund?"),
      a: L("Boleh, jika produk rosak, berbeza dengan penerangan, atau anda dicaj dua kali. Mohon dalam <b>14 hari</b> dari tarikh bayaran. Tukar fikiran selepas fail dimuat turun tidak layak. Baca " + A("polisi-refund.html", "Polisi refund") + " untuk butiran penuh.",
           "Yes, if the product is broken, materially different from its description, or you were charged twice. Request within <b>14 days</b> of payment. Change of mind after downloading isn't eligible. Read the " + A("polisi-refund.html", "Refund policy") + " for full details.") },
    { id: "kod", k: "kod referral diskaun discount code promo kupon coupon iq sl",
      q: L("Apa itu kod referral & kod diskaun?", "What are referral and discount codes?"),
      a: L("<b>Kod referral</b> (bermula IQ atau SL) menunjukkan siapa yang memperkenalkan anda — ia diisi automatik jika anda buka pautan affiliate atau kedai seller, dan tidak menambah harga. <b>Kod diskaun</b> pula mengurangkan harga; masukkan di ruangan Kod diskaun dalam troli.",
           "A <b>referral code</b> (starting with IQ or SL) shows who introduced you — it's filled in automatically from an affiliate link or seller store, and doesn't add to the price. A <b>discount code</b> lowers the price; enter it in the Discount code box in the cart.") },
    { id: "lupa", k: "lupa kata laluan password forgot reset log masuk login tak boleh masuk akaun account",
      q: L("Saya lupa kata laluan", "I forgot my password"),
      a: L("Pergi ke " + A("akaun.html?lupa=1", "halaman Lupa kata laluan") + ", masukkan e-mel akaun dan tekan hantar. Buka pautan dalam e-mel (semak Spam) untuk tetapkan kata laluan baharu.",
           "Go to the " + A("akaun.html?lupa=1", "Forgot password page") + ", enter your account email and submit. Open the link in the email (check Spam) to set a new password.") },
    { id: "aff", k: "affiliate komisen commission ejen agent jana pendapatan earn kongsi share link",
      q: L("Bagaimana jadi affiliate?", "How do I become an affiliate?"),
      a: L("Daftar di halaman " + A("affiliate.html", "Jadi affiliate") + ". Anda dapat kod referral sendiri dan komisen bagi setiap jualan melalui kod anda, dibayar ke akaun bank setiap bulan.",
           "Sign up on the " + A("affiliate.html", "Become an affiliate") + " page. You get your own referral code and commission on every sale made with it, paid to your bank account monthly.") },
    { id: "seller", k: "seller jual sell kedai store vendor produk sendiri my own",
      q: L("Bolehkah saya jual produk sendiri?", "Can I sell my own products?"),
      a: L("Boleh! Daftar percuma di halaman " + A("seller.html", "Jadi seller") + ". Selepas diluluskan, anda dapat halaman kedai sendiri dan hasil jualan dibayar setiap bulan.",
           "Yes! Sign up free on the " + A("seller.html", "Become a seller") + " page. Once approved, you get your own store page and earnings are paid monthly.") },
    { id: "hubungi", k: "hubungi contact cakap manusia staff admin whatsapp telefon call email support bantuan help",
      q: L("Hubungi kami", "Contact us"),
      a: L("E-mel kami di " + A(mail("Pertanyaan IQ Pro Digital"), EMAIL) + ". Kami membalas dalam masa 1–2 hari bekerja.",
           "Email us at " + A(mail("IQ Pro Digital enquiry"), EMAIL) + ". We reply within 1–2 working days.") }
  ];

  const norm = s => (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s-]/g, " ");
  const find = text => {
    const STOP = new Set("boleh saya aku nak tak apa macam mana mcm dah ada untuk dan yang ini itu kat dekat dengan pada the and for how can what you your with this that does are kalau bila tolong please".split(" "));
    const words = norm(text).split(/\s+/).filter(w => w.length > 2 && !STOP.has(w));
    let best = null, bestScore = 0;
    QA.forEach(x => {
      const hay = " " + norm(x.k + " " + x.q) + " ";
      let s = 0; words.forEach(w => { if (hay.includes(" " + w)) s += w.length > 4 ? 2 : 1; });
      if (s > bestScore) { bestScore = s; best = x; }
    });
    return bestScore >= 1 ? best : null;
  };

  // ---- UI ----
  const root = document.createElement("div");
  root.className = "fb-root"; root.setAttribute("data-noi18n", "");
  root.innerHTML =
    '<button class="fb-fab" type="button" aria-expanded="false" aria-controls="fbPanel" aria-label="' + L("Bantuan", "Help") + '">' +
      '<svg class="fb-i1" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-5A8 8 0 1 1 21 12z"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5M12 16.5h.01"/></svg>' +
      '<svg class="fb-i2" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg><span class="fb-tip">' + L("Ada soalan?", "Need help?") + "</span></button>" +
    '<section class="fb-panel" id="fbPanel" role="dialog" aria-label="' + L("Pembantu IQ Pro Digital", "IQ Pro Digital assistant") + '" hidden>' +
      '<header class="fb-head"><span class="fb-av">IQ</span><div><b>' + L("Pembantu IQ Pro Digital", "IQ Pro Digital assistant") + "</b><small>" + L("Jawapan segera untuk soalan lazim", "Instant answers to common questions") + "</small></div>" +
        '<button type="button" class="fb-x" aria-label="' + L("Tutup", "Close") + '">✕</button></header>' +
      '<div class="fb-body" aria-live="polite"></div>' +
      '<form class="fb-form"><input type="text" maxlength="200" placeholder="' + L("Taip soalan anda…", "Type your question…") + '" aria-label="' + L("Soalan anda", "Your question") + '"><button type="submit" aria-label="' + L("Hantar", "Send") + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l16-8-6 16-2.5-6.5z"/></svg></button></form>' +
    "</section>";
  document.body.appendChild(root);
  const fab = root.querySelector(".fb-fab"), panel = root.querySelector(".fb-panel"), body = root.querySelector(".fb-body"), form = root.querySelector(".fb-form"), input = form.querySelector("input");

  const scroll = () => { body.scrollTop = body.scrollHeight; };
  const bubble = (html, who) => { const d = document.createElement("div"); d.className = "fb-msg " + (who || "bot"); d.innerHTML = html; body.appendChild(d); scroll(); return d; };
  const chips = list => {
    const d = document.createElement("div"); d.className = "fb-chips";
    d.innerHTML = list.map(x => '<button type="button" data-q="' + x.id + '">' + x.q + "</button>").join("");
    body.appendChild(d); scroll();
  };
  const more = q => '<div class="fb-more">' + L("Masih perlukan bantuan?", "Still need help?") +
    ' <a class="fb-mail" href="' + mail(L("Bantuan: ", "Help: ") + (q || "IQ Pro Digital"), q ? L("Soalan saya: ", "My question: ") + q + "\n\n" + L("No. pesanan (jika ada): ", "Order number (if any): ") : "") + '">✉️ ' + L("E-mel kami", "Email us") + "</a>" +
    ' <button type="button" class="fb-menu">' + L("Soalan lain", "Other questions") + "</button></div>";
  const answer = (x, asked) => {
    bubble(x.a + more(asked || x.q));
  };
  const greet = () => {
    body.innerHTML = "";
    bubble(L("Hai! 👋 Saya pembantu IQ Pro Digital. Pilih soalan di bawah atau taip soalan anda.", "Hi! 👋 I'm the IQ Pro Digital assistant. Pick a question below or type your own."));
    chips(QA);
  };
  const open = o => {
    panel.hidden = !o; fab.setAttribute("aria-expanded", String(o)); root.classList.toggle("open", o);
    if (o) { if (!body.children.length) greet(); if (matchMedia("(min-width: 640px)").matches) setTimeout(() => input.focus(), 50); }
  };
  fab.addEventListener("click", () => open(panel.hidden));
  root.querySelector(".fb-x").addEventListener("click", () => open(false));
  addEventListener("keydown", e => { if (e.key === "Escape" && !panel.hidden) open(false); });
  body.addEventListener("click", e => {
    const c = e.target.closest("[data-q]");
    if (c) { const x = QA.find(y => y.id === c.dataset.q); bubble(x.q, "me"); answer(x); return; }
    if (e.target.closest(".fb-menu")) { bubble(L("Soalan lain", "Other questions"), "me"); chips(QA); }
  });
  form.addEventListener("submit", e => {
    e.preventDefault();
    const q = input.value.trim(); if (!q) return;
    input.value = "";
    const me = bubble("", "me"); me.textContent = q;
    const x = find(q);
    if (x) answer(x, q);
    else {
      bubble(L("Maaf, saya belum ada jawapan untuk soalan itu. Pilih topik di bawah, atau e-mel pasukan kami — kami akan membalas dalam 1–2 hari bekerja.", "Sorry, I don't have an answer for that yet. Pick a topic below, or email our team — we'll reply within 1–2 working days.") +
        '<div class="fb-more"><a class="fb-mail" href="' + mail(L("Bantuan: ", "Help: ") + q.slice(0, 60), L("Soalan saya: ", "My question: ") + q + "\n\n" + L("No. pesanan (jika ada): ", "Order number (if any): ")) + '">✉️ ' + L("E-mel soalan ini", "Email this question") + "</a></div>");
      chips(QA);
    }
  });
  // sembunyikan butang bila troli dibuka (elak bertindih)
  const drawer = document.getElementById("cartDrawer");
  if (drawer) new MutationObserver(() => root.classList.toggle("fb-hide", drawer.classList.contains("open"))).observe(drawer, { attributes: true, attributeFilter: ["class"] });
})();
