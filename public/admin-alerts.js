// ---------- Notifikasi aktiviti admin: loceng, senarai & amaran ----------
(() => {
  const TYPES = {
    order:    { ic: "🧾", label: "Pesanan", view: "orders" },
    customer: { ic: "👤", label: "Pelanggan", view: "customers" },
    seller:   { ic: "🏪", label: "Seller", view: "sellers" },
    product:  { ic: "📦", label: "Produk", view: "sellers" },
    affiliate:{ ic: "🔗", label: "Affiliate", view: "affiliates" },
    complaint:{ ic: "💬", label: "Aduan", view: "complaints" },
    review:   { ic: "⭐", label: "Ulasan", view: "reviews" },
  };
  let uid = "", items = [], seen = 0, filter = "", timer = null, knownIds = new Set(), first = true, bannerClosed = false;
  const KEY = () => "iq_admin_seen_" + uid;
  // Status baca setiap notifikasi: ditekan → dibaca; kerja selesai (tiada lagi "Perlu tindakan") → dibaca automatik
  const RKEY = () => "iq_admin_read_" + uid, AKEY = () => "iq_admin_act_" + uid;
  let readIds = new Set(), actIds = new Set(), autoIds = new Set();
  const loadSets = () => {
    try { readIds = new Set(JSON.parse(localStorage.getItem(RKEY())) || []); } catch { readIds = new Set(); }
    try { actIds = new Set(JSON.parse(localStorage.getItem(AKEY())) || []); } catch { actIds = new Set(); }
    try { autoIds = new Set(JSON.parse(localStorage.getItem(AKEY() + "_auto")) || []); } catch { autoIds = new Set(); }
  };
  const saveSets = () => {
    try { localStorage.setItem(RKEY(), JSON.stringify([...readIds].slice(-800))); localStorage.setItem(AKEY(), JSON.stringify([...actIds].slice(-800))); localStorage.setItem(AKEY() + "_auto", JSON.stringify([...autoIds].slice(-800))); } catch {}
  };
  const markRead = list => { let ch = false; list.forEach(i => { if (i && !readIds.has(i.id)) { readIds.add(i.id); ch = true; } }); if (ch) { saveSets(); paint(); } };
  const isNew = i => new Date(i.at).getTime() > seen && !readIds.has(i.id);
  const ago = t => {
    const m = Math.round((Date.now() - new Date(t)) / 60000);
    if (m < 1) return "baru sahaja"; if (m < 60) return m + " min lalu";
    const h = Math.round(m / 60); if (h < 24) return h + " jam lalu";
    const d = Math.round(h / 24); return d < 7 ? d + " hari lalu" : DATE.format(new Date(t));
  };
  const unread = () => items.filter(isNew);

  function paint() {
    const u = unread(), n = u.length;
    $("#bellCount").textContent = n > 99 ? "99+" : n; $("#bellCount").hidden = !n;
    $("#bellBtn").classList.toggle("ring", n > 0);
    document.title = (n ? "(" + n + ") " : "") + "Admin | IQ Pro Digital";
    const counts = {}; u.forEach(i => (counts[i.type] = (counts[i.type] || 0) + 1));
    $("#alertFilters").innerHTML = [["", "Semua", n]].concat(Object.keys(TYPES).map(k => [k, TYPES[k].label, counts[k] || 0]))
      .map(([k, l, c]) => `<button type="button" data-af="${k}" class="${filter === k ? "active" : ""}">${l}${c ? ` <span>${c}</span>` : ""}</button>`).join("");
    const list = items.filter(i => !filter || i.type === filter);
    $("#alertList").innerHTML = list.length ? list.slice(0, 60).map(i => {
      const fresh = isNew(i), t = TYPES[i.type] || TYPES.order;
      return `<button type="button" class="alert-item${fresh ? " new" : ""}${i.action ? " act" : ""}" data-ai="${esc(i.id)}"><span class="ai-ic">${t.ic}</span>
        <span class="ai-txt"><b>${esc(i.title)}</b><small>${esc(i.detail || "")}</small>${i.action ? `<em>Perlu tindakan</em>` : ""}</span><time>${ago(i.at)}</time></button>`;
    }).join("") : '<p class="alert-empty">Tiada aktiviti dalam 30 hari terakhir.</p>';
    // Banner: hanya tugasan yang belum selesai (bilangan + butang senarai)
    const b = $("#alertBanner"), T = tasks || [];
    if (T.length && !bannerClosed) {
      const tc = {}; T.forEach(t => (tc[t.view] = (tc[t.view] || 0) + 1));
      const VN = { affiliates: "affiliate", sellers: "seller/produk", complaints: "aduan", reviews: "ulasan", activity: "seller tidak aktif" };
      b.hidden = false; b.classList.add("has-tasks");
      b.innerHTML = `<span class="ab-ic">📋</span><span><b>Tugasan hari ini: ${T.length} belum selesai</b><small>${Object.keys(tc).map(k => tc[k] + " " + (VN[k] || k)).join(" · ")}</small></span>` +
        `<button class="btn-sm solid" type="button" id="abOpen">Lihat tugasan</button><button class="ab-x" type="button" id="abClose" aria-label="Tutup">✕</button>`;
    } else b.hidden = true;
  }

  async function poll() {
    let data;
    try { data = await arpc("admin_activity", { p_days: 30 }); } catch (e) { return; }
    let bankQ = []; try { bankQ = await arpc("admin_affiliate_bank_queue"); } catch {}  // 07-kemaskini.sql
    items = [...(data || []), ...(bankQ || [])].sort((x, y) => new Date(y.at) - new Date(x.at));
    // Produk seller: tambah keputusan semakan automatik (⛔ / ⚠️ / ✅) dalam notifikasi
    const prodItems = items.filter(i => i.type === "product");
    if (prodItems.length && window.IQScreen) {
      try { if (!window.__sprods || prodItems.some(i => !window.__sprods.some(p => i.id.startsWith("p:" + p.id)))) window.__sprods = (await arpc("admin_seller_products")).filter(p => !p.archived_at); } catch {}
      prodItems.forEach(i => {
        const p = (window.__sprods || []).find(x => i.id.startsWith("p:" + x.id + ":")); if (!p) return;
        const r = IQScreen.scan(p); i.pid = p.id;
        i.detail = (i.detail || "") + " · " + IQScreen.line(r);
        if (r.verdict === "block") i.title = "⛔ Produk seller berisiko — semak segera";
      });
    }
    // Kerja sudah selesai (dulu "Perlu tindakan", kini tidak lagi) → tandakan dibaca automatik
    let changed = false;
    items.forEach(i => {
      if (i.action) {
        if (!actIds.has(i.id)) { actIds.add(i.id); changed = true; }
        // pernah selesai (dibaca automatik) tetapi kini perlu tindakan semula (cth: pemohon hantar semula dokumen) → baru semula
        if (autoIds.has(i.id)) { autoIds.delete(i.id); readIds.delete(i.id); changed = true; }
      } else if (actIds.has(i.id) && !readIds.has(i.id)) { readIds.add(i.id); autoIds.add(i.id); changed = true; }
    });
    // Notifikasi "Perlu tindakan" yang hilang dari senarai (cth: produk diluluskan) tidak perlu disimpan lagi
    const ids = new Set(items.map(i => i.id));
    actIds.forEach(id => { if (!ids.has(id) && !readIds.has(id)) { actIds.delete(id); changed = true; } });
    if (changed) saveSets();
    const fresh = items.filter(i => !knownIds.has(i.id) && isNew(i));
    if (!first && fresh.length) {
      const f = fresh[0], t = TYPES[f.type] || TYPES.order;
      toast(t.ic + " " + f.title + (fresh.length > 1 ? " (+" + (fresh.length - 1) + " lagi)" : "") + (f.detail ? " — " + f.detail : ""), "good");
      $("#bellBtn").classList.remove("shake"); void $("#bellBtn").offsetWidth; $("#bellBtn").classList.add("shake");
    }
    items.forEach(i => knownIds.add(i.id)); first = false; paint();
  }

  function markAll() { seen = Date.now(); try { localStorage.setItem(KEY(), String(seen)); } catch {} readIds = new Set(); saveSets(); paint(); }
  const toggle = open => {
    const p = $("#alertPanel"), was = !p.hidden, o = open ?? p.hidden; p.hidden = !o; $("#bellBtn").setAttribute("aria-expanded", o);
    // tutup panel → makluman biasa (pesanan, pelanggan, ulasan…) dikira dibaca;
    // yang "Perlu tindakan" kekal dalam kiraan loceng sehingga kerja selesai
    if (was && !o) markRead(items.filter(i => !i.action && isNew(i)));
  };

  $("#bellBtn").addEventListener("click", e => { e.stopPropagation(); toggle(); });
  // butang yang dilukis semula (cth: tab penapis) bukan "klik di luar panel"
  document.addEventListener("click", e => { if (e.target.isConnected && !e.target.closest(".alert-wrap")) toggle(false); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") toggle(false); });
  $("#alertReadAll").addEventListener("click", markAll);
  $("#alertFilters").addEventListener("click", e => { const b = e.target.closest("[data-af]"); if (b) { filter = b.dataset.af; paint(); } });
  $("#alertBanner").addEventListener("click", e => {
    if (e.target.id === "abOpen") openTasks();
    if (e.target.id === "abClose") { bannerClosed = true; $("#alertBanner").hidden = true; }
  });
  $("#alertList").addEventListener("click", async e => {
    const b = e.target.closest("[data-ai]"); if (!b) return;
    const i = items.find(x => x.id === b.dataset.ai); if (!i) return;
    markRead([i]); toggle(false); go(i);
  });
  // Buka item (notifikasi atau tugasan) di tempat yang betul
  function go(i) {
    // buka seller / affiliate / pesanan → semua notifikasi berkaitan dianggap dibaca
    markRead(items.filter(x => x.id === i.id || (i.seller_id && x.seller_id === i.seller_id) || (i.pid && x.pid === i.pid) || (i.ref && x.ref === i.ref)));
    show(i.view || TYPES[i.type].view);
    if (i.type === "seller" || i.type === "product") {
      if (i.seller_id && i.type === "seller") window.openSellerDetail?.(i.seller_id);
      else if (i.pid && window.openProductReview) setTimeout(() => window.openProductReview(i.pid), 300);
      else document.querySelector('#selSeg [data-sel="review"]')?.click();
    }
    if (i.type === "affiliate" && i.ref) setTimeout(() => window.openAffDetail?.(i.ref), 300);
    if (i.type === "order" && i.ref) { const s = $("#orderSearch"); if (s) { s.value = i.ref; s.dispatchEvent(new Event("input")); } }
    if (i.type === "complaint" && i.ref) setTimeout(() => window.openComplaintAdmin?.(i.ref), 300);
    if (i.type === "customer" && i.ref) { const s = $("#custSearch"); if (s) { s.value = i.ref; s.dispatchEvent(new Event("input")); } }
    if (i.type === "review" && i.ref) setTimeout(() => document.querySelector('#rvSeg [data-rvs="pending"]')?.click(), 300);
  }

  // ---------- Tugasan BELUM SELESAI: badge menu kekal selagi kerja belum dibuat ----------
  let tasks = null;
  const BADGE = { affiliates: "#affBadge", sellers: "#selBadge", complaints: "#cpBadge", reviews: "#rvBadge", activity: "#actBadge" };
  window.applyTaskBadges = () => {
    if (!tasks) return;
    Object.entries(BADGE).forEach(([v, sel]) => { const n = tasks.filter(t => t.view === v).length, el = $(sel); if (el) { el.hidden = !n; el.textContent = n; } });
  };
  let backToTasks = 0;
  async function pollTasks() {
    const before = tasks ? tasks.length : null;
    try { tasks = await arpc("admin_pending_tasks"); } catch { return; }   // 07-kemaskini.sql
    window.applyTaskBadges(); paint();
    // tugasan dibuka dari senarai & kini selesai → kembali ke senarai tugasan (dalam masa 15 minit)
    if (backToTasks && before != null && tasks.length < before && Date.now() - backToTasks < 15 * 6e4) {
      backToTasks = 0;
      setTimeout(() => { if (!document.querySelector("dialog[open]")) openTasks(); }, 500);
    }
  }
  window.refreshAdminTasks = () => { poll(); pollTasks(); };
  const GROUP = [["affiliates", "🔗 Affiliate"], ["sellers", "🏪 Seller & produk"], ["complaints", "💬 Aduan"], ["reviews", "⭐ Ulasan"], ["activity", "🔴 Ahli tidak aktif"]];
  function openTasks() {
    let d = $("#taskDialog");
    if (!d) {
      d = document.createElement("dialog"); d.id = "taskDialog"; d.className = "sheet task-sheet";
      d.innerHTML = '<div class="sheet-head"><h2>📋 Tugasan belum selesai</h2><button type="button" data-tx aria-label="Tutup">✕</button></div><div class="sheet-body" id="taskBody"></div>';
      document.body.appendChild(d);
      d.addEventListener("click", e => {
        if (e.target.closest("[data-tx]") || e.target === d) return d.close();
        const b = e.target.closest("[data-tk]"); if (!b) return;
        const t = tasks.find(x => x.key === b.dataset.tk); if (!t) return;
        d.close(); backToTasks = Date.now(); go(t.type === "product" ? { ...t, pid: t.pid } : t);
      });
    }
    const list = tasks || [];
    $("#taskBody").innerHTML = !list.length ? '<p class="alert-empty">🎉 Tiada tugasan tertunggak. Semua kerja sudah selesai.</p>' :
      '<p class="muted" style="margin:0 0 12px">Senarai ini dikemas kini sendiri. Setiap tugasan hilang sebaik sahaja kerja itu selesai.</p>' +
      GROUP.filter(([v]) => list.some(t => t.view === v)).map(([v, label]) => {
        const g = list.filter(t => t.view === v);
        return '<section class="tk-group"><h3>' + label + ' <span class="nav-badge">' + g.length + "</span></h3>" + g.map(t =>
          '<button type="button" class="tk-item" data-tk="' + esc(t.key) + '"><span class="tk-txt"><b>' + esc(t.title) + "</b><small>" + esc(t.detail || "") + "</small></span>" +
          '<span class="tk-meta">' + (t.at ? "<time>" + ago(t.at) + "</time>" : "") + '<span class="tk-go">Buka →</span></span></button>').join("") + "</section>";
      }).join("");
    d.showModal();
  }
  window.openAdminTasks = openTasks;

  window.startAdminAlerts = id => {
    uid = id || "admin"; loadSets();
    let v = 0; try { v = +localStorage.getItem(KEY()) || 0; } catch {}
    // kali pertama: anggap aktiviti 7 hari terakhir sebagai baru
    seen = v || Date.now() - 7 * 864e5;
    poll(); pollTasks(); clearInterval(timer); timer = setInterval(() => { poll(); pollTasks(); }, 60000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { poll(); pollTasks(); } });
  };
  window.refreshAdminAlerts = () => { poll(); pollTasks(); };
  // Buka aduan / seller / affiliate / produk dari mana-mana menu → notifikasi berkaitan dikira dibaca
  window.markAlertsRead = sel => markRead(items.filter(x => (sel.ref && x.ref === sel.ref) || (sel.seller_id && x.seller_id === sel.seller_id) || (sel.pid && (x.pid === sel.pid || String(x.id).startsWith("p:" + sel.pid + ":")))));
})();
