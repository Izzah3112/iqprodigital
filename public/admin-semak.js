// IQ Pro Digital — semakan automatik produk seller (ringkasan + saringan undang-undang & kesesuaian)
// Saringan kata kunci sahaja: ia membantu admin, bukan pengganti semakan manual atau nasihat undang-undang.
window.IQScreen = (() => {
  const EN = (() => { try { return localStorage.getItem("iq_lang") === "en"; } catch { return false; } })();
  const T = (ms, en) => (EN ? en : ms);
  const W = s => s.split("|");
  // sev: block = kemungkinan besar dilarang · warn = perlu semak manual
  const RULES = [
    { id: "sex", sev: "block", label: T("Kandungan seksual / lucah", "Sexual / obscene content"), law: T("Akta Komunikasi dan Multimedia 1998 (s.233) · Kanun Keseksaan (s.292)", "Communications and Multimedia Act 1998 (s.233) · Penal Code (s.292)"),
      words: W("seks|sex|sexy|seksi|lucah|porn|porno|pornografi|bogel|telanjang|nude|nudes|nsfw|xxx|erotik|erotic|hentai|onlyfans|berahi|ghairah|video panas|gambar panas|escort|pelacur|prostitute|fetish|bdsm|lingerie|camgirl"), extra: [/(^|[^0-9])18\s*\+/, /\b21\s*\+/] },
    { id: "gamble", sev: "block", label: T("Perjudian / taruhan", "Gambling / betting"), law: T("Akta Rumah Judi Terbuka 1953 · Akta Pertaruhan 1953", "Common Gaming Houses Act 1953 · Betting Act 1953"),
      words: W("judi|berjudi|gambling|gamble|casino|kasino|togel|sports toto|magnum 4d|ramalan 4d|nombor ekor|sportsbook|taruhan|pertaruhan|betting|bet online|mesin slot|slot online|slot game|jackpot|bola sepak taruhan|scr888|mega888|918kiss|baccarat|roulette|poker online") },
    { id: "drug", sev: "block", label: T("Dadah / bahan terkawal", "Drugs / controlled substances"), law: T("Akta Dadah Berbahaya 1952 · Akta Racun 1952", "Dangerous Drugs Act 1952 · Poisons Act 1952"),
      words: W("dadah|ganja|syabu|heroin|kokain|cocaine|methamphetamine|ecstasy|ekstasi|pil khayal|ketum|kratom|cannabis|marijuana|weed|lsd|magic mushroom|cara tanam ganja") },
    { id: "weapon", sev: "block", label: T("Senjata / keganasan", "Weapons / violence"), law: T("Akta Senjata Api 1960 · Akta Bahan Letupan 1957 · Kanun Keseksaan (Bab VIA)", "Arms Act 1960 · Explosives Act 1957 · Penal Code (Chapter VIA)"),
      words: W("senjata api|senapang|pistol|firearm|gun build|bom|bomb|bahan letupan|letupan|explosive|cara buat bom|keganasan|terrorist|pengganas|jihad bersenjata|ghost gun|peluru") },
    { id: "pirate", sev: "warn", label: T("Cetak rompak / hak cipta / watak berlesen", "Piracy / copyright / licensed characters"), law: T("Akta Hak Cipta 1987 · Akta Cap Dagangan 2019", "Copyright Act 1987 · Trademarks Act 2019"),
      words: W("crack|cracked|keygen|serial key|product key|nulled|warez|torrent|bajakan|cetak rompak|ciplak|full version percuma|free full version|akaun premium|premium account|lifetime premium|canva pro|netflix|spotify premium|youtube premium|chatgpt plus|capcut pro|office 365 key|windows key|disney|marvel|pixar|pokemon|frozen|elsa|spiderman|spider-man|hello kitty|upin ipin|upin & ipin|boboiboy|doraemon|peppa pig|cocomelon|minecraft|roblox|harry potter|lego") },
    { id: "scam", sev: "warn", label: T("Skim cepat kaya / pelaburan", "Get-rich-quick / investment schemes"), law: T("Akta Perkhidmatan Kewangan 2013 · Akta Pasaran Modal dan Perkhidmatan 2007 · Akta Perlindungan Pengguna 1999", "Financial Services Act 2013 · Capital Markets and Services Act 2007 · Consumer Protection Act 1999"),
      words: W("cepat kaya|skim cepat kaya|jaminan untung|dijamin untung|pasti untung|untung pasti|gandakan wang|double duit|money game|forex signal|signal forex|copy trade|robot forex|crypto pump|pump and dump|pelaburan pasti|tanpa risiko|pendapatan pasif dijamin"), extra: [/untung\s+\d+\s*%\s*(se)?(hari|minggu|bulan)/] },
    { id: "health", sev: "warn", label: T("Dakwaan kesihatan / ubat", "Health / medicine claims"), law: T("Akta Ubat (Iklan & Penjualan) 1956 · Akta Jualan Dadah 1952", "Medicines (Advertisement and Sale) Act 1956 · Sale of Drugs Act 1952"),
      words: W("ubat kuat|penawar kanser|sembuh kanser|cure cancer|sembuh 100%|sembuh terus|kurus cepat|turun 10kg|detox ajaib|ubat diabetes|sembuh diabetes|mati pucuk|tenaga batin|herba ajaib") },
    { id: "data", sev: "warn", label: T("Data peribadi orang lain", "Other people's personal data"), law: T("Akta Perlindungan Data Peribadi 2010", "Personal Data Protection Act 2010"),
      words: W("senarai email|email list|mailing list dijual|database pelanggan|data pelanggan|senarai nombor telefon|nombor telefon pelanggan|leads pembeli|senarai leads|data ic|salinan ic|data peribadi") },
    { id: "3r", sev: "warn", label: T("Isu sensitif (kaum, agama, institusi diraja)", "Sensitive issues (race, religion, royalty)"), law: T("Akta Hasutan 1948 · Kanun Keseksaan (s.298, s.505)", "Sedition Act 1948 · Penal Code (s.298, s.505)"),
      words: W("perkauman|hasutan|hina agama|menghina agama|anti islam|anti-islam|racist|rasis|ajaran sesat|sihir|santau|ilmu hitam|black magic|bomoh") },
    { id: "adult", sev: "warn", label: T("Produk dewasa (arak / rokok / vape)", "Adult products (alcohol / tobacco / vape)"), law: T("Akta Kawalan Produk Merokok untuk Kesihatan Awam 2024 · Akta Eksais 1976", "Control of Smoking Products for Public Health Act 2024 · Excise Act 1976"),
      words: W("arak|alkohol|alcohol|beer|bir|wine|wain|rokok|cigarette|vape|vaping|liquid vape|shisha|tembakau") },
  ];
  const RISKY_EXT = /\.(exe|apk|bat|cmd|msi|scr|vbs|jar|ps1|com|dll|sh)$/i;
  const KIDS = ["prasekolah", "rendah"];
  const LV = { prasekolah: "Prasekolah", rendah: "Sekolah rendah", menengah: "Sekolah menengah", prau: "Pra-U / IPT", dewasa: "Dewasa / umum" };
  const norm = s => " " + String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9%+&@.\-/]+/g, " ") + " ";
  const has = (txt, w) => { const k = w.toLowerCase(); const i = txt.indexOf(k); if (i < 0) return false;
    // sempadan perkataan — "seks" tidak sepadan dengan "seksyen"
    let j = i; while (j >= 0) { const a = txt[j - 1], b = txt[j + k.length]; if (!/[a-z0-9]/.test(a || " ") && !/[a-z0-9]/.test(b || " ")) return true; j = txt.indexOf(k, j + 1); } return false; };
  const words = s => String(s || "").trim().split(/\s+/).filter(Boolean).length;
  const rm = s => "RM" + (s / 100).toFixed(2);

  function scan(p, { commissionPct } = {}) {
    const fnames = [p.file_name, ...(Array.isArray(p.extra_files) ? p.extra_files.map(f => f && f.name) : [])].filter(Boolean);
    const fields = [p.title, p.description, p.title_en, p.description_en, p.licence_note, ...fnames, p.subject].join(" \n ");
    const txt = norm(fields), flags = [];
    RULES.forEach(r => {
      const hit = r.words.filter(w => has(txt, w)).concat((r.extra || []).filter(re => re.test(txt)).map(re => (txt.match(re) || [""])[0].trim()));
      if (hit.length) flags.push({ id: r.id, sev: r.sev, label: r.label, law: r.law, hits: [...new Set(hit)].slice(0, 6) });
    });
    const lv = Array.isArray(p.levels) ? p.levels : [];
    const kids = lv.some(l => KIDS.includes(l));
    if (kids) flags.filter(f => f.sev === "warn" && ["adult", "3r", "health", "scam"].includes(f.id)).forEach(f => { f.sev = "block"; f.label += T(" — untuk kanak-kanak", " — aimed at children"); });
    // fail & pautan
    if (fnames.some(n => RISKY_EXT.test(n))) flags.push({ id: "exe", sev: "block", label: T("Fail boleh laku (risiko malware)", "Executable file (malware risk)"), law: T("Akta Jenayah Komputer 1997", "Computer Crimes Act 1997"), hits: fnames.filter(n => RISKY_EXT.test(n)) });
    const urls = [p.app_url, p.demo_url, p.video_url].filter(Boolean);
    if (urls.some(u => !/^https:\/\//i.test(u))) flags.push({ id: "http", sev: "warn", label: T("Pautan tidak selamat (bukan https)", "Insecure link (not https)"), hits: urls.filter(u => !/^https:\/\//i.test(u)) });
    if (urls.some(u => /(bit\.ly|tinyurl|t\.ly|cutt\.ly|shorturl|s\.id|rb\.gy|is\.gd)\//i.test(u))) flags.push({ id: "short", sev: "warn", label: T("Pautan pendek — semak destinasi sebenar", "Short link — check the real destination"), hits: urls.filter(u => /(bit\.ly|tinyurl|t\.ly|cutt\.ly|shorturl|s\.id|rb\.gy|is\.gd)\//i.test(u)) });
    const contact = fields.match(/(\+?6?01\d[\s-]?\d{3,4}[\s-]?\d{4})|wa\.me\/\S+|whatsapp\s*\d|[\w.+-]+@[\w-]+\.[\w.]+|t\.me\/\S+/i);
    if (contact) flags.push({ id: "contact", sev: "warn", label: T("Maklumat hubungan dalam penerangan (mungkin jual di luar platform)", "Contact details in description (may be selling off-platform)"), law: T("Perjanjian Seller", "Seller Agreement"), hits: [contact[0]] });

    // kualiti (info)
    const tips = [];
    const dw = words(p.description);
    if (dw < 15) tips.push(T("Penerangan pendek (" + dw + " patah perkataan) — minta seller terangkan isi, format dan bilangan muka surat.", "Short description (" + dw + " words) — ask the seller to describe contents, format and page count."));
    if (!p.image_path && !(p.gallery || []).length) tips.push(T("Tiada gambar produk.", "No product image."));
    if (!p.video_url && !p.demo_url && !(p.gallery || []).length) tips.push(T("Tiada pratonton (galeri / video / demo) untuk pelanggan.", "No preview (gallery / video / demo) for customers."));
    if (p.title && p.title.length > 6 && p.title === p.title.toUpperCase()) tips.push(T("Nama produk HURUF BESAR semua.", "Product name is ALL CAPS."));
    if (words(p.title) > 10) tips.push(T("Nama produk panjang (" + words(p.title) + " patah perkataan).", "Long product name (" + words(p.title) + " words)."));
    if (p.price_sen < 200) tips.push(T("Harga sangat rendah (" + rm(p.price_sen) + ").", "Very low price (" + rm(p.price_sen) + ")."));
    if (p.price_sen > 50000) tips.push(T("Harga tinggi (" + rm(p.price_sen) + ") — pastikan nilai produk sepadan.", "High price (" + rm(p.price_sen) + ") — make sure the value matches."));
    if (!p.licence_note) tips.push(T("Tiada terma lesen untuk pembeli.", "No licence terms for buyers."));
    if (p.category === "Pendidikan" && !p.subject) tips.push(T("Produk Pendidikan tanpa subjek.", "Education product without a subject."));
    if (p.kind === "download" && !p.file_path) tips.push(T("Belum ada fail untuk dimuat turun.", "No downloadable file yet."));
    if (fnames.some(n => /\.zip$/i.test(n))) tips.push(T("Fail ZIP — buka dan semak isinya secara manual.", "ZIP file — open it and check the contents manually."));
    if (fnames.some(n => /\.html?$/i.test(n))) tips.push(T("Fail HTML — mungkin mengandungi skrip; buka dengan berhati-hati.", "HTML file — may contain scripts; open with care."));

    const verdict = flags.some(f => f.sev === "block") ? "block" : flags.length ? "warn" : "ok";
    const pct = commissionPct ?? 25, plat = Math.round((p.price_sen || 0) * pct / 100);
    const kind = (EN ? { download: "downloadable file", license: "licensed app / course", bundle: "bundle" } : { download: "fail untuk dimuat turun", license: "app / kursus berlesen", bundle: "pakej bundle" })[p.kind] || p.kind;
    const LVN = EN ? { prasekolah: "Preschool", rendah: "Primary school", menengah: "Secondary school", prau: "Pre-U / university", dewasa: "Adult / general" } : LV;
    const media = [(p.gallery || []).length ? (p.gallery || []).length + T(" gambar galeri", " gallery images") : "", p.video_url ? T("video pratonton", "preview video") : "", p.demo_url ? T("pautan demo", "demo link") : ""].filter(Boolean);
    const P = rm(p.price_sen || 0), lvTxt = lv.map(l => LVN[l] || l).join(", ");
    const summary = EN
      ? "A " + kind + " in the " + (p.category || "—") + " category" + (p.subject ? " (" + p.subject + ")" : "") + (lv.length ? " for " + lvTxt : "") + ", priced at " + P +
        (p.sale_price_sen ? " (promo " + rm(p.sale_price_sen) + ")" : "") + ". Platform share " + pct + "% = " + rm(plat) + ", the seller receives " + rm((p.price_sen || 0) - plat) + " per regular sale. " +
        (p.kind === "download" ? (p.file_name ? "File: " + p.file_name + ". " : "No file. ") : p.app_url ? "Link: " + p.app_url + ". " : "") +
        "Description has " + dw + " words" + (p.title_en || p.description_en ? ", English version included" : "") + ". " + (media.length ? "Preview: " + media.join(", ") + "." : "No preview.")
      : "Produk " + kind + " dalam kategori " + (p.category || "—") + (p.subject ? " (" + p.subject + ")" : "") + (lv.length ? " untuk " + lvTxt : "") + ", dijual pada " + P +
        (p.sale_price_sen ? " (promosi " + rm(p.sale_price_sen) + ")" : "") + ". Bahagian platform " + pct + "% = " + rm(plat) + ", seller terima " + rm((p.price_sen || 0) - plat) + " setiap jualan biasa. " +
        (p.kind === "download" ? (p.file_name ? "Fail: " + p.file_name + ". " : "Tiada fail. ") : p.app_url ? "Pautan: " + p.app_url + ". " : "") +
        "Penerangan " + dw + " patah perkataan" + (p.title_en || p.description_en ? ", ada versi English" : "") + ". " + (media.length ? "Pratonton: " + media.join(", ") + "." : "Tiada pratonton.");
    return { verdict, flags, tips, summary, kids };
  }

  const V = { ok: ["✅", T("Tiada isu dikesan", "No issues found"), "ok"], warn: ["⚠️", T("Perlu semak manual", "Needs manual review"), "warn"], block: ["⛔", T("Berisiko — kemungkinan melanggar undang-undang / polisi", "Risky — may break the law / policy"), "block"] };
  const chip = r => '<span class="scr-chip ' + V[r.verdict][2] + '" data-noi18n title="' + V[r.verdict][1] + '">' + V[r.verdict][0] + " " + (r.verdict === "ok" ? T("Bersih", "Clean") : r.flags.length + T(" isu", r.flags.length > 1 ? " issues" : " issue")) + "</span>";
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function panel(r) {
    return '<section class="scr-box ' + V[r.verdict][2] + '" data-noi18n><div class="scr-head"><b>' + V[r.verdict][0] + T(" Semakan automatik: ", " Automatic check: ") + V[r.verdict][1] + "</b></div>" +
      '<p class="scr-sum"><span class="hint">' + T("Ringkasan", "Summary") + "</span>" + esc(r.summary) + "</p>" +
      (r.flags.length ? '<ul class="scr-flags">' + r.flags.map(f => '<li class="' + f.sev + '"><b>' + (f.sev === "block" ? "⛔ " : "⚠️ ") + esc(f.label) + "</b>" +
        (f.hits.length ? ' <span class="scr-hits">' + T("dikesan: ", "detected: ") + f.hits.map(h => "<code>" + esc(h) + "</code>").join(" ") + "</span>" : "") +
        (f.law ? "<small>" + esc(f.law) + "</small>" : "") + "</li>").join("") + "</ul>" : "") +
      (r.tips.length ? '<details class="scr-tips"' + (r.flags.length ? "" : " open") + "><summary>" + T("Cadangan kualiti", "Quality suggestions") + " (" + r.tips.length + ")</summary><ul>" + r.tips.map(t => "<li>" + esc(t) + "</li>").join("") + "</ul></details>" : "") +
      '<p class="hint" style="margin:8px 0 0">' + T("Saringan kata kunci sahaja — tetap buka fail / pautan dan semak sendiri sebelum meluluskan. Bukan nasihat undang-undang.", "Keyword screening only — still open the file / link and check it yourself before approving. Not legal advice.") + "</p></section>";
  }
  const note = r => !r.flags.length ? "" : EN
    ? "This product needs changes: " + r.flags.map(f => f.label + (f.hits.length ? " (" + f.hits.slice(0, 3).join(", ") + ")" : "")).join("; ") + ". Please remove / fix the content or include proof of licence, then resubmit."
    : "Produk ini memerlukan pembetulan: " + r.flags.map(f => f.label + (f.hits.length ? " (" + f.hits.slice(0, 3).join(", ") + ")" : "")).join("; ") + ". Sila buang / betulkan kandungan berkenaan atau sertakan bukti lesen, kemudian hantar semula.";
  // teks ringkas untuk notifikasi & senarai
  const line = r => r.verdict === "block" ? T("⛔ berisiko: ", "⛔ risky: ") + r.flags.map(f => f.label).join(", ") : r.verdict === "warn" ? "⚠️ " + r.flags.length + T(" isu perlu semak", " issue(s) to review") : T("✅ tiada isu dikesan", "✅ no issues found");
  return { scan, chip, panel, note, line, T, EN };
})();
