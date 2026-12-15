// Isi butiran pihak-pihak dalam Seller Agreement (halaman awam & salinan peribadi).
// Jadual dikenal pasti melalui perenggan sebelumnya ("First Party" / "Second Party") dan tajuk lajur (Detail = Bahagian A, Value = Bahagian D).
window.fillAgreement = function (root, { platform = {}, seller = null, record = null, approvedAt = null } = {}) {
  const fmt = iso => iso ? new Intl.DateTimeFormat("ms-MY", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Kuala_Lumpur" }).format(new Date(iso)) + " (MYT)" : null;
  const v = x => (x == null || x === "" ? null : String(x));
  const P = platform || {}, S = seller || {}, R = record || {};
  const isCo = /Syarikat|Company|Perkongsian|Partnership/i.test(S.seller_type || "");
  const bank = S.bank_name ? S.bank_name + " · " + (S.bank_account_name || "") + " · ····" + (S.bank_account_last4 || "") : null;
  const idTxt = [S.id_no, S.ssm_no ? "SSM " + S.ssm_no : null].filter(Boolean).join(" · ") || null;
  const MAP = {
    "first:A": [[/^Registered name/, v(P.legal_name)], [/^SSM registration/, v(P.ssm_no)], [/^Business address/, v(P.address)], [/^Email/, v(P.email)], [/^Website/, v(P.domain)]],
    "first:D": [[/^Name( \/ Nama)?$/, v(P.legal_name)], [/^Approval of Seller account/, fmt(approvedAt)]],
    "second:A": seller ? [[/^Seller type/, v(S.seller_type)], [/^Full name or company name/, v(S.full_name)], [/^Store name/, v(S.store_name)],
      [/^NRIC, passport or SSM/, idTxt], [/^Authorised representative/, isCo ? v(S.full_name) : "Tidak berkenaan"], [/^Address/, v(S.address)],
      [/^Email & phone/, [S.email, S.phone].filter(Boolean).join(" · ") || null], [/^Settlement bank account/, bank], [/^Seller ID/, v(S.seller_code) || "Akan dijana bila diluluskan"]] : [],
    "second:D": seller ? [[/^Seller ID/, v(S.seller_code) || "—"], [/^Name \/ company name/, v(S.full_name)], [/^Store name/, v(S.store_name)], [/^NRIC \/ passport \/ SSM/, idTxt],
      [/^Authorised representative/, isCo ? v(S.full_name) : "Tidak berkenaan"], [/^Electronic signature/, v(R.signature)], [/^Date & time of acceptance/, fmt(R.signed_at)],
      [/^IP address & device/, [R.ip, R.device].filter(Boolean).join(" · ") || null], [/^Agreement version/, R.version ? R.version + " · " + (R.hash || "—") : null]] : [],
  };
  root.querySelectorAll("table").forEach(t => {
    const wrap = t.closest(".doc-table") || t;
    let prev = wrap.previousElementSibling; while (prev && !prev.textContent.trim()) prev = prev.previousElementSibling;
    const head = prev ? prev.textContent : "";
    const party = /^\s*First Party/.test(head) ? "first" : /^\s*Second Party/.test(head) ? "second" : null;
    if (!party) return;
    const part = /Value/.test(t.querySelector("th:nth-child(2)")?.textContent || "") ? "D" : "A";
    const rules = MAP[party + ":" + part] || [];
    t.querySelectorAll("tbody tr").forEach(tr => {
      const [k, val] = tr.children; if (!k || !val) return;
      const hit = rules.find(([re]) => re.test(k.textContent.trim()));
      if (hit && hit[1]) { val.textContent = hit[1]; val.classList.add("filled"); }
    });
  });
};
