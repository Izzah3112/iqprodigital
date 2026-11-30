// IQ Pro Digital — dwibahasa BM / EN
// Teks asal website dalam BM. Bila pengguna pilih EN, teks dipadankan dengan kamus (i18n-en.js)
// dan diterjemah terus dalam halaman — termasuk teks yang dijana oleh JavaScript dan mesej pelayan.
(function () {
  const KEY = "iq_lang";
  let lang = "ms";
  try { lang = localStorage.getItem(KEY) === "en" ? "en" : "ms"; } catch {}
  const DICT = window.I18N_EN || {}, RX = window.I18N_EN_RX || [];
  const en = lang === "en";
  const norm = s => s.replace(/\s+/g, " ").trim();
  const missing = (window.__i18nMissing = new Set()), produced = new Set();

  function look(k) {
    let out = DICT[k];
    if (out == null) {
      // cuba tanpa tanda baca di hujung (":", "…", ".", "!")
      const m = k.match(/^(.*?)([:.…!?]+)$/);
      if (m && DICT[m[1]] != null) out = DICT[m[1]] + m[2];
    }
    if (out == null) for (const [re, rep] of RX) { if (re.test(k)) { out = k.replace(re, rep); break; } }
    if (out == null && /( · | — |, )/.test(k)) {
      // teks bercantum: "Pendidikan · Matematik · Tahun 1–6" → terjemah setiap bahagian
      let changed = false;
      const parts = k.split(/( · | — |, )/).map((x, i) => { if (i % 2) return x; const y = x ? look(x) : x; if (y != null && y !== x) { changed = true; return y; } return x; });
      if (changed) out = parts.join("");
    }
    return out;
  }
  function t(s) {
    if (!en || s == null) return s;
    const raw = String(s), k = norm(raw);
    if (!k || produced.has(k)) return raw;
    const out = look(k);
    if (out == null) { if (/[a-z]{3}/i.test(k) && !/@|^https?:|^[\w-]+\.(js|css|html|png|pdf|zip)$/i.test(k)) missing.add(k); return raw; }
    produced.add(norm(String(out)));
    const lead = raw.match(/^\s*/)[0], trail = raw.match(/\s*$/)[0];
    return lead + out + trail;
  }

  const SKIP = "script,style,textarea,code,pre,[data-noi18n],.pd-desc,.rv-body,.cp-body,.lang-switch,h3[data-detail],.product-info > p,.cart-title,.pd-info h2,.st-hero-body h2,.st-hero-body p,.lib-item h3,.rv-prod";
  const ATTRS = ["placeholder", "title", "aria-label", "alt"];
  // <option> tanpa value: kekalkan nilai asal (BM) supaya data yang dihantar tidak berubah
  const keepVal = el => { if (el && el.tagName === "OPTION" && !el.hasAttribute("value")) el.setAttribute("value", el.textContent); };
  function doEl(el) {
    keepVal(el);
    for (const a of ATTRS) { const v = el.getAttribute && el.getAttribute(a); if (v) { const n = t(v); if (n !== v) el.setAttribute(a, n); } }
    if (el.tagName === "INPUT" && /^(button|submit)$/i.test(el.type) && el.value) { const n = t(el.value); if (n !== el.value) el.value = n; }
  }
  function walk(root) {
    if (!en || !root) return;
    if (root.nodeType === 3) { const p = root.parentElement; if (p && !p.closest(SKIP)) { keepVal(p); const n = t(root.nodeValue); if (n !== root.nodeValue) root.nodeValue = n; } return; }
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    if (root.nodeType === 1) { if (root.closest(SKIP)) return; doEl(root); }
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: n => n.nodeType === 1 && n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    let n; while ((n = tw.nextNode())) {
      if (n.nodeType === 3) { keepVal(n.parentElement); const v = t(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; }
      else doEl(n);
    }
  }

  if (en) {
    document.documentElement.lang = "en";
    // tarikh & masa dalam English
    const fix = l => (!l || /^ms/i.test(String(l))) ? "en-MY" : l;
    const DTF = Intl.DateTimeFormat;
    const P = function (l, o) { return new DTF(fix(l), o); };
    P.prototype = DTF.prototype; P.supportedLocalesOf = DTF.supportedLocalesOf; Intl.DateTimeFormat = P;
    ["toLocaleDateString", "toLocaleString", "toLocaleTimeString"].forEach(fn => {
      const orig = Date.prototype[fn]; Date.prototype[fn] = function (l, o) { return orig.call(this, fix(l), o); };
    });
    // dialog pelayar
    ["alert", "confirm", "prompt"].forEach(fn => { const o = window[fn]; window[fn] = (m, ...r) => o.call(window, t(m), ...r); });
    // terjemah semasa halaman dibina & bila kandungan berubah
    let busy = false;
    new MutationObserver(list => {
      if (busy) return; busy = true;
      try {
        for (const m of list) {
          if (m.type === "childList") m.addedNodes.forEach(walk);
          else if (m.type === "characterData") walk(m.target);
          else if (m.type === "attributes") { const el = m.target; if (!el.closest || !el.closest(SKIP)) doEl(el); }
        }
      } finally { busy = false; }
    }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    document.addEventListener("DOMContentLoaded", () => { walk(document.head); walk(document.body); });
  }

  // ---------- butang BM | EN ----------
  function setLang(l) { try { localStorage.setItem(KEY, l); } catch {} location.reload(); }
  function addSwitch() {
    if (document.querySelector(".lang-switch")) return;
    const box = document.createElement("div");
    box.className = "lang-switch"; box.setAttribute("role", "group"); box.setAttribute("aria-label", en ? "Language" : "Bahasa");
    box.innerHTML = '<button type="button" data-lang="ms"' + (en ? "" : ' class="on" aria-pressed="true"') + ' title="Bahasa Melayu">BM</button>' +
      '<button type="button" data-lang="en"' + (en ? ' class="on" aria-pressed="true"' : "") + ' title="English">EN</button>';
    box.addEventListener("click", e => { const b = e.target.closest("[data-lang]"); if (b && b.dataset.lang !== lang) setLang(b.dataset.lang); });
    const host = document.querySelector(".site-header .header-actions") || document.querySelector(".site-header .header-inner, .site-header > div") ||
      document.querySelector(".admin-side .side-foot") || null;
    if (host) host.prepend(box); else { box.classList.add("floating"); document.body.appendChild(box); }
  }
  document.addEventListener("DOMContentLoaded", addSwitch);

  window.i18n = { lang, en, t, set: setLang, missing };
})();
