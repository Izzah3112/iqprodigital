// IQ Pro Digital — Notifikasi dashboard seller (tab 🔔 Notifikasi).
// Biru = belum dibaca; tekan mesej → jadi putih (sudah dibaca). Status baca disimpan dalam browser.
(() => {
  const { esc, rm, $ } = BD;
  const DATE = new Intl.DateTimeFormat("ms-MY", { day: "numeric", month: "short", year: "numeric" });
  const q = t => "“" + (t || "produk") + "”";

  window.renderSellerNotif = D => {
    const box = $("#selNotif"); if (!box || !D || !D.seller) return;
    const sl = D.seller, now = Date.now();
    const L4 = (sl.bank_name || "") + " ····" + (sl.bank_account_last4 || "");
    const N = [];
    // key: pengenalan tetap mesej (supaya status "sudah dibaca" kekal)
    const add = (ic, cls, title, text, at, key) => at && N.push({ ic, cls, title, text, at: new Date(at).getTime(), key: key || title + "|" + new Date(at).getTime() });

    (D.payouts || []).forEach(p => {
      if (p.status === "paid") add("💸", "good", "Payout " + rm(p.amount_sen) + " telah dibayar", "Dipindahkan ke " + (p.bank_name || "") + " ····" + (p.bank_last4 || "") + " · rujukan " + (p.ref || "") + ".", p.paid_at || p.created_at, "po-paid-" + p.id);
      else if (p.status === "pending") add("🏦", "", "Payout " + rm(p.amount_sen) + " sedang diproses", "Wang akan dipindahkan ke " + (p.bank_name || "") + " ····" + (p.bank_last4 || "") + " dalam masa terdekat.", p.created_at, "po-pend-" + p.id);
      else add("❌", "bad", "Payout " + rm(p.amount_sen) + " gagal", "Semak maklumat akaun bank anda atau hubungi admin.", p.created_at, "po-fail-" + p.id);
    });
    (D.earnings || []).forEach(e => {
      if (e.is_adjustment) return;
      if (e.status === "cancelled") add("↩️", "bad", "Jualan dibatalkan: " + q(e.title), "Pesanan " + (e.order_no || "") + (e.note ? " — " + e.note : " telah di-refund.") + " Hak " + rm(e.amount_sen) + " ditolak.", e.created_at, "er-x-" + e.id);
      else {
        add("🛒", "", "Jualan baharu! " + q(e.title), "Pesanan " + (e.order_no || "") + " · hak anda " + rm(e.amount_sen) + ".", e.created_at, "er-" + e.id);
        if ((e.status === "approved" || e.status === "paid") && new Date(e.mature_at).getTime() <= now)
          add("👍", "", "Hak " + rm(e.amount_sen) + " diluluskan", "Pesanan " + (e.order_no || "") + " melepasi tempoh refund dan masuk ke baki payout.", e.mature_at, "er-ok-" + e.id);
      }
    });
    (D.products || []).forEach(p => {
      const at = p.reviewed_at || p.created_at;
      if (p.review_status === "approved" && p.reviewed_at) add("✅", "good", "Produk " + q(p.title) + " diluluskan", "Produk kini live di kedai anda.", at, "pr-ok-" + p.id + "-" + at);
      else if (p.review_status === "changes") add("✏️", "bad", "Admin minta pembetulan: " + q(p.title), (p.review_note || "Semak nota admin pada produk ini.") + " — kemas kini di tab Produk saya.", at, "pr-ch-" + p.id + "-" + at);
      else if (p.review_status === "rejected") add("❌", "bad", "Produk " + q(p.title) + " ditolak", p.review_note || "Semak nota admin pada produk ini.", at, "pr-rj-" + p.id + "-" + at);
      else if (p.review_status === "pending") add("⏳", "", "Produk " + q(p.title) + " sedang disemak", "Admin akan menyemak produk anda sebelum ia dipaparkan di kedai.", at, "pr-pd-" + p.id + "-" + at);
    });
    const rq = D.rename && D.rename.request;
    if (rq && rq.status === "approved") add("🏷️", "good", "Nama kedai ditukar kepada " + q(rq.name), "Permohonan tukar nama anda telah diluluskan.", rq.decided_at, "rn-ok-" + rq.decided_at);
    else if (rq && rq.status === "rejected") add("🏷️", "bad", "Permohonan tukar nama ditolak", rq.note || "Hubungi admin untuk maklumat lanjut.", rq.decided_at, "rn-x-" + rq.decided_at);
    else if (rq && rq.status === "pending") add("🏷️", "", "Permohonan tukar nama sedang disemak", "Nama baharu: " + (rq.name || "") + ". Nama kedai kekal sehingga admin meluluskannya.", rq.requested_at, "rn-p-" + rq.requested_at);
    const ir = sl.info_request;
    if (ir && ir.kind === "request" && !ir.responded_at) add("📄", "bad", "Admin minta maklumat tambahan", ir.note || "Semak permintaan admin.", ir.at, "ir-" + ir.at);
    if (sl.bank_verified) add("✅", "good", "Akaun bank disahkan", "Hak jualan akan dipindahkan ke " + L4 + ".", sl.bank_verified_at || sl.approved_at, "bank-ok");
    else add("⚠️", "bad", "Akaun bank belum disahkan", "Hak jualan tetap direkodkan, tetapi payout hanya dibuat selepas admin mengesahkan " + L4 + ".", sl.approved_at || sl.created_at, "bank-wait");
    if (sl.approved_at) add("🎉", "good", "Kedai " + q(sl.store_name) + " telah diluluskan", "Tambah produk anda dan kongsi pautan kedai untuk mula menjual.", sl.approved_at, "approved");
    N.sort((x, y) => y.at - x.at);

    const RKEY = "iq_sel_read_" + sl.id, SKEY = "iq_sel_seen_" + sl.id;
    let read = []; try { read = JSON.parse(localStorage.getItem(RKEY)) || []; } catch {}
    // kali pertama: mesej lebih 30 hari dianggap sudah dibaca supaya senarai tidak penuh biru
    let seen; try { seen = localStorage.getItem(SKEY); if (seen === null) { seen = String(now - 30 * 864e5); localStorage.setItem(SKEY, seen); } } catch { seen = "0"; }
    seen = +seen || 0;
    const isNew = n => n.at > seen && !read.includes(n.key);
    const unread = N.filter(isNew).length;
    const tb = $("#selNtBadge"); if (tb) { tb.textContent = unread > 99 ? "99+" : unread; tb.hidden = !unread; }

    const live = (D.products || []).filter(p => p.active && p.review_status === "approved").length;
    const all = box.dataset.all === "1";
    box.innerHTML = '<div class="nt-head"><h2>🔔 Notifikasi' + (unread ? ' <span class="nt-badge">' + unread + " baharu</span>" : "") + "</h2>" +
      (unread ? '<span class="hint nt-hint">Tekan mesej untuk tandakan sudah dibaca</span>' : "") + "</div>" +
      '<div class="nt-status"><div><span>Status kedai</span><b class="good">✓ Aktif</b></div>' +
      '<div><span>Produk live</span><b>' + live + " produk</b></div>" +
      '<div><span>Akaun bank</span><b class="' + (sl.bank_verified ? "good" : "bad") + '">' + (sl.bank_verified ? "✓ Disahkan" : "Belum disahkan") + "</b></div></div>" +
      (N.length ? '<ul class="nt-list">' + N.slice(0, all ? 60 : 6).map((n, i) => '<li class="' + n.cls + (isNew(n) ? " new" : "") + '" data-nt-i="' + i + '"' + (isNew(n) ? ' role="button" tabindex="0"' : "") +
          '><span class="nt-ic">' + n.ic + "</span><div><b>" + esc(n.title) + "</b><small>" + esc(n.text) + "</small></div><time>" + DATE.format(new Date(n.at)) + "</time></li>").join("") + "</ul>" +
        (N.length > 6 ? '<button class="link-btn" type="button" data-nt-all>' + (all ? "Tunjuk kurang" : "Lihat semua (" + N.length + ")") + "</button>" : "")
        : '<p class="muted" style="margin:0">Tiada notifikasi lagi.</p>');
    box.onclick = e => {
      const li = e.target.closest("li.new[data-nt-i]");
      if (li) { const n = N[+li.dataset.ntI]; if (n) { read.push(n.key); try { localStorage.setItem(RKEY, JSON.stringify(read.slice(-400))); } catch {} window.renderSellerNotif(D); } }
      if (e.target.closest("[data-nt-all]")) { box.dataset.all = all ? "" : "1"; window.renderSellerNotif(D); }
    };
    box.onkeydown = e => { if ((e.key === "Enter" || e.key === " ") && e.target.matches("li.new")) { e.preventDefault(); e.target.click(); } };
    const paidNew = N.find(n => n.ic === "💸" && isNew(n));
    if (paidNew && !box.dataset.toasted) { box.dataset.toasted = "1"; BD.toast("💸 " + paidNew.title + ". " + paidNew.text, "good"); }
  };
  // dashboard mungkin sudah dimuatkan sebelum fail ini dibaca → papar terus
  try { if (typeof D !== "undefined" && D && D.seller && D.seller.status === "active") window.renderSellerNotif(D); } catch {}
})();
