# Panduan Deploy IQ Pro Digital (A hingga Z)

Panduan ini membawa anda dari kosong sehingga website hidup dan boleh terima bayaran sebenar. Ikut ikut urutan. Setiap bahagian ada senarai semak ✅ di hujung.

Anggaran masa: 2–3 jam (tidak termasuk menunggu kelulusan ToyyibPay dan DNS domain).

---

## 0. Apa yang ada dalam folder ini

```
iq-pro-digital/
├── public/                 ← website (HTML, CSS, JS, gambar)
│   └── config.js           ← ISI sambungan Supabase di sini (langkah 3)
├── netlify/
│   ├── functions/          ← "pelayan" kecil: bayaran, e-mel, muat turun, license
│   └── lib/core.js         ← kod bersama untuk fungsi di atas
├── supabase/               ← pangkalan data (jalankan ikut nombor: 01 → 06)
├── netlify.toml            ← tetapan Netlify (sudah siap)
├── package.json
├── .env.example            ← senarai kunci rahsia yang perlu diisi di Netlify
└── DEPLOY.md               ← panduan ini
```

**Bagaimana semuanya berhubung:**

- **Pelanggan** buka website (Netlify) → log masuk dan lihat produk (Supabase).
- **Bayar** → fungsi `create-order` cipta bil ToyyibPay → pelanggan bayar → ToyyibPay panggil `toyyibpay-callback` → pesanan jadi *Dibayar*.
- **Selepas dibayar**, pangkalan data automatik jana nombor resit, license key, komisen affiliate dan hak seller. Resend hantar e-mel resit.
- **Setiap malam**, fungsi `tugas-harian` matangkan komisen dan sediakan senarai payout.

## Akaun yang anda perlukan (semua ada pelan percuma)

| Perkhidmatan | Kegunaan | Pautan |
|---|---|---|
| GitHub | Simpan kod | github.com |
| Supabase | Pangkalan data, log masuk, simpan fail | supabase.com |
| Netlify | Hos website + fungsi | netlify.com |
| ToyyibPay | Terima bayaran FPX / kad | toyyibpay.com (sebenar) dan dev.toyyibpay.com (ujian) |
| Resend | Hantar e-mel resit | resend.com |
| Domain (pilihan) | cth. iqprodigital.com | Exabytes, Shinjiru, Namecheap, Cloudflare |

---

## 1. Supabase: cipta projek

1. Log masuk ke **supabase.com** → **New project**.
2. Isi borang:
   - **Name:** `iq-pro-digital`
   - **Database password:** buat kata laluan kuat dan **simpan** di tempat selamat.
   - **Region:** **Southeast Asia (Singapore)**, paling dekat dengan Malaysia.
3. Tunggu kira-kira 2 minit sehingga projek siap.

✅ Projek Supabase siap.

## 2. Supabase: pasang pangkalan data

1. Dalam projek, buka **SQL Editor** (ikon `>_` di kiri) → **New query**.
2. Buka fail `supabase/01-kedai.sql` di komputer anda (Notepad / TextEdit / VS Code). **Salin semua** isinya dan tampal dalam SQL Editor → **Run**.
   - Mesej "Success. No rows returned" bermakna berjaya.
3. Ulang untuk fail berikut, **ikut urutan ini**:
   - `02-affiliate.sql`
   - `03-seller.sql`
   - `04-affiliate-detail.sql`
   - `05-aduan.sql` (sistem aduan pelanggan)
   - `06-ulasan.sql` (ulasan, testimoni, pratonton produk & teks English produk)
   - `07-kemaskini.sql` (wajib sahkan e-mel, edit profil, padam produk, affiliate & seller daftar sekali jalan, penyata bank, notifikasi)
4. Semak hasil:
   - **Table Editor** → anda patut nampak jadual `products`, `orders`, `affiliates`, `sellers`, `complaints`, `reviews` dan lain-lain.
   - **Storage** → anda patut nampak 4 bucket: `product-images` (Public), `product-files` (Private), `seller-docs` (Private) dan `complaint-files` (Private).

> Fail-fail SQL ini selamat dijalankan semula. Kalau satu fail gagal di tengah jalan, betulkan masalahnya dan jalankan semula fail yang sama.

✅ 7 fail SQL berjaya dijalankan · 4 bucket wujud.

## 3. Supabase: tetapan log masuk & kunci

**A. Tetapan log masuk** (**Authentication → URL Configuration**)

- **Site URL:** alamat website anda. Untuk mula, guna alamat Netlify (langkah 6), contohnya `https://iq-pro-digital.netlify.app`. Tukar kepada domain sendiri kemudian.
- **Redirect URLs:** tambah `https://ALAMAT-ANDA/akaun.html` (dan `https://ALAMAT-ANDA/**`).

**B. Pengesahan e-mel** (**Authentication → Sign In / Providers → Email**)

- *Confirm email* mesti **ON**. Pengguna baharu terima e-mel pengesahan dan hanya boleh log masuk selepas klik pautan itu.
- *Secure email change* biarkan **ON** — bila seller / affiliate tukar e-mel di halaman profil, pautan pengesahan dihantar ke e-mel lama dan baharu.
- Pendaftaran seller dan affiliate juga disemak oleh pangkalan data (`07-kemaskini.sql`): akaun yang e-melnya belum disahkan tidak boleh menghantar permohonan.

**B2. Penghantar e-mel log masuk (SMTP)** (**Authentication → Emails → SMTP Settings**)

E-mel pengesahan, tukar e-mel dan "Lupa kata laluan" dihantar oleh Supabase, bukan oleh Resend secara automatik. Penghantar terbina dalam Supabase hanya untuk ujian: ia **hanya menghantar ke e-mel ahli pasukan projek anda** dan dihadkan beberapa e-mel sejam. Untuk pengguna sebenar:

1. Sahkan domain anda dalam Resend (langkah 11 — perlukan domain sendiri).
2. Supabase → **Enable custom SMTP**, isi: Host `smtp.resend.com` · Port `465` · Username `resend` · Password = **API key Resend** · Sender email `noreply@domain-anda.com` · Sender name `IQ Pro Digital`.
3. Uji: daftar akaun baharu dengan e-mel lain → e-mel pengesahan patut sampai dalam 1 minit.

**C. Ambil kunci** (**Project Settings → API**)

- Salin **Project URL**.
- Salin kunci **anon public**.
- Salin kunci **service_role**.

> ⚠️ Kunci **service_role** adalah RAHSIA. Ia hanya dimasukkan di Netlify (langkah 6), **jangan sesekali** letak dalam `config.js` atau mana-mana fail website.

**D. Isi `public/config.js`**

```js
window.BD_CONFIG = {
  supabaseUrl: "https://abcdefghijkl.supabase.co",   // Project URL
  supabaseAnonKey: "eyJhbGciOi...",                  // anon public key
  shopName: "IQ Pro Digital",
};
```

✅ Site URL ditetapkan · `config.js` diisi dengan URL + anon key.

## 4. ToyyibPay: sediakan akaun ujian (sandbox)

Uji dahulu dengan wang tiruan sebelum terima bayaran sebenar.

1. Daftar akaun di **dev.toyyibpay.com**. Ini akaun berasingan daripada akaun sebenar.
2. Selepas log masuk:
   - Klik **Create Category** → nama `IQ Pro Digital` → simpan.
   - Salin **Category Code**.
3. Di menu **Settings / Profile**, salin **User Secret Key**.

✅ Ada Secret Key + Category Code (sandbox).

## 5. Resend: e-mel resit

1. Daftar di **resend.com** → **Domains** → **Add Domain** → masukkan domain anda (cth. `iqprodigital.com`).
2. Resend beri beberapa rekod DNS (TXT / MX). Masukkan rekod ini di panel domain anda, kemudian tunggu status **Verified**. Biasanya beberapa minit hingga beberapa jam.
3. Buka **API Keys** → **Create API Key** → salin.
4. Alamat pengirim mesti guna domain yang disahkan, contohnya `IQ Pro Digital <resit@iqprodigital.com>`.

> **Belum ada domain?** Website tetap berfungsi tanpa e-mel. Pelanggan masih boleh muat turun produk dan lihat resit di halaman Akaun. Tambah Resend kemudian.
>
> **Pilihan:** E-mel pengesahan log masuk Supabase juga boleh dihantar melalui Resend. Pergi ke Supabase → **Authentication → SMTP Settings**, dan isi host `smtp.resend.com`, port `465`, username `resend`, password = API key. Ini mengelakkan had e-mel percuma Supabase.

✅ Domain disahkan · API key disimpan (atau langkau buat masa ini).

## 6. GitHub + Netlify: hidupkan website

**A. Muat naik ke GitHub**

1. Di **github.com** → **New repository** → nama `iq-pro-digital` → pilih **Private** → **Create**.
2. Klik **uploading an existing file**.
3. Seret **semua isi** folder `iq-pro-digital`, termasuk folder `public`, `netlify` dan `supabase`, serta fail `netlify.toml`, `package.json`, `.gitignore` dan `.env.example`.
4. Klik **Commit changes**.

> Fail yang bermula dengan titik (`.gitignore`, `.env.example`) mungkin tersembunyi di komputer anda. Ia tidak wajib, tetapi bagus jika dimuat naik sekali.

**B. Sambung ke Netlify**

1. **netlify.com** → **Add new site → Import an existing project** → **GitHub** → pilih `iq-pro-digital`.
2. Netlify membaca `netlify.toml` secara automatik:
   - **Publish directory:** `public`
   - **Functions:** `netlify/functions`
   - **Build command:** biarkan kosong.
3. **Sebelum klik Deploy**, buka **Add environment variables** (atau selepas deploy: **Site configuration → Environment variables**) dan masukkan:

| Key | Nilai |
|---|---|
| `SUPABASE_URL` | Project URL Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Kunci service_role (rahsia) |
| `SITE_URL` | `https://iq-pro-digital.netlify.app` (tanpa `/` di hujung) |
| `TOYYIBPAY_SECRET_KEY` | Secret key sandbox |
| `TOYYIBPAY_CATEGORY_CODE` | Category code sandbox |
| `TOYYIBPAY_SANDBOX` | `true` |
| `RESEND_API_KEY` | API key Resend |
| `MAIL_FROM` | `IQ Pro Digital <resit@domain-anda.com>` |
| `ADMIN_EMAIL` | E-mel anda (notifikasi setiap pesanan) |

4. Klik **Deploy**. Selepas siap, Netlify beri alamat seperti `https://nama-rawak.netlify.app`. Tukar nama di **Site configuration → Change site name**.
5. Jika alamat berubah, kemas kini dua tempat:
   - `SITE_URL` di Netlify. Selepas tukar env, pergi ke **Deploys → Trigger deploy → Deploy site**.
   - **Site URL** di Supabase (langkah 3A).

✅ Website dibuka di alamat Netlify · Tiada jalur "Mod demo" di bawah.

## 7. Jadikan diri anda admin

1. Buka `https://ALAMAT-ANDA/akaun.html` → **Daftar akaun** dengan e-mel anda → sahkan e-mel.
2. Supabase → **SQL Editor** → jalankan (tukar e-mel):

```sql
insert into public.admins (user_id)
select id from auth.users where email = 'emel-anda@gmail.com';
```

3. Buka `https://ALAMAT-ANDA/admin.html`. Anda patut nampak panel admin.

✅ Panel admin boleh dibuka.

## 8. Isi kedai

Dalam **Panel admin**:

1. **Tetapan kedai:** nama perniagaan, No. SSM, alamat, e-mel, telefon dan awalan resit. Maklumat ini keluar pada resit rasmi.
2. **Produk → Tambah produk:**
   - Tajuk, penerangan, kategori (Game / Pendidikan / E-book / Template / Pakej Bundle) dan harga.
   - **Tahap** (Prasekolah, Sekolah Rendah, Sekolah Menengah, Pra-U / Universiti, Dewasa) — wajib untuk Pendidikan — dan **Subjek** (pilihan).
   - **Gambar:** pilihan (maks 5MB).
   - **Fail digital:** untuk produk jenis muat turun.
   - **Pautan app:** untuk produk jenis license.
   - **Pakej Bundle:** pilih produk-produk di dalamnya.
3. **Kod diskaun:** cipta kod promosi jika mahu.
4. **Affiliate → Tetapan:**
   - Kadar komisen, kod rasmi kedai (cth. `STORE2026`) dan yuran keahlian (RM79.90).
   - Diskaun ahli, tarikh payout dan minimum payout.
   - **Kod referral Wajib / Pilihan.**
5. **Seller → Tetapan:**
   - Komisen platform (intro 25% selama 90 hari — boleh diubah untuk promosi; kemudian 25% / 20% / 15% ikut jualan bulan lepas).
   - Minimum payout seller.
   - **Butiran Pihak Pertama** (nama perniagaan + No. SSM + alamat) untuk perjanjian seller.

✅ Maklumat resit lengkap · sekurang-kurangnya 1 produk aktif.

## 9. Uji semua sebelum buka kepada umum (mod sandbox)

Gunakan **e-mel kedua** (bukan e-mel admin) sebagai pelanggan ujian.

| # | Ujian | Hasil yang dijangka |
|---|---|---|
| 1 | Daftar akaun pelanggan baru | E-mel pengesahan diterima, boleh log masuk |
| 2 | Tambah produk ke troli → kod `STORE2026` → Bayar | Dibawa ke halaman ToyyibPay **sandbox** |
| 3 | Bayar dengan bank ujian (pilih bank, guna butiran ujian yang dipaparkan) | Kembali ke `bayaran.html` → "Bayaran berjaya" |
| 4 | Semak e-mel pelanggan | E-mel resit + license key (jika produk app) |
| 5 | Akaun → Muat turun | Fail dimuat turun |
| 6 | Admin → Pesanan | Status **Dibayar**, nombor resit `IQ-R-000001` |
| 7 | Log keluar → **Affiliate → Daftar sebagai affiliate** (e-mel baharu + maklumat bank + penyata) → bayar yuran (sandbox) → sahkan e-mel → log masuk → admin sahkan bank dari penyata | Kod `IQxxxx` aktif · notifikasi "Akaun bank disahkan" di dashboard affiliate |
| 7b | Log keluar → **Seller → Daftar sebagai seller** (e-mel baharu + maklumat kedai + IC & penyata) → sahkan e-mel → admin luluskan → log masuk seller | Status *Menunggu semakan* → *Aktif* |
| 8 | Beli guna kod affiliate | Admin → Affiliate → Komisen: status *Pending* |
| 9 | Daftar seller → admin luluskan → seller tambah produk → admin luluskan produk | Produk keluar di kedai & halaman kedai seller |
| 10 | Beli produk seller | Admin → Seller → Jualan: hak seller direkod |
| 11 | Admin → Pesanan → **Refund** pesanan ujian | Komisen & hak seller dibatalkan |
| 12 | Akaun → Sejarah pembelian → **Buat aduan** (produk seller) → Admin → Aduan → **Rujuk kepada seller** → seller balas di tab **Aduan** | Pelanggan nampak balasan seller; aduan berstatus *Telah dibalas* |

Jika ada yang gagal, lihat **bahagian 13 (Masalah biasa)**.

✅ Semua 12 ujian lulus.

## 10. Go-live: terima bayaran sebenar

1. Pastikan akaun **toyyibpay.com** (sebenar) anda sudah **diluluskan**.
2. Di toyyibpay.com (bukan dev):
   - Cipta **Category** baru → salin Category Code.
   - Salin **User Secret Key** sebenar.
3. Netlify → **Environment variables**, tukar tiga nilai:
   - `TOYYIBPAY_SECRET_KEY` → key sebenar
   - `TOYYIBPAY_CATEGORY_CODE` → code sebenar
   - `TOYYIBPAY_SANDBOX` → `false`
4. **Deploys → Trigger deploy → Deploy site.**
5. Buat **satu pembelian sebenar** yang kecil (cth. produk RM1 yang anda cipta sementara). Semak ia jadi *Dibayar*, kemudian refund atau padam produk ujian tersebut.
6. Kosongkan data ujian jika mahu, melalui SQL Editor. Berhati-hati: arahan ini memadam semua pesanan.

```sql
-- PADAM semua pesanan ujian (jalankan sekali sahaja SEBELUM buka kepada umum)
delete from public.seller_earnings; delete from public.commissions; delete from public.affiliate_payouts;
delete from public.licenses; delete from public.orders;
update public.shop_profile set receipt_seq = 0 where id = 1;
```

✅ Pembelian sebenar berjaya → kedai sedia dibuka.

## 11. Domain sendiri (cth. iqprodigital.com)

1. Netlify → **Domain management** → **Add a domain** → ikut arahan DNS. Biasanya letak rekod `A` / `CNAME` di panel domain anda.
2. HTTPS diaktifkan automatik oleh Netlify.
3. Selepas domain aktif, kemas kini tiga tempat:
   - Netlify `SITE_URL` → `https://iqprodigital.com`, kemudian redeploy.
   - Supabase → Authentication → URL Configuration → **Site URL** + **Redirect URLs**.
   - Resend `MAIL_FROM` (jika domain berbeza).
   - Supabase → Authentication → **SMTP Settings** → aktifkan SMTP Resend (langkah 3 B2) supaya e-mel pengesahan & tetapan semula kata laluan sampai kepada semua pengguna.

## 12. Operasi harian / bulanan

| Bila | Apa | Di mana |
|---|---|---|
| Automatik setiap malam | Komisen & hak seller yang melepasi 14 hari jadi *Approved* | Fungsi `tugas-harian` |
| Automatik pada tarikh payout | Senarai payout affiliate disediakan (jika "auto payout" ON) | Admin → Affiliate → Payout |
| Setiap bulan | Pindahkan wang ke affiliate & seller (bank transfer manual) → tandakan **Dibayar** | Admin → Affiliate / Seller → Payout |
| Bila ada notifikasi 🔔 | Luluskan seller / produk seller / tukar nama kedai · **Sahkan akaun bank affiliate** (buka penyata, bandingkan nama & no. akaun → Sahkan bank / Minta penyata baharu) | Panel admin (loceng) |
| Setiap hari | Luluskan ulasan baharu dan pilih ⭐ yang terbaik untuk homepage | Admin → Ulasan |
| Setiap hari bekerja | Balas aduan baharu; rujuk aduan produk seller kepada seller; semak aduan bertanda **Lewat** (seller tidak membalas dalam 2 hari bekerja) | Admin → Aduan |
| Setiap kali ada produk seller baharu | Baca **Semakan automatik** (⛔ berisiko / ⚠️ perlu semak / ✅ bersih), buka fail seller, kemudian lulus / minta pembetulan / tolak / padam | Admin → Seller → Semakan produk |
| Setiap minggu | Pilih "Pilihan minggu ini" (⭐) untuk produk seller | Admin → Seller → Semakan produk |

> **Sandaran data:** Pelan percuma Supabase tiada sandaran automatik harian. Muat turun data penting secara berkala (Table Editor → Export CSV), atau naik taraf ke pelan Pro.

## 13. Masalah biasa

| Masalah | Punca & penyelesaian |
|---|---|
| Masih nampak "Mod demo" / produk contoh | `config.js` belum diisi atau salah. Semak URL dan anon key, kemudian commit semula ke GitHub. |
| "Tetapan pelayan belum lengkap: …" | Environment variable yang disebut belum ditambah di Netlify. Tambah, kemudian **Trigger deploy**. |
| Klik Bayar → "ToyyibPay tidak dapat mencipta bil" | Secret key atau Category Code salah, atau tidak sepadan dengan sandbox/sebenar. Semak `TOYYIBPAY_SANDBOX`. |
| Sudah bayar tetapi status kekal *Belum dibayar* | Semak `SITE_URL` betul (callback dihantar ke alamat ini). Halaman `bayaran.html` juga menyemak sendiri dengan ToyyibPay setiap beberapa saat. Admin boleh **Tanda dibayar** secara manual. |
| E-mel resit tidak sampai | Semak domain Resend *Verified*, `MAIL_FROM` guna domain itu, dan `RESEND_API_KEY` betul. Lihat Netlify → **Logs → Functions**. Admin boleh klik **Hantar semula e-mel**. |
| Admin.html kata "bukan admin" | Langkah 7 belum dibuat, atau e-mel dalam SQL tidak sama dengan e-mel log masuk. |
| Muat naik gambar/fail gagal | Pastikan anda log masuk sebagai admin dan bucket `product-images` / `product-files` wujud (langkah 2). |
| Pautan e-mel pengesahan pergi ke localhost | Tetapkan **Site URL** di Supabase (langkah 3A). |
| Lihat ralat terperinci | Netlify → **Logs → Functions** → pilih fungsi (cth. `create-order`). |

## 14. (Pilihan) Sambung app berlesen anda — sistem "management kite"

Untuk produk jenis **license**, app anda (di domain lain) boleh semak license key dan hadkan **satu sesi aktif** pada satu masa:

```js
const API = "https://ALAMAT-KEDAI/.netlify/functions/license";
// 1. Pengguna masukkan key → aktifkan
const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ action: "activate", key: userKey, product: "slug-produk-anda", device: navigator.userAgent }) }).then(r => r.json());
if (!r.ok) alert(r.error);              // cth: "Key ini sedang digunakan di peranti lain…"
// 2. Setiap 60 saat semasa app dibuka
setInterval(() => fetch(API, { method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ action: "heartbeat", key: userKey, session: r.session }) }), 60000);
// 3. Bila pengguna tutup / log keluar
fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "deactivate", key: userKey, session: r.session }) });
```

- `product` ialah **slug** produk dalam admin.
- Admin boleh **Reset sesi** (Admin → Pesanan → license) jika pelanggan tersekat.
- Untuk hadkan siapa boleh panggil API ini, tetapkan `LICENSE_ALLOWED_ORIGIN=https://app-anda.com` di Netlify.

---

**Ringkasan urutan:** Supabase (1–3) → ToyyibPay sandbox (4) → Resend (5) → GitHub + Netlify (6) → admin (7) → isi kedai (8) → uji (9) → go-live (10) → domain (11).

---

## Dwibahasa (BM / EN)

Website ada butang **BM | EN** di header (dan di bawah menu sisi panel admin). Pilihan pengguna diingat dalam pelayar.
- Teks website diterjemah melalui kamus dalam `public/i18n-en.js`. Untuk ubah mana-mana ayat English, cari teks BM asal dalam fail itu dan tukar nilainya.
- Nama & penerangan produk dalam English diisi dalam borang produk (bahagian **🇬🇧 Versi English**). Jika kosong, versi BM dipaparkan.
- E-mel resit dihantar dalam dua bahasa (BM + EN).
