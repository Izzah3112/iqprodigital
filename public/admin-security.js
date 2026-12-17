// IQ Pro Digital — Panel admin: tukar kata laluan & backup data (bahagian Tetapan kedai)
(() => {
  const { sb, toast, $ } = BD;
  const DT = new Intl.DateTimeFormat("ms-MY", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  const BK = "iq_admin_backup_at";

  // ---- Tukar kata laluan (sahkan kata laluan semasa dahulu) ----
  const pf = $("#pwForm");
  if (pf) {
    BD.session?.().then(s => { if (s && pf.username) pf.username.value = s.user.email; }).catch(() => {});
    pf.addEventListener("submit", async e => {
      e.preventDefault();
      const btn = pf.querySelector("button[type=submit]"), cur = pf.current.value, p1 = pf.pw1.value, p2 = pf.pw2.value;
      if (p1.length < 8) return toast("Kata laluan baharu mesti sekurang-kurangnya 8 aksara.", "bad");
      if (p1 !== p2) return toast("Kata laluan baharu tidak sepadan. Sila taip semula.", "bad");
      if (p1 === cur) return toast("Kata laluan baharu mesti berbeza daripada kata laluan semasa.", "bad");
      btn.disabled = true; btn.textContent = "Menukar…";
      try {
        const s = await BD.session(); if (!s) throw new Error("Sesi tamat. Sila log masuk semula.");
        const { error: e1 } = await sb.auth.signInWithPassword({ email: s.user.email, password: cur });
        if (e1) throw new Error("Kata laluan semasa salah.");
        const { error: e2 } = await sb.auth.updateUser({ password: p1 });
        if (e2) throw new Error(/weak|short|least/i.test(e2.message) ? "Kata laluan terlalu lemah. Gunakan lebih panjang dengan huruf, nombor dan simbol." : e2.message);
        pf.reset(); pf.username.value = s.user.email;
        toast("Kata laluan admin berjaya ditukar. Guna kata laluan baharu untuk log masuk seterusnya.", "good");
      } catch (err) { toast(err.message, "bad"); }
      finally { btn.disabled = false; btn.textContent = "Tukar kata laluan"; }
    });
  }

  // ---- Backup data ----
  const last = $("#bkLast"), bb = $("#bkBtn");
  const showLast = () => {
    if (!last) return;
    let at = 0; try { at = +localStorage.getItem(BK) || 0; } catch {}
    if (!at) { last.className = "bk-last warn"; last.textContent = "Belum pernah buat backup dari peranti ini."; return; }
    const days = Math.floor((Date.now() - at) / 864e5);
    last.className = "bk-last" + (days >= 30 ? " warn" : " ok");
    last.textContent = "Backup terakhir: " + DT.format(new Date(at)) + (days >= 30 ? " — sudah " + days + " hari, buat backup baharu." : "");
  };
  showLast();
  if (bb) bb.addEventListener("click", async () => {
    bb.disabled = true; bb.textContent = "Menyediakan backup…";
    try {
      const { data, error } = await sb.rpc("admin_backup");
      if (error) throw error;
      const blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" });
      const d = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "iqprodigital-backup-" + d + ".json";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      try { localStorage.setItem(BK, String(Date.now())); } catch {}
      showLast();
      const n = Object.values(data.tables || {}).reduce((t, v) => t + (Array.isArray(v) ? v.length : 0), 0);
      toast("Backup dimuat turun: " + n + " rekod. Simpan fail ini di tempat selamat.", "good");
    } catch (err) { toast("Backup gagal: " + (err.message || err), "bad"); }
    finally { bb.disabled = false; bb.textContent = "Muat turun backup"; }
  });
})();
