// Salinan perjanjian peribadi seller — seller (miliknya sendiri) atau admin (?id=<seller id>)
(async () => {
  const { sb, ready, esc, $ } = BD;
  const DT = new Intl.DateTimeFormat("ms-MY", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Kuala_Lumpur" });
  const id = new URLSearchParams(location.search).get("id");
  const fail = m => ($("#copyHead").innerHTML = '<div class="warn-box">' + esc(m) + "</div>");
  BD.syncAccountLink();
  if (id) { $("#backLink").href = "admin.html"; $("#backLink").textContent = "← Kembali ke admin"; }
  if (!ready) return fail("Mod demo tidak aktif.");
  const s = await BD.session();
  if (!s) { location.href = "akaun.html?next=seller"; return; }
  const { data: d, error } = await sb.rpc("seller_agreement_copy", { p_seller_id: id || null });
  if (error || !d) return fail(error ? error.message : "Rekod perjanjian tidak ditemui.");
  const html = await (await fetch("perjanjian-seller.html")).text();
  const src = new DOMParser().parseFromString(html, "text/html").querySelector(".legal-doc");
  src.querySelector(".legal-actions")?.remove();
  $("#docBody").innerHTML = src.innerHTML;
  const sl = d.seller, r = sl.agreement || {};
  const hist = sl.name_history || [], signedName = hist.length ? hist[0].from : sl.store_name;
  fillAgreement($("#docBody"), { platform: d.platform, seller: { ...sl, store_name: signedName }, record: r, approvedAt: sl.approved_at });
  document.title = "Perjanjian seller — " + sl.store_name;
  const ST = { pending: "Menunggu kelulusan", active: "Aktif", suspended: "Digantung", rejected: "Ditolak" };
  const sameText = r.hash && d.current_hash && r.hash === d.current_hash;
  $("#copyHead").innerHTML =
    '<div class="copy-title"><div><span class="eyebrow-dark">SALINAN PERJANJIAN PERIBADI</span><h1>' + esc(sl.store_name) + "</h1><p class=\"muted\">" + esc(sl.full_name) +
    (sl.seller_code ? " · ID " + esc(sl.seller_code) : "") + ' · <span class="pill ' + esc(sl.status) + '">' + (ST[sl.status] || sl.status) + "</span></p></div>" +
    '<div class="copy-seal"><b>✓ Diterima secara elektronik</b><span>' + (r.signed_at ? DT.format(new Date(r.signed_at)) : "—") + "</span><span>" + esc(r.version || "") + "</span></div></div>" +
    (hist.length ? '<div class="copy-note"><b>Pertukaran nama kedai</b> — perjanjian ini diterima atas nama <b>' + esc(signedName) + "</b>. Pertukaran yang diluluskan oleh IQ Pro Digital:<ul>" +
      hist.map(h => "<li>" + DT.format(new Date(h.at)) + ": " + esc(h.from) + " → <b>" + esc(h.to) + "</b></li>").join("") +
      "</ul>Pertukaran nama tidak mengubah terma perjanjian. Pihak Kedua dan semua hak serta kewajipannya kekal sama.</div>" : "") +
    (sameText ? "" : '<div class="warn-box">Teks di bawah ialah versi semasa perjanjian. Cap jari dokumen yang diterima oleh seller (' + esc((r.hash || "—").slice(0, 12)) +
      "…) berbeza dengan versi semasa (" + esc((d.current_hash || "—").slice(0, 12)) + "…). Rujuk rekod arkib untuk teks tepat yang diterima.</div>") +
    (d.platform && d.platform.legal_name ? "" : '<div class="warn-box">Butiran Pihak Pertama belum diisi oleh admin (Admin → Seller → Tetapan).</div>');
  $("#copyFoot").innerHTML = "Dijana pada " + DT.format(new Date()) + " daripada rekod sistem IQ Pro Digital · Rujukan perjanjian " + esc(r.version || "—") +
    " · SHA-256 " + esc(r.hash || "—") + (id ? " · Dilihat oleh admin" : "");
})();
