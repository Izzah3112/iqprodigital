// IQ Pro Digital — Semakan pantas penyata bank (panel admin)
// Baca teks penyata (PDF terus / gambar melalui OCR) dan cari no. akaun & nama pemegang.
// Ini BANTUAN sahaja — keputusan "Sahkan bank" tetap dibuat oleh admin.
(() => {
  const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/pdf.min.mjs";
  const PDFJS_WORKER = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/pdf.worker.min.mjs";
  const TESS = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
  const cache = new Map();
  let pdfLib = null, tessLoad = null;

  const loadScript = src => new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => no(new Error("Gagal memuatkan alat semakan.")); document.head.appendChild(s); });
  const getPdf = async () => { if (!pdfLib) { pdfLib = await import(PDFJS); pdfLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER; } return pdfLib; };
  const getTess = () => (window.Tesseract ? Promise.resolve(window.Tesseract) : (tessLoad = tessLoad || loadScript(TESS).then(() => window.Tesseract)));

  async function ocr(image) {
    const T = await getTess();
    const { data } = await T.recognize(image, "eng");
    return data.text || "";
  }
  const svgText = url => { try { const raw = decodeURIComponent(url.split(",").slice(1).join(",")); return [...raw.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(m => m[1]).join("\n"); } catch { return ""; } };

  async function readText(url, isPdf) {
    if (/^data:image\/svg/.test(url)) return { text: svgText(url), how: "teks dokumen" };
    if (isPdf) {
      const lib = await getPdf();
      const doc = await lib.getDocument({ url }).promise;
      let text = "";
      for (let i = 1; i <= Math.min(doc.numPages, 3); i++) {
        const pg = await doc.getPage(i), tc = await pg.getTextContent();
        text += tc.items.map(t => t.str + (t.hasEOL ? "\n" : " ")).join("") + "\n";
      }
      if (text.replace(/\s/g, "").length > 30) return { text, how: "teks PDF" };
      // PDF imbasan (gambar) → lukis halaman 1 dan baca dengan OCR
      const pg = await doc.getPage(1), vp = pg.getViewport({ scale: 2 }), c = document.createElement("canvas");
      c.width = vp.width; c.height = vp.height;
      await pg.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
      return { text: await ocr(c), how: "OCR (PDF imbasan)" };
    }
    return { text: await ocr(url), how: "OCR gambar" };
  }

  // Huruf yang sering tersalah baca oleh OCR dalam nombor
  const fixDigits = t => t.replace(/[0-9OoIl|SB]+/g, m => /\d/.test(m) ? m.replace(/[Oo]/g, "0").replace(/[Il|]/g, "1").replace(/S/g, "5").replace(/B/g, "8") : m);
  const norm = t => String(t || "").toUpperCase().replace(/\b(BINTI|BIN|BT|A\/L|A\/P|SDN|BHD)\b/g, " ").replace(/[^A-Z ]/g, " ").replace(/\s+/g, " ").trim();

  function match(text, accNo, holder) {
    const exp = String(accNo || "").replace(/\D/g, "");
    const lines = fixDigits(text).split(/\n/);
    const runs = lines.flatMap(l => (l.replace(/(\d)[\s\-–.]+(?=\d)/g, "$1").match(/\d{4,}/g) || []));
    let acc = "notfound", near = null;
    if (exp.length >= 6) {
      if (runs.some(r => r.includes(exp))) acc = "exact";
      else {
        for (const r of runs) {
          if (r.length < exp.length) continue;
          for (let i = 0; i + exp.length <= r.length; i++) {
            const w = r.slice(i, i + exp.length); let diff = 0;
            for (let k = 0; k < exp.length && diff < 2; k++) if (w[k] !== exp[k]) diff++;
            if (diff === 1) { acc = "near"; near = w; break; }
          }
          if (acc === "near") break;
        }
        if (acc === "notfound" && runs.some(r => r.endsWith(exp.slice(-4))) ) acc = "last4";
      }
    }
    const H = norm(holder), T = norm(text);
    const toks = H.split(" ").filter(w => w.length >= 3);
    const hit = toks.filter(w => T.includes(w)).length;
    const name = !toks.length ? "na" : hit === toks.length ? "exact" : hit >= Math.ceil(toks.length / 2) ? "partial" : "notfound";
    return { acc, near, name, exp, found: runs.slice(0, 8) };
  }

  // key unik untuk cache; getUrl() pulangkan { url, isPdf }
  window.IQBankScan = {
    async run(key, getUrl, accNo, holder) {
      if (cache.has(key)) return cache.get(key);
      const p = (async () => {
        try { const { url, isPdf } = await getUrl(); const r = await readText(url, isPdf); return { ok: true, how: r.how, ...match(r.text, accNo, holder) }; }
        catch (e) { return { ok: false, error: e.message || String(e) }; }
      })();
      cache.set(key, p);
      const out = await p; if (!out.ok) cache.delete(key); return out;
    },
    peek: key => cache.get(key),
    html(r, accNo) {
      if (!r) return `<div class="bscan wait"><b>⚡ Semakan pantas penyata bank</b><p>Sedang membaca penyata… (gambar mungkin ambil 5–20 saat)</p></div>`;
      if (!r.ok) return `<div class="bscan na"><b>⚡ Semakan pantas penyata bank</b><p>Tidak dapat membaca penyata secara automatik (${esc(r.error)}). Sila semak secara manual.</p><button class="btn-sm" type="button" data-bscan-retry>Cuba lagi</button></div>`;
      const A = { exact: ["ok", "✓", "No. akaun <b>" + esc(r.exp) + "</b> dijumpai dalam penyata"],
        near: ["warn", "!", "Hampir sama: penyata tunjuk <b>" + esc(r.near) + "</b>, borang <b>" + esc(r.exp) + "</b> (beza 1 digit — mungkin salah baca, semak dengan mata)"],
        last4: ["warn", "!", "Hanya 4 digit akhir (<b>" + esc(r.exp.slice(-4)) + "</b>) dijumpai — penyata mungkin menyorok nombor penuh"],
        notfound: ["bad", "✕", "No. akaun <b>" + esc(r.exp || accNo || "—") + "</b> TIDAK dijumpai dalam penyata"] }[r.acc];
      const N = { exact: ["ok", "✓", "Nama pemegang akaun dijumpai dalam penyata"], partial: ["warn", "!", "Sebahagian nama pemegang dijumpai"],
        notfound: ["bad", "✕", "Nama pemegang akaun tidak dijumpai dalam penyata"], na: ["na", "…", "Nama pemegang tidak diisi"] }[r.name];
      const all = r.acc === "exact" && r.name === "exact", bad = r.acc === "notfound";
      return `<div class="bscan ${all ? "ok" : bad ? "bad" : "warn"}"><b>⚡ Semakan pantas penyata bank</b>
        <ul><li class="${A[0]}"><span>${A[1]}</span>${A[2]}</li><li class="${N[0]}"><span>${N[1]}</span>${N[2]}</li></ul>
        <p class="hint">${all ? "Padan. Lihat penyata sekali imbas, kemudian tekan <b>Sahkan bank</b>." : bad ? "Jangan sahkan dahulu — semak penyata atau minta seller/affiliate muat naik penyata yang betul." : "Semak penyata dengan teliti sebelum mengesahkan."} <span class="muted">(dibaca melalui ${esc(r.how)} · bantuan sahaja, bukan pengesahan muktamad)</span></p></div>`;
    },
  };
})();
