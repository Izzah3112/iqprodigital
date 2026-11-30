// IQ Pro Digital — edit profil seller / affiliate: maklumat, e-mel log masuk & kata laluan
// BD.profileEditor(box, { role: "seller" | "affiliate", data, onSaved })
(() => {
  const { sb, esc, toast } = BD;
  const busy = (b, on, t) => { b.disabled = on; if (t) b.textContent = t; };

  BD.profileEditor = (box, { role, data, onSaved }) => {
    const seller = role === "seller";
    const em = data.email || "";
    box.innerHTML =
      '<h2>Profil & log masuk</h2><p class="muted" style="margin:-6px 0 14px">Kemas kini maklumat hubungan, e-mel log masuk atau kata laluan anda.</p>' +
      '<div class="pe-grid">' +
      // ---- maklumat ----
      '<form class="pe-card stack" data-pe="info"><h3>Maklumat ' + (seller ? "pemilik" : "affiliate") + '</h3>' +
        (seller
          ? '<label class="field"><span>Nama penuh <span class="hint">ikut IC & perjanjian</span></span><input value="' + esc(data.full_name || "") + '" disabled></label>' +
            '<p class="hint" style="margin:-6px 0 0">Untuk tukar nama penuh, hubungi admin dengan salinan IC baharu.</p>'
          : '<label class="field"><span>Nama penuh</span><input name="full_name" required minlength="3" maxlength="120" autocomplete="name" value="' + esc(data.full_name || "") + '"></label>') +
        '<label class="field"><span>No. telefon</span><input name="phone" required inputmode="tel" autocomplete="tel" maxlength="20" value="' + esc(data.phone || "") + '"></label>' +
        (seller
          ? '<label class="field"><span>Alamat</span><textarea name="address" required minlength="10" maxlength="300" style="min-height:64px">' + esc(data.address || "") + "</textarea></label>"
          : '<label class="field"><span>Saluran promosi <span class="hint">pilihan</span></span><input name="channel" maxlength="300" value="' + esc(data.promo_channel || "") + '" placeholder="cth: TikTok @nama, Facebook, WhatsApp"></label>') +
        '<button class="btn-sm solid" type="submit" style="justify-self:start">Simpan maklumat</button></form>' +
      // ---- e-mel ----
      '<form class="pe-card stack" data-pe="email"><h3>E-mel log masuk</h3>' +
        '<p class="pe-now">Sekarang: <b data-noi18n>' + esc(em) + "</b></p>" +
        '<label class="field"><span>E-mel baharu</span><input type="email" name="email" required autocomplete="email"></label>' +
        '<label class="field"><span>Taip semula e-mel baharu</span><input type="email" name="email2" required autocomplete="off"></label>' +
        '<p class="hint" style="margin:0">Kami hantar pautan pengesahan ke e-mel baharu (dan e-mel lama). E-mel hanya bertukar selepas pautan itu diklik.</p>' +
        '<button class="btn-sm solid" type="submit" style="justify-self:start">Tukar e-mel</button></form>' +
      // ---- kata laluan ----
      '<form class="pe-card stack" data-pe="pass"><h3>Kata laluan</h3>' +
        '<label class="field"><span>Kata laluan baharu <span class="hint">minimum 8 aksara</span></span><input type="password" name="password" required minlength="8" autocomplete="new-password"></label>' +
        '<label class="field"><span>Taip semula kata laluan</span><input type="password" name="password2" required minlength="8" autocomplete="new-password"></label>' +
        '<button class="btn-sm solid" type="submit" style="justify-self:start">Tukar kata laluan</button></form>' +
      "</div>";

    box.querySelectorAll("form").forEach(f => f.addEventListener("submit", async e => {
      e.preventDefault(); const b = f.querySelector("[type=submit]"), label = b.textContent;
      busy(b, true, "Menyimpan…");
      try {
        if (f.dataset.pe === "info") {
          const { data: r, error } = seller
            ? await sb.rpc("seller_update_info", { p_phone: f.phone.value.trim(), p_address: f.address.value.trim() })
            : await sb.rpc("affiliate_update_info", { p_full_name: f.full_name.value.trim(), p_phone: f.phone.value.trim(), p_channel: f.channel.value.trim() });
          if (error) throw new Error(error.message);
          toast(r.message, "good"); onSaved && onSaved();
        }
        if (f.dataset.pe === "email") {
          const a = f.email.value.trim().toLowerCase(), b2 = f.email2.value.trim().toLowerCase();
          if (a !== b2) throw new Error("E-mel baharu tidak sama. Sila taip semula.");
          if (a === em.toLowerCase()) throw new Error("Ini e-mel yang sedang digunakan.");
          const { error } = await sb.auth.updateUser({ email: a }, { emailRedirectTo: location.origin + location.pathname });
          if (error) throw new Error(/already|registered|exists/i.test(error.message) ? "E-mel ini sudah digunakan oleh akaun lain." : error.message);
          f.reset(); toast("Pautan pengesahan dihantar ke " + a + ". Klik pautan itu untuk melengkapkan pertukaran e-mel.", "good");
        }
        if (f.dataset.pe === "pass") {
          if (f.password.value !== f.password2.value) throw new Error("Kata laluan tidak sama. Sila taip semula.");
          const { error } = await sb.auth.updateUser({ password: f.password.value });
          if (error) throw new Error(/different|same/i.test(error.message) ? "Kata laluan baharu mesti berbeza daripada yang lama." : error.message);
          f.reset(); toast("Kata laluan ditukar.", "good");
        }
      } catch (err) { toast(err.message, "bad"); }
      busy(b, false, label);
    }));
  };
})();
