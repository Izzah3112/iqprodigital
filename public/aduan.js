// IQ Pro Digital — komponen aduan yang dikongsi (akaun pelanggan, seller, admin)
(function () {
  const { sb, esc } = BD;
  const STATUS = { open: "Baru", referred: "Dirujuk kepada seller", answered: "Telah dibalas", resolved: "Selesai", closed: "Ditutup" };
  const PILL = { open: "pending", referred: "referred", answered: "approved", resolved: "paid", closed: "refunded" };
  const TYPES = { file: "Fail tidak boleh dibuka / rosak", license: "License key / app tidak berfungsi", content: "Isi tidak sama dengan penerangan", access: "Tidak dapat akses / muat turun", other: "Lain-lain" };
  const DT = new Intl.DateTimeFormat("ms-MY", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const MAX = 5 * 1024 * 1024;

  const pill = c => '<span class="pill ' + (PILL[c.status] || "") + '">' + (STATUS[c.status] || c.status) + "</span>" + (c.late ? ' <span class="pill late">Lewat</span>' : "");

  // Baki masa balasan seller (2 hari bekerja)
  const span = ms => { const h = Math.max(1, Math.round(Math.abs(ms) / 36e5)); return h >= 24 ? Math.floor(h / 24) + " hari" + (h % 24 ? " " + (h % 24) + " jam" : "") : h + " jam"; };
  const due = c => {
    if (c.status !== "referred" || !c.due_at) return "";
    if (c.seller_replied_at) return '<span class="cp-due ok">Seller sudah membalas</span>';
    const ms = new Date(c.due_at) - Date.now();
    return ms < 0 ? '<span class="cp-due bad">Lewat ' + span(ms) + "</span>" : '<span class="cp-due' + (ms < 864e5 ? " warn" : "") + '">Baki ' + span(ms) + " untuk seller membalas</span>";
  };

  const who = (m, viewer, c) => m.role === "customer" ? (viewer === "customer" ? "Anda" : "Pelanggan" + (c.customer && c.customer.name ? " · " + c.customer.name : ""))
    : m.role === "seller" ? (viewer === "seller" ? "Anda (seller)" : "Seller" + (c.store_name ? " · " + c.store_name : ""))
    : m.role === "admin" ? (viewer === "admin" ? "Admin" : "IQ Pro Digital") : "Sistem";

  const files = m => (m.files || []).length ? '<div class="cp-files">' + m.files.map(f => '<button type="button" class="btn-sm" data-cfile="' + esc(f.path) + '" data-cname="' + esc(f.name) + '">📎 ' + esc(f.name) + "</button>").join("") + '</div><div class="cp-preview" hidden></div>' : "";

  const host = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
  const links = m => (m.links || []).length ? '<div class="cp-links">' + m.links.map(l => '<div class="cp-link"><a href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer"><span class="cp-link-ic">🔗</span><span><b>' + esc(l.label) + "</b><small>" + esc(host(l.url)) + '</small></span><span class="cp-link-go">Buka ↗</span></a>' +
    '<button type="button" class="btn-sm" data-copylink="' + esc(l.url) + '">Salin</button></div>').join("") + "</div>" : "";

  // Ruang "Kongsi pautan baharu" untuk borang balasan admin / seller
  const akaunUrl = () => { try { return new URL("akaun.html", location.href).href.split("#")[0].split("?")[0]; } catch { return ""; } };
  const shareFields = c => '<details class="cp-share"><summary>🔗 Kongsi pautan baharu kepada pelanggan</summary>' +
    '<div class="cp-share-quick"><span class="hint">Pantas:</span><button type="button" class="chip-btn" data-sharefill="akaun">Muat turun semula (Akaun saya)</button>' +
    (c && c.type === "license" ? '<button type="button" class="chip-btn" data-sharefill="akaun-key">License key (Akaun saya)</button>' : "") + "</div>" +
    '<div class="cp-share-row"><input name="link_label" maxlength="80" placeholder="Nama pautan — cth: Fail PDF baharu"><input name="link_url" type="url" inputmode="url" placeholder="https://…"></div>' +
    '<p class="hint" style="margin:0">Contoh: pautan Google Drive fail ganti, video cara guna, atau halaman muat turun semula. Pautan mesti bermula dengan https://</p></details>';
  const readLinks = f => {
    const url = (f.link_url && f.link_url.value || "").trim(), label = (f.link_label && f.link_label.value || "").trim();
    if (!url) return [];
    if (!/^https:\/\/\S+$/i.test(url)) throw new Error("Pautan mesti bermula dengan https:// (tanpa ruang).");
    return [{ url, label: label || "Pautan" }];
  };

  const thread = (c, viewer) => '<div class="cp-thread">' + (c.messages || []).map(m => m.role === "system"
    ? '<div class="cp-sys">' + esc(m.body) + " · " + DT.format(new Date(m.at)) + (m.internal && viewer === "admin" ? " · tidak dilihat pelanggan" : "") + "</div>"
    : '<div class="cp-msg ' + (m.role === viewer ? "mine" : m.role) + (m.internal ? " internal" : "") + '"><div class="cp-meta"><b>' + esc(who(m, viewer, c)) + "</b> · " + DT.format(new Date(m.at)) +
      (m.internal ? ' · <span class="cp-int">Nota dalaman (admin ↔ seller)</span>' : "") + '</div><div class="cp-body">' + esc(m.body).replace(/\n/g, "<br>") + "</div>" + links(m) + files(m) + "</div>").join("") + "</div>";

  // Muat naik lampiran ke bucket peribadi complaint-files (complaints/<id pengguna>/…)
  async function upload(input) {
    const list = Array.from((input && input.files) || []);
    if (!list.length) return [];
    if (list.length > 4) throw new Error("Maksimum 4 lampiran.");
    for (const f of list) {
      if (f.size > MAX) throw new Error(f.name + " melebihi 5MB.");
      if (!/^image\//.test(f.type) && f.type !== "application/pdf") throw new Error(f.name + ": hanya gambar (JPG/PNG) atau PDF.");
    }
    const s = await BD.session(), out = [];
    for (const f of list) {
      const path = "complaints/" + s.user.id + "/" + Date.now() + "-" + f.name.replace(/[^\w.\-]+/g, "_").slice(-60);
      const { error } = await sb.storage.from("complaint-files").upload(path, f, { upsert: false, contentType: f.type });
      if (error) throw new Error("Lampiran gagal dimuat naik: " + error.message);
      out.push({ path, name: f.name });
    }
    return out;
  }

  // Klik lampiran → pratonton dalam thread (pautan sah 5 minit)
  document.addEventListener("click", async e => {
    const b = e.target.closest("[data-cfile]"); if (!b) return;
    const box = b.parentElement.nextElementSibling; if (!box) return;
    if (!box.hidden && box.dataset.path === b.dataset.cfile) { box.hidden = true; return; }
    box.hidden = false; box.dataset.path = b.dataset.cfile; box.innerHTML = '<p class="muted">Membuka lampiran…</p>';
    const { data, error } = await sb.storage.from("complaint-files").createSignedUrl(b.dataset.cfile, 300);
    if (error || !data) { box.innerHTML = '<p class="flag">' + esc(error ? error.message : "Lampiran tidak dapat dibuka.") + "</p>"; return; }
    const url = data.signedUrl, pdf = /\.pdf$/i.test(b.dataset.cname) || /^data:application\/pdf/.test(url);
    box.innerHTML = (pdf ? '<iframe src="' + esc(url) + '" title="' + esc(b.dataset.cname) + '"></iframe>' : '<img src="' + esc(url) + '" alt="' + esc(b.dataset.cname) + '">') +
      (/^https?:/.test(url) ? '<a class="link-btn" href="' + esc(url) + '" target="_blank" rel="noopener">Buka saiz penuh ↗</a>' : "");
  });

  document.addEventListener("click", async e => {
    const cp = e.target.closest("[data-copylink]");
    if (cp) { if (await BD.copyText(cp.dataset.copylink)) BD.toast("Pautan disalin.", "good"); else BD.toast("Salin secara manual: " + cp.dataset.copylink); return; }
    const q = e.target.closest("[data-sharefill]"); if (!q) return;
    const f = q.closest("form"); if (!f) return;
    f.link_url.value = akaunUrl();
    f.link_label.value = q.dataset.sharefill === "akaun-key" ? "Lihat license key anda (Akaun saya)" : "Muat turun semula di Akaun saya";
    if (!f.body.value.trim()) f.body.value = q.dataset.sharefill === "akaun-key" ? "License key anda boleh dilihat dan disalin di Akaun saya. Klik pautan di bawah." : "Fail telah dikemas kini. Sila muat turun semula melalui pautan di bawah.";
  });

  window.Aduan = { STATUS, TYPES, pill, due, thread, upload, shareFields, readLinks };
})();
