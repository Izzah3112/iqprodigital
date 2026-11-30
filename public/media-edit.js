// IQ Pro Digital — editor pratonton produk (galeri, video YouTube, pautan demo) untuk admin & seller
(function () {
  const { esc, imageUrl } = BD;
  const MAX = 6, MAX_MB = 5;

  BD.mediaEditor = function (box) {
    let keep = [], added = [];   // keep: laluan sedia ada · added: File baharu
    box.innerHTML =
      '<div class="me-wrap">' +
        '<h3 class="set-h">🎬 Pratonton produk <span class="hint">bantu pelanggan yakin sebelum membeli · pilihan</span></h3>' +
        '<div class="field"><span>Galeri gambar <span class="hint">maks ' + MAX + ' gambar · contoh muka surat, screenshot, mockup · JPG/PNG/WebP ≤ ' + MAX_MB + 'MB</span></span>' +
          '<div class="me-gallery"></div><input type="file" class="me-file" accept="image/png,image/jpeg,image/webp" multiple></div>' +
        '<label class="field"><span>Video pratonton (YouTube) <span class="hint">boleh guna video "Unlisted" · cth. https://youtu.be/abc123</span></span>' +
          '<input class="me-video" type="url" inputmode="url" placeholder="https://www.youtube.com/watch?v=…"><small class="me-vmsg"></small></label>' +
        '<label class="field"><span>Pautan demo / cuba percuma <span class="hint">untuk game/app: versi percubaan yang boleh dimainkan · https://</span></span>' +
          '<input class="me-demo" type="url" inputmode="url" placeholder="https://demo-anda.netlify.app"></label>' +
      "</div>";
    const gal = box.querySelector(".me-gallery"), file = box.querySelector(".me-file"), video = box.querySelector(".me-video"), demo = box.querySelector(".me-demo"), vmsg = box.querySelector(".me-vmsg");

    const paint = () => {
      gal.innerHTML = keep.map((p, i) => '<span class="me-thumb"><img src="' + esc(imageUrl(p)) + '" alt=""><button type="button" data-k="' + i + '" aria-label="Buang gambar">✕</button></span>').join("") +
        added.map((f, i) => '<span class="me-thumb new"><img src="' + esc(URL.createObjectURL(f)) + '" alt=""><button type="button" data-a="' + i + '" aria-label="Buang gambar">✕</button></span>').join("") +
        (keep.length + added.length ? "" : '<span class="hint">Belum ada gambar galeri.</span>');
      file.disabled = keep.length + added.length >= MAX;
    };
    const vcheck = () => {
      const v = video.value.trim(), id = BD.ytId(v);
      vmsg.innerHTML = !v ? "" : id ? '<img src="https://i.ytimg.com/vi/' + esc(id) + '/default.jpg" alt=""> ✓ Video YouTube dikenal pasti' : '<span class="flag">Bukan pautan YouTube yang sah.</span>';
    };
    gal.addEventListener("click", e => {
      const k = e.target.closest("[data-k]"), a = e.target.closest("[data-a]");
      if (k) keep.splice(Number(k.dataset.k), 1);
      if (a) added.splice(Number(a.dataset.a), 1);
      if (k || a) paint();
    });
    file.addEventListener("change", () => {
      for (const f of Array.from(file.files)) {
        if (keep.length + added.length >= MAX) { BD.toast("Maksimum " + MAX + " gambar galeri.", "bad"); break; }
        if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { BD.toast(f.name + ": hanya JPG, PNG atau WebP.", "bad"); continue; }
        if (f.size > MAX_MB * 1024 * 1024) { BD.toast(f.name + " melebihi " + MAX_MB + "MB.", "bad"); continue; }
        added.push(f);
      }
      file.value = ""; paint();
    });
    video.addEventListener("input", vcheck);

    return {
      set(p) { keep = [...(p?.gallery || [])]; added = []; video.value = p?.video_url || ""; demo.value = p?.demo_url || ""; paint(); vcheck(); },
      // Sahkan dahulu sebelum muat naik apa-apa
      validate() {
        const v = video.value.trim(), d = demo.value.trim();
        if (v && !BD.ytId(v)) throw new Error("Video pratonton mesti pautan YouTube (cth. https://youtu.be/abc123).");
        if (d && !/^https:\/\/\S+$/i.test(d)) throw new Error("Pautan demo mesti bermula dengan https://");
      },
      // upload(file) → laluan dalam bucket product-images
      async values(upload) {
        const paths = [...keep];
        for (const f of added) paths.push(await upload(f));
        return { gallery: paths, video_url: video.value.trim() || null, demo_url: demo.value.trim() || null };
      },
      changed(p) {
        return added.length > 0 || JSON.stringify(keep) !== JSON.stringify(p?.gallery || []) ||
          (video.value.trim() || null) !== (p?.video_url || null) || (demo.value.trim() || null) !== (p?.demo_url || null);
      },
    };
  };
})();
