// Fail produk berbilang dalam kotak yang sama: fail pertama (input asal) + sehingga 4 fail lagi (jumlah 5).
// Digunakan dalam borang produk seller (seller.js) dan admin (admin.js).
//   const xf = ExtraFiles(boxElement, { accept: ".pdf,.zip", maxMB: 500 });
//   xf.set(product)            -> isi fail sedia ada (product.extra_files)
//   xf.changed(product)        -> true jika ada fail ditambah / dibuang
//   await xf.values(uploadFn)  -> muat naik fail baharu, pulangkan [{path, name}]
//   xf.removed(product, list)  -> laluan fail lama yang sudah dibuang
window.ExtraFiles = function (box, opts = {}) {
  const MAX = 4, maxMB = opts.maxMB || 500, accept = opts.accept || "";
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const safe = n => String(n || "fail").normalize("NFKD").replace(/[^\w.\-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(-120) || "fail";
  const size = b => (b >= 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB");
  let keep = [], adds = [];

  box.classList.add("xf");
  box.innerHTML =
    '<ul class="xf-list"></ul>' +
    '<input type="file" class="xf-input" multiple hidden' + (accept ? ' accept="' + esc(accept) + '"' : "") + ">" +
    '<button type="button" class="xf-add"></button><p class="xf-err" hidden></p>';
  const list = box.querySelector(".xf-list"), input = box.querySelector(".xf-input"), addBtn = box.querySelector(".xf-add"), err = box.querySelector(".xf-err");

  function render() {
    const n = keep.length + adds.length;
    list.innerHTML = keep.map((f, i) => '<li><span class="xf-ic">📄</span><span class="xf-name">' + esc(f.name) + '</span><button type="button" class="xf-x" data-k="' + i + '" aria-label="Buang">✕</button></li>').join("") +
      adds.map((f, i) => '<li class="new"><span class="xf-ic">📄</span><span class="xf-name">' + esc(f.name) + '</span><span class="xf-meta">' + size(f.size) + '</span><button type="button" class="xf-x" data-a="' + i + '" aria-label="Buang">✕</button></li>').join("");
    list.hidden = !n;
    addBtn.textContent = n >= MAX ? "Maksimum 5 fail" : "+ Tambah fail lagi · " + (n + 1) + "/5";
    addBtn.disabled = n >= MAX;
  }
  function flash(msg) { err.textContent = msg; err.hidden = !msg; }

  addBtn.addEventListener("click", () => { flash(""); input.click(); });
  input.addEventListener("change", () => {
    const room = MAX - keep.length - adds.length, files = [...input.files];
    const big = files.filter(f => f.size > maxMB * 1048576);
    const ok = files.filter(f => f.size <= maxMB * 1048576 && f.size > 0);
    adds.push(...ok.slice(0, room));
    const msgs = [];
    if (big.length) msgs.push(big.length + " fail melebihi " + maxMB + "MB dan tidak ditambah.");
    if (ok.length > room) msgs.push("Maksimum 5 fail bagi setiap produk.");
    flash(msgs.join(" ")); input.value = ""; render();
  });
  list.addEventListener("click", e => {
    const x = e.target.closest(".xf-x"); if (!x) return;
    if (x.dataset.k != null) keep.splice(+x.dataset.k, 1); else adds.splice(+x.dataset.a, 1);
    flash(""); render();
  });

  const orig = p => (Array.isArray(p?.extra_files) ? p.extra_files : []).filter(f => f && f.path);
  return {
    set(p) { keep = orig(p).map(f => ({ path: f.path, name: f.name || f.path.split("/").pop() })); adds = []; input.value = ""; flash(""); render(); },
    changed(p) { const o = orig(p); return adds.length > 0 || keep.length !== o.length || keep.some((f, i) => f.path !== o[i].path); },
    count() { return keep.length + adds.length; },
    async values(uploadFn) {
      const out = keep.map(f => ({ path: f.path, name: f.name }));
      for (const f of adds) out.push({ path: await uploadFn(f), name: safe(f.name) });
      return out;
    },
    removed(p, final) { const now = new Set((final || keep).map(f => f.path)); return orig(p).map(f => f.path).filter(x => !now.has(x)); },
  };
};
