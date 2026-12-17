-- =====================================================================
-- IQ Pro Digital — 07: kemaskini seller & affiliate
--   1. Pendaftaran seller / affiliate wajib e-mel yang sudah disahkan
--   2. E-mel seller / affiliate ikut e-mel log masuk bila ditukar
--   3. Seller & affiliate boleh kemas kini maklumat profil sendiri
--   4. Padam produk (seller & admin) — produk yang sudah ada pembeli diarkibkan
-- Jalankan SELEPAS 01 hingga 06. Selamat dijalankan semula.
-- =====================================================================

do $$ begin
  if to_regclass('public.sellers') is null or to_regclass('public.affiliates') is null or to_regclass('public.reviews') is null or to_regclass('public.complaints') is null then
    raise exception 'Jalankan 01 hingga 06 dahulu (jadual sellers / affiliates / complaints / reviews belum wujud).';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 1. E-mel mesti disahkan sebelum mendaftar sebagai seller / affiliate
-- ---------------------------------------------------------------------
create or replace function public.iq_need_confirmed_email() returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Pendaftaran affiliate sekali jalan (fungsi pelayan Netlify, tanpa log masuk): e-mel disahkan sebelum boleh log masuk ke dashboard
  if auth.uid() is null or current_setting('iq.server_signup', true) = 'on' then return new; end if;
  if not exists (select 1 from auth.users u where u.id = new.user_id and u.email_confirmed_at is not null) then
    raise exception 'Sila sahkan e-mel anda dahulu. Klik pautan pengesahan yang dihantar ke e-mel anda semasa mendaftar akaun, kemudian cuba lagi.';
  end if;
  return new;
end $$;
-- Pelayar semak dahulu supaya pengguna tidak isi borang panjang dengan sia-sia
create or replace function public.my_email_confirmed() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null);
$$;
grant execute on function public.my_email_confirmed() to authenticated;
drop trigger if exists sellers_need_email on public.sellers;
create trigger sellers_need_email before insert on public.sellers for each row execute function public.iq_need_confirmed_email();
drop trigger if exists affiliates_need_email on public.affiliates;
create trigger affiliates_need_email before insert on public.affiliates for each row execute function public.iq_need_confirmed_email();

-- ---------------------------------------------------------------------
-- 2. Tukar e-mel log masuk → profil, seller & affiliate ikut sama
-- ---------------------------------------------------------------------
create or replace function public.iq_user_email() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.email is distinct from old.email then
    update profiles set email = new.email where id = new.id;
    update sellers set email = new.email where user_id = new.id;
    update affiliates set email = new.email where user_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists iq_user_email on auth.users;
create trigger iq_user_email after update of email on auth.users for each row execute function public.iq_user_email();

-- ---------------------------------------------------------------------
-- 3. Kemas kini maklumat profil
--    Seller: telefon & alamat. Nama penuh ikut IC dan perjanjian — tukar melalui admin sahaja.
--    Affiliate: nama, telefon & saluran promosi.
-- ---------------------------------------------------------------------
create or replace function public.seller_update_info(p_phone text, p_address text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sila log masuk dahulu.'; end if;
  if length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) < 9 then raise exception 'Nombor telefon tidak lengkap.'; end if;
  if length(trim(coalesce(p_address, ''))) < 10 then raise exception 'Alamat terlalu pendek — tulis alamat penuh.'; end if;
  update sellers set phone = left(trim(p_phone), 20), address = left(trim(p_address), 300) where user_id = auth.uid();
  if not found then raise exception 'Akaun seller tidak ditemui.'; end if;
  update profiles set phone = left(trim(p_phone), 20) where id = auth.uid();
  return jsonb_build_object('ok', true, 'message', 'Maklumat profil disimpan.');
end $$;

create or replace function public.affiliate_update_info(p_full_name text, p_phone text, p_channel text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sila log masuk dahulu.'; end if;
  if length(trim(coalesce(p_full_name, ''))) < 3 then raise exception 'Nama penuh diperlukan.'; end if;
  if length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) < 9 then raise exception 'Nombor telefon tidak lengkap.'; end if;
  update affiliates set full_name = left(trim(p_full_name), 120), phone = left(trim(p_phone), 20), promo_channel = left(trim(coalesce(p_channel, '')), 300)
  where user_id = auth.uid();
  if not found then raise exception 'Akaun affiliate tidak ditemui.'; end if;
  update profiles set full_name = left(trim(p_full_name), 120), phone = left(trim(p_phone), 20) where id = auth.uid();
  return jsonb_build_object('ok', true, 'message', 'Maklumat profil disimpan.');
end $$;

-- ---------------------------------------------------------------------
-- 4. Padam produk
--    • Belum pernah dibeli → dipadam terus (fail dibuang dari storan oleh pelayar).
--    • Sudah ada pembeli   → diarkibkan: hilang dari kedai & senarai seller,
--      tetapi pembeli lama masih boleh muat turun (hak pembeli dilindungi).
-- ---------------------------------------------------------------------
alter table public.products add column if not exists archived_at timestamptz;

create or replace function public.products_archive_guard() returns trigger language plpgsql as $$
begin
  if new.archived_at is not null and new.active then
    raise exception 'Produk ini telah dipadam dan tidak boleh dipaparkan semula.';
  end if;
  return new;
end $$;
drop trigger if exists products_archive_guard on public.products;
create trigger products_archive_guard before insert or update on public.products for each row execute function public.products_archive_guard();

create or replace function public.iq_remove_product(p_id uuid, p_by text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p products; used boolean;
begin
  select * into p from products where id = p_id;
  if not found then raise exception 'Produk tidak ditemui.'; end if;
  if p.archived_at is not null then raise exception 'Produk ini sudah dipadam.'; end if;
  used := exists (select 1 from order_items where product_id = p.id)
       or exists (select 1 from licenses where product_id = p.id)
       or exists (select 1 from seller_earnings where product_id = p.id)
       or exists (select 1 from bundle_items where product_id = p.id and bundle_id <> p.id);
  if used then
    update products set active = false, archived_at = now(),
      review_status = case when review_status = 'pending' then 'rejected' else review_status end,
      review_note = case when review_status = 'pending' then 'Dipadam oleh ' || p_by || '.' else review_note end
    where id = p.id;
    if to_jsonb(p) ? 'featured_until' then execute 'update public.products set featured_until = null where id = $1' using p.id; end if;
    return jsonb_build_object('ok', true, 'mode', 'archived',
      'message', 'Produk ini sudah ada pembeli, jadi ia diarkibkan: dibuang dari kedai dan senarai, tetapi pembeli lama masih boleh memuat turunnya.');
  end if;
  delete from bundle_items where bundle_id = p.id;
  delete from products where id = p.id;
  return jsonb_build_object('ok', true, 'mode', 'deleted', 'message', 'Produk dipadam.',
    'files', jsonb_build_object('file', p.file_path, 'image', p.image_path, 'gallery', coalesce(to_jsonb(p)->'gallery', '[]'::jsonb),
      'extra', coalesce((select jsonb_agg(e->>'path') from jsonb_array_elements(coalesce(to_jsonb(p)->'extra_files', '[]'::jsonb)) e), '[]'::jsonb)));
end $$;
revoke all on function public.iq_remove_product(uuid, text) from public, anon, authenticated;

create or replace function public.seller_delete_product(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sila log masuk dahulu.'; end if;
  if not exists (select 1 from products x join sellers s on s.id = x.seller_id where x.id = p_id and s.user_id = auth.uid()) then
    raise exception 'Produk tidak ditemui.'; end if;
  return iq_remove_product(p_id, 'seller');
end $$;

create or replace function public.admin_delete_product(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform iq_need_admin();
  return iq_remove_product(p_id, 'admin');
end $$;

grant execute on function public.seller_update_info(text, text), public.affiliate_update_info(text, text, text),
  public.seller_delete_product(uuid), public.admin_delete_product(uuid) to authenticated;

-- Storan: seller boleh buang fail dalam folder sendiri (semasa padam produk / tukar fail)
drop policy if exists seller_read_own_files on storage.objects;
create policy seller_read_own_files on storage.objects for select to authenticated using (
  bucket_id in ('product-files', 'product-images')
  and (storage.foldername(name))[1] = 'sellers' and (storage.foldername(name))[2] = auth.uid()::text);
drop policy if exists seller_delete_own_files on storage.objects;
create policy seller_delete_own_files on storage.objects for delete to authenticated using (
  bucket_id in ('product-files', 'product-images')
  and (storage.foldername(name))[1] = 'sellers' and (storage.foldername(name))[2] = auth.uid()::text);

-- ---------------------------------------------------------------------
-- 5. Affiliate: tiada semakan admin sebelum bayar
--    Daftar (wajib penyata bank) → terus aktif & bayar yuran → dashboard dibuka.
--    Admin sahkan akaun bank berdasarkan penyata sebelum payout komisen pertama.
-- ---------------------------------------------------------------------
alter table public.affiliates add column if not exists bank_doc_path text;
alter table public.affiliates add column if not exists bank_doc_uploaded_at timestamptz;
alter table public.affiliates add column if not exists bank_doc_note text;  -- sebab admin minta penyata baharu

-- Penyata bank disimpan dalam bucket peribadi seller-docs: affiliates/<user id>/bank/<fail>
drop policy if exists affiliate_bank_doc_insert on storage.objects;
create policy affiliate_bank_doc_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'seller-docs' and (storage.foldername(name))[1] = 'affiliates' and (storage.foldername(name))[2] = auth.uid()::text and (storage.foldername(name))[3] = 'bank');

create or replace function public.iq_check_bank_doc(p_path text) returns void language plpgsql as $$
begin
  if coalesce(p_path, '') = '' then raise exception 'Sila muat naik penyata bank (atau tangkapan skrin akaun) yang menunjukkan nama dan nombor akaun anda.'; end if;
  if p_path not like 'affiliates/' || auth.uid()::text || '/bank/%' then raise exception 'Fail penyata bank tidak sah.'; end if;
end $$;

create or replace function public.affiliate_join(full_name text, phone text, promo_channel text, bank_name text, bank_account_name text, bank_account_no text,
  bank_doc text, agree boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
#variable_conflict use_variable
declare acct text := regexp_replace(coalesce(bank_account_no, ''), '\D', '', 'g'); em text; c text;
begin
  if auth.uid() is null then raise exception 'Sila log masuk dahulu.'; end if;
  -- permohonan yang pernah ditolak boleh mendaftar semula (rekod lama dikemas kini)
  if exists (select 1 from affiliates where user_id = auth.uid() and status <> 'rejected') then raise exception 'Anda sudah mendaftar sebagai affiliate.'; end if;
  if not coalesce(agree, false) then raise exception 'Sila bersetuju dengan terma program affiliate.'; end if;
  if length(trim(coalesce(full_name, ''))) < 3 then raise exception 'Nama penuh diperlukan.'; end if;
  if length(regexp_replace(coalesce(phone, ''), '\D', '', 'g')) < 9 then raise exception 'Nombor telefon tidak lengkap.'; end if;
  if coalesce(bank_name, '') = '' or length(trim(coalesce(bank_account_name, ''))) < 3 then raise exception 'Lengkapkan maklumat bank.'; end if;
  if length(acct) < 8 then raise exception 'Nombor akaun bank tidak lengkap.'; end if;
  perform iq_check_bank_doc(bank_doc);
  select email into em from profiles where id = auth.uid();
  if exists (select 1 from affiliates where user_id = auth.uid() and status = 'rejected') then
    update affiliates a set full_name = trim(full_name), phone = trim(phone), promo_channel = left(trim(coalesce(promo_channel, '')), 300), bank_name = bank_name,
      bank_account_name = trim(bank_account_name), bank_account_no = acct, bank_account_last4 = right(acct, 4), bank_doc_path = bank_doc, bank_doc_uploaded_at = now(),
      bank_doc_note = null, bank_verified = false, status = 'active', code = coalesce(a.code, aff_new_code(phone)), approved_at = now()
    where a.user_id = auth.uid() returning a.code into c;
    if to_regprocedure('public.iq_aff_log(uuid,text,text,text[],text)') is not null then
      perform iq_aff_log((select id from affiliates where user_id = auth.uid()), 'affiliate', 'resubmit', '{}', 'Mendaftar semula dengan maklumat & penyata baharu.');
    end if;
    return jsonb_build_object('ok', true, 'code', c, 'message', 'Pendaftaran berjaya. Bayar yuran keahlian untuk membuka dashboard affiliate.');
  end if;
  c := aff_new_code(phone);
  insert into affiliates (user_id, full_name, email, phone, promo_channel, bank_name, bank_account_name, bank_account_no, bank_account_last4,
                          bank_doc_path, bank_doc_uploaded_at, status, code, approved_at)
  values (auth.uid(), trim(full_name), em, trim(phone), left(trim(coalesce(promo_channel, '')), 300), bank_name, trim(bank_account_name), acct, right(acct, 4),
          bank_doc, now(), 'active', c, now());
  return jsonb_build_object('ok', true, 'code', c, 'message', 'Pendaftaran berjaya. Bayar yuran keahlian untuk membuka dashboard affiliate.');
end $$;

create or replace function public.affiliate_change_bank(bank_name text, bank_account_name text, bank_account_no text, bank_doc text) returns jsonb
language plpgsql security definer set search_path = public as $$
#variable_conflict use_variable
declare acct text := regexp_replace(coalesce(bank_account_no, ''), '\D', '', 'g');
begin
  if auth.uid() is null then raise exception 'Sila log masuk dahulu.'; end if;
  if length(acct) < 8 then raise exception 'Nombor akaun bank tidak lengkap.'; end if;
  perform iq_check_bank_doc(bank_doc);
  update affiliates set bank_name = bank_name, bank_account_name = trim(bank_account_name), bank_account_no = acct, bank_account_last4 = right(acct, 4),
    bank_verified = false, bank_doc_path = bank_doc, bank_doc_uploaded_at = now(), bank_doc_note = null
  where user_id = auth.uid();
  if not found then raise exception 'Akaun affiliate tidak ditemui.'; end if;
  if to_regprocedure('public.iq_aff_log(uuid,text,text,text[],text)') is not null then
    perform iq_aff_log((select id from affiliates where user_id = auth.uid()), 'affiliate', 'resubmit', '{}', 'Maklumat bank dan penyata baharu dihantar.');
  end if;
  return jsonb_build_object('ok', true, 'message', 'Akaun bank dan penyata dihantar. Menunggu pengesahan admin.');
end $$;

-- Admin: sahkan / minta penyata baharu
create or replace function public.admin_affiliate_bank(p_id uuid, p_action text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform iq_need_admin();
  if p_action = 'verify' then
    update affiliates set bank_verified = true, bank_doc_note = null where id = p_id;
    if not found then raise exception 'Affiliate tidak ditemui.'; end if;
    return jsonb_build_object('ok', true, 'message', 'Akaun bank disahkan. Affiliate layak menerima payout.');
  elsif p_action = 'reject' then
    if length(trim(coalesce(p_note, ''))) < 5 then raise exception 'Tulis sebab supaya affiliate tahu apa yang perlu dibetulkan.'; end if;
    update affiliates set bank_verified = false, bank_doc_note = left(trim(p_note), 300) where id = p_id;
    if not found then raise exception 'Affiliate tidak ditemui.'; end if;
    return jsonb_build_object('ok', true, 'message', 'Affiliate diminta muat naik penyata / maklumat bank yang betul.');
  end if;
  raise exception 'Tindakan tidak dikenali.';
end $$;

-- Notifikasi admin: akaun bank affiliate menunggu pengesahan (dibaca oleh loceng admin)
create or replace function public.admin_affiliate_bank_queue() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform iq_need_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', 'ab:' || a.id || ':' || coalesce(a.bank_doc_uploaded_at::text, ''), 'type', 'affiliate',
      'at', coalesce(a.bank_doc_uploaded_at, a.created_at), 'title', 'Sahkan akaun bank affiliate',
      'detail', a.full_name || ' · ' || a.bank_name || ' ····' || a.bank_account_last4 ||
        case when a.membership_expires_at is not null then ' · sudah bayar yuran' else ' · belum bayar yuran' end,
      'ref', a.id, 'action', true) order by coalesce(a.bank_doc_uploaded_at, a.created_at) desc)
    from affiliates a where a.status = 'active' and not a.bank_verified and a.bank_doc_path is not null and a.bank_doc_note is null), '[]');
end $$;

grant execute on function public.affiliate_join(text, text, text, text, text, text, text, boolean), public.affiliate_change_bank(text, text, text, text),
  public.admin_affiliate_bank(uuid, text, text), public.admin_affiliate_bank_queue() to authenticated;
-- Fungsi lama (tanpa penyata bank) ditutup supaya semua pendaftaran / tukar bank mesti ada penyata
revoke execute on function public.affiliate_apply(text, text, text, text, text, text, boolean) from public, anon, authenticated;
revoke execute on function public.affiliate_update_bank(text, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 6. Daftar affiliate sekali jalan (tanpa akaun terdahulu) + status / notifikasi bank
-- ---------------------------------------------------------------------
alter table public.affiliates add column if not exists bank_verified_at timestamptz;
alter table public.affiliates add column if not exists bank_note_at timestamptz;

-- Dipanggil oleh fungsi Netlify "affiliate-signup" (service role) selepas akaun log masuk dicipta
create or replace function public.affiliate_join_for(p_user uuid, p_full_name text, p_phone text, p_channel text, p_bank_name text,
  p_bank_account_name text, p_bank_account_no text, p_bank_doc text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare acct text := regexp_replace(coalesce(p_bank_account_no, ''), '\D', '', 'g'); em text; c text;
begin
  if exists (select 1 from affiliates where user_id = p_user) then raise exception 'Akaun ini sudah mendaftar sebagai affiliate.'; end if;
  if length(trim(coalesce(p_full_name, ''))) < 3 then raise exception 'Nama penuh diperlukan.'; end if;
  if length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) < 9 then raise exception 'Nombor telefon tidak lengkap.'; end if;
  if coalesce(p_bank_name, '') = '' or length(trim(coalesce(p_bank_account_name, ''))) < 3 then raise exception 'Lengkapkan maklumat bank.'; end if;
  if length(acct) < 8 then raise exception 'Nombor akaun bank tidak lengkap.'; end if;
  if coalesce(p_bank_doc, '') not like 'affiliates/' || p_user::text || '/bank/%' then raise exception 'Sila muat naik penyata bank.'; end if;
  select email into em from auth.users where id = p_user;
  insert into profiles (id, email, full_name, phone) values (p_user, em, trim(p_full_name), trim(p_phone))
    on conflict (id) do update set full_name = coalesce(nullif(profiles.full_name, ''), excluded.full_name), phone = coalesce(nullif(profiles.phone, ''), excluded.phone);
  c := aff_new_code(p_phone);
  insert into affiliates (user_id, full_name, email, phone, promo_channel, bank_name, bank_account_name, bank_account_no, bank_account_last4,
                          bank_doc_path, bank_doc_uploaded_at, status, code, approved_at)
  values (p_user, trim(p_full_name), em, trim(p_phone), left(trim(coalesce(p_channel, '')), 300), p_bank_name, trim(p_bank_account_name), acct, right(acct, 4),
          p_bank_doc, now(), 'active', c, now());
  return jsonb_build_object('ok', true, 'code', c);
end $$;
revoke all on function public.affiliate_join_for(uuid, text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.affiliate_join_for(uuid, text, text, text, text, text, text, text) to service_role;

-- Masa pengesahan / permintaan pembetulan bank → notifikasi di dashboard affiliate
create or replace function public.admin_affiliate_bank(p_id uuid, p_action text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform iq_need_admin();
  if p_action = 'verify' then
    update affiliates set bank_verified = true, bank_verified_at = now(), bank_doc_note = null where id = p_id;
    if not found then raise exception 'Affiliate tidak ditemui.'; end if;
    return jsonb_build_object('ok', true, 'message', 'Akaun bank disahkan. Affiliate layak menerima payout.');
  elsif p_action = 'reject' then
    if length(trim(coalesce(p_note, ''))) < 5 then raise exception 'Tulis sebab supaya affiliate tahu apa yang perlu dibetulkan.'; end if;
    update affiliates set bank_verified = false, bank_doc_note = left(trim(p_note), 300), bank_note_at = now() where id = p_id;
    if not found then raise exception 'Affiliate tidak ditemui.'; end if;
    return jsonb_build_object('ok', true, 'message', 'Affiliate diminta muat naik penyata / maklumat bank yang betul.');
  end if;
  raise exception 'Tindakan tidak dikenali.';
end $$;

-- Terma affiliate untuk pelawat (belum log masuk) — borang "Daftar sebagai affiliate"
create or replace function public.affiliate_public_settings() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('rate_pct', st.rate_pct, 'hold_days', st.hold_days, 'min_payout_sen', st.min_payout_sen, 'payout_day', st.payout_day,
    'next_payout', aff_next_payout(), 'membership_fee_sen', st.membership_fee_sen, 'membership_days', st.membership_days, 'member_discount_pct', st.member_discount_pct)
  from aff_settings() st;
$$;
grant execute on function public.affiliate_public_settings() to anon, authenticated;

-- ---------------------------------------------------------------------
-- 7. Daftar seller sekali jalan (tanpa akaun terdahulu)
--    Fungsi Netlify "seller-signup" cipta akaun, pelayar muat naik dokumen melalui pautan bertandatangan,
--    kemudian permohonan dihantar melalui fungsi ini (logik sama seperti seller_apply).
-- ---------------------------------------------------------------------
create or replace function public.seller_apply_for(p_user uuid,
  store_name text, seller_type text, full_name text, id_no text, phone text, address text,
  bank_name text, bank_account_name text, bank_account_no text, declarations boolean[], signature text,
  about text default null, ssm_no text default null, documents jsonb default '[]') returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('iq.server_signup', 'on', true);
  insert into profiles (id, email, full_name, phone) select p_user, u.email, trim(full_name), trim(phone) from auth.users u where u.id = p_user
    on conflict (id) do update set full_name = coalesce(nullif(profiles.full_name, ''), excluded.full_name), phone = coalesce(nullif(profiles.phone, ''), excluded.phone);
  return seller_apply(store_name, seller_type, full_name, id_no, phone, address, bank_name, bank_account_name, bank_account_no,
    declarations, signature, about, ssm_no, documents);
end $$;
revoke all on function public.seller_apply_for(uuid, text, text, text, text, text, text, text, text, text, boolean[], text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.seller_apply_for(uuid, text, text, text, text, text, text, text, text, text, boolean[], text, text, text, jsonb) to service_role;

-- Halaman Akaun: status affiliate / seller pengguna (untuk butang "Jana pendapatan")
create or replace function public.my_roles() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'affiliate', (select jsonb_build_object('status', a.status, 'code', a.code, 'member', a.membership_expires_at is not null and a.membership_expires_at > now())
                  from affiliates a where a.user_id = auth.uid()),
    'seller', (select jsonb_build_object('status', s.status, 'store_name', s.store_name) from sellers s where s.user_id = auth.uid()),
    'rate_pct', (select rate_pct from aff_settings()));
$$;
grant execute on function public.my_roles() to authenticated;

-- ---------------------------------------------------------------------
-- 8. Senarai tugasan admin yang BELUM SELESAI (badge menu + butang "Lihat")
--    Kekal dipaparkan selagi kerja belum dibuat — hilang sendiri bila selesai.
-- ---------------------------------------------------------------------
-- Seller tidak aktif = tiada jualan DAN tiada log masuk selama 6 bulan berturut-turut (180 hari)
alter table public.sellers add column if not exists inactive_notified_at timestamptz;
create or replace function public.iq_last_login(p_user uuid) returns timestamptz
language plpgsql stable security definer set search_path = public, auth as $fn$
declare t timestamptz;
begin
  begin execute 'select last_sign_in_at from auth.users where id = $1' into t using p_user;
  exception when undefined_column then t := null; end;
  return t;
end $fn$;
revoke all on function public.iq_last_login(uuid) from public, anon, authenticated;
create or replace function public.seller_last_activity(p_seller uuid) returns timestamptz
language sql stable security definer set search_path = public as $fn$
  select greatest(
    (select max(e.created_at) from seller_earnings e where e.seller_id = s.id and not e.is_adjustment and e.status <> 'cancelled'),
    iq_last_login(s.user_id))
  from sellers s where s.id = p_seller;
$fn$;
create or replace function public.seller_is_inactive(p_seller uuid) returns boolean
language sql stable security definer set search_path = public as $fn$
  select s.status = 'active' and coalesce(seller_last_activity(s.id), s.approved_at, s.created_at) < now() - interval '180 days'
  from sellers s where s.id = p_seller;
$fn$;
revoke all on function public.seller_last_activity(uuid) from public, anon, authenticated;
revoke all on function public.seller_is_inactive(uuid) from public, anon, authenticated;

create or replace function public.admin_pending_tasks() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb := '[]';
begin
  perform iq_need_admin();
  select coalesce(jsonb_agg(x order by (x->>'at')::timestamptz), '[]') into r from (
    -- Affiliate: sahkan akaun bank berdasarkan penyata
    select jsonb_build_object('key', 'ab:' || a.id, 'view', 'affiliates', 'type', 'affiliate', 'ref', a.id,
      'at', coalesce(a.bank_doc_uploaded_at, a.created_at), 'title', 'Sahkan akaun bank affiliate',
      'detail', a.full_name || ' · ' || coalesce(a.bank_name, '') || ' ····' || coalesce(a.bank_account_last4, '')) x
      from affiliates a where a.status = 'active' and not a.bank_verified and a.bank_doc_path is not null and a.bank_doc_note is null
    union all
    select jsonb_build_object('key', 'ap:' || a.id, 'view', 'affiliates', 'type', 'affiliate', 'ref', a.id, 'at', a.created_at,
      'title', 'Permohonan affiliate menunggu kelulusan', 'detail', a.full_name || ' · ' || coalesce(a.email, ''))
      from affiliates a where a.status = 'pending'
    union all
    select jsonb_build_object('key', 'apo:' || p.id, 'view', 'affiliates', 'type', 'affiliate', 'ref', p.affiliate_id, 'at', p.created_at,
      'title', 'Bayar komisen affiliate RM' || to_char(p.amount_sen / 100.0, 'FM999990.00'), 'detail', coalesce(a.full_name, '') || ' · ' || coalesce(p.ref, ''))
      from affiliate_payouts p join affiliates a on a.id = p.affiliate_id where p.status = 'pending'
    union all
    -- Seller
    select jsonb_build_object('key', 'sp:' || s.id, 'view', 'sellers', 'type', 'seller', 'seller_id', s.id, 'at', s.created_at,
      'title', 'Permohonan seller menunggu kelulusan', 'detail', s.store_name || ' · ' || s.full_name)
      from sellers s where s.status = 'pending'
    union all
    select jsonb_build_object('key', 'sr:' || s.id, 'view', 'sellers', 'type', 'seller', 'seller_id', s.id, 'at', s.rename_request->>'requested_at',
      'title', 'Permohonan tukar nama kedai', 'detail', s.store_name || ' → ' || (s.rename_request->>'name'))
      from sellers s where s.rename_request->>'status' = 'pending'
    union all
    select jsonb_build_object('key', 'sb:' || s.id, 'view', 'sellers', 'type', 'seller', 'seller_id', s.id, 'at', coalesce(s.bank_updated_at, s.approved_at, s.created_at),
      'title', 'Sahkan akaun bank seller', 'detail', s.store_name || ' · ' || coalesce(s.bank_name, ''))
      from sellers s where s.status = 'active' and not s.bank_verified
    union all
    select jsonb_build_object('key', 'pr:' || p.id, 'view', 'sellers', 'type', 'product', 'pid', p.id,
      'at', coalesce((to_jsonb(p)->>'updated_at')::timestamptz, p.created_at), 'title', 'Semak produk seller', 'detail', p.title || ' · ' || coalesce(p.seller_name, ''))
      from products p where p.seller_id is not null and p.review_status = 'pending' and p.archived_at is null
    union all
    select jsonb_build_object('key', 'spo:' || p.id, 'view', 'sellers', 'type', 'seller', 'seller_id', p.seller_id, 'at', p.created_at,
      'title', 'Bayar hak seller RM' || to_char(p.amount_sen / 100.0, 'FM999990.00'), 'detail', coalesce(s.store_name, '') || ' · ' || p.period)
      from seller_payouts p join sellers s on s.id = p.seller_id where p.status = 'pending'
    union all
    -- Seller tidak aktif: tiada jualan & tiada log masuk 6 bulan berturut-turut (lihat §17)
    select jsonb_build_object('key', 'si:' || s.id, 'view', 'activity', 'type', 'seller', 'seller_id', s.id, 'at', coalesce(s.inactive_notified_at, now()),
      'title', 'Seller tidak aktif 6 bulan', 'detail', s.store_name || ' · tiada jualan & log masuk sejak ' || to_char(coalesce(seller_last_activity(s.id), s.approved_at, s.created_at) at time zone 'Asia/Kuala_Lumpur', 'DD/MM/YYYY'))
      from sellers s where seller_is_inactive(s.id)
  ) q;
  -- Aduan & ulasan yang perlu tindakan (05-aduan.sql, 06-ulasan.sql)
  return r || coalesce((select jsonb_agg(t) from (
      select jsonb_build_object('key', 'cp:' || (x->>'ref'), 'view', 'complaints', 'type', 'complaint', 'ref', x->>'ref', 'at', x->>'at',
        'title', case when x->>'title' = 'Seller lewat membalas aduan' then x->>'title' else 'Balas aduan pelanggan' end, 'detail', x->>'detail') t
      from jsonb_array_elements(public.admin_activity_complaints(3650)) x where (x->>'action')::boolean
      union all
      select jsonb_build_object('key', 'rv:' || (x->>'ref'), 'view', 'reviews', 'type', 'review', 'ref', x->>'ref', 'at', x->>'at',
        'title', 'Luluskan ulasan pelanggan', 'detail', x->>'detail')
      from jsonb_array_elements(public.admin_activity_reviews(3650)) x where (x->>'action')::boolean) y), '[]');
end $$;
grant execute on function public.admin_pending_tasks() to authenticated;

-- ---------------------------------------------------------------------
-- 9. Semakan kelengkapan dokumen affiliate (admin): adakah e-mel pendaftar sudah disahkan
-- ---------------------------------------------------------------------
create or replace function public.admin_user_email_confirmed(p_user uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  perform iq_need_admin();
  return exists (select 1 from auth.users u where u.id = p_user and u.email_confirmed_at is not null);
end $$;
grant execute on function public.admin_user_email_confirmed(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 10. Maklum balas admin → affiliate (dokumen tidak lengkap / ditolak)
--     Admin pilih perkara yang tidak lengkap + tulis sebab. Affiliate nampak di halaman affiliate
--     dan boleh betulkan (hantar semula bank + penyata) atau mendaftar semula jika ditolak.
-- ---------------------------------------------------------------------
alter table public.affiliates add column if not exists feedback jsonb not null default '[]';
alter table public.affiliates add column if not exists reject_reason text;

create or replace function public.iq_aff_log(p_id uuid, p_by text, p_kind text, p_items text[], p_message text) returns void
language sql security definer set search_path = public as $$
  update affiliates set feedback = coalesce(feedback, '[]') || jsonb_build_array(jsonb_build_object(
    'at', now(), 'by', p_by, 'kind', p_kind, 'items', to_jsonb(coalesce(p_items, '{}')), 'message', left(coalesce(p_message, ''), 1000)))
  where id = p_id;
$$;
revoke all on function public.iq_aff_log(uuid, text, text, text[], text) from public, anon, authenticated;

create or replace function public.admin_affiliate_feedback(p_id uuid, p_kind text, p_items text[], p_message text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a affiliates; summary text;
begin
  perform iq_need_admin();
  select * into a from affiliates where id = p_id for update;
  if not found then raise exception 'Affiliate tidak ditemui.'; end if;
  if p_kind not in ('request', 'reject') then raise exception 'Tindakan tidak dikenali.'; end if;
  if coalesce(array_length(p_items, 1), 0) = 0 and length(trim(coalesce(p_message, ''))) < 5 then
    raise exception 'Pilih sekurang-kurangnya satu perkara atau tulis sebab, supaya affiliate tahu apa yang perlu dibetulkan.';
  end if;
  summary := left(concat_ws(' — ', nullif(array_to_string(p_items, '; '), ''), nullif(trim(coalesce(p_message, '')), '')), 300);
  if p_kind = 'request' then
    update affiliates set bank_verified = false, bank_doc_note = summary, bank_note_at = now() where id = a.id;
  else
    update affiliates set status = 'rejected', reject_reason = summary, bank_doc_note = null where id = a.id;
  end if;
  perform iq_aff_log(a.id, 'admin', p_kind, p_items, p_message);
  return jsonb_build_object('ok', true, 'email', a.email, 'full_name', a.full_name,
    'message', case p_kind when 'request' then 'Maklum balas dihantar. Affiliate diminta melengkapkan dokumen.' else 'Permohonan ditolak dan sebabnya dihantar kepada affiliate.' end);
end $$;
grant execute on function public.admin_affiliate_feedback(uuid, text, text[], text) to authenticated;

-- ---------------------------------------------------------------------
-- 11. Maklum balas admin → seller (dokumen tidak lengkap / ditolak) + daftar semula
--     Butiran (perkara + mesej) disimpan dalam info_request supaya seller nampak terus di halaman seller.
-- ---------------------------------------------------------------------
alter table public.sellers add column if not exists feedback jsonb not null default '[]';
alter table public.sellers add column if not exists reject_reason text;

create or replace function public.iq_seller_log(p_id uuid, p_by text, p_kind text, p_items text[], p_message text) returns void
language sql security definer set search_path = public as $$
  update sellers set feedback = coalesce(feedback, '[]') || jsonb_build_array(jsonb_build_object(
    'at', now(), 'by', p_by, 'kind', p_kind, 'items', to_jsonb(coalesce(p_items, '{}')), 'message', left(coalesce(p_message, ''), 1000)))
  where id = p_id;
$$;
revoke all on function public.iq_seller_log(uuid, text, text, text[], text) from public, anon, authenticated;

-- Seller hantar dokumen tambahan → catat dalam sejarah maklum balas
create or replace function public.sellers_feedback_reply_log() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (old.info_request->>'responded_at') is null and (new.info_request->>'responded_at') is not null then
    new.feedback := coalesce(new.feedback, '[]') || jsonb_build_array(jsonb_build_object('at', now(), 'by', 'seller', 'kind', 'resubmit', 'items', '[]'::jsonb,
      'message', coalesce(nullif(new.info_request->>'reply', ''), 'Dokumen tambahan dihantar.')));
  end if;
  return new;
end $$;
drop trigger if exists sellers_feedback_reply_log on public.sellers;
create trigger sellers_feedback_reply_log before update of info_request on public.sellers for each row execute function public.sellers_feedback_reply_log();

create or replace function public.admin_seller_feedback(p_id uuid, p_kind text, p_items text[], p_message text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s sellers; summary text;
begin
  perform iq_need_admin();
  select * into s from sellers where id = p_id for update;
  if not found then raise exception 'Seller tidak ditemui.'; end if;
  if p_kind not in ('request', 'reject') then raise exception 'Tindakan tidak dikenali.'; end if;
  if coalesce(array_length(p_items, 1), 0) = 0 and length(trim(coalesce(p_message, ''))) < 5 then
    raise exception 'Pilih sekurang-kurangnya satu perkara atau tulis sebab, supaya seller tahu apa yang perlu dibetulkan.';
  end if;
  summary := left(concat_ws(' — ', nullif(array_to_string(p_items, '; '), ''), nullif(trim(coalesce(p_message, '')), '')), 600);
  if p_kind = 'request' then
    if s.status not in ('pending', 'active') then raise exception 'Hanya seller pending / aktif boleh diminta melengkapkan dokumen.'; end if;
    update sellers set info_request = jsonb_build_object('note', summary, 'items', to_jsonb(coalesce(p_items, '{}')), 'message', trim(coalesce(p_message, '')),
      'kind', 'request', 'at', now(), 'responded_at', null, 'reply', null) where id = s.id;
  else
    update sellers set status = 'rejected', reject_reason = summary,
      info_request = jsonb_build_object('note', summary, 'items', to_jsonb(coalesce(p_items, '{}')), 'message', trim(coalesce(p_message, '')), 'kind', 'reject', 'at', now())
    where id = s.id;
    update products set active = false where seller_id = s.id;
  end if;
  perform iq_seller_log(s.id, 'admin', p_kind, p_items, p_message);
  return jsonb_build_object('ok', true, 'email', s.email, 'store_name', s.store_name,
    'message', case p_kind when 'request' then 'Maklum balas dihantar. Seller diminta melengkapkan dokumen.' else 'Permohonan seller ditolak dan sebabnya dihantar.' end);
end $$;
grant execute on function public.admin_seller_feedback(uuid, text, text[], text) to authenticated;

-- Seller yang ditolak boleh mendaftar semula: rekod lama dibuang (hanya jika tiada produk / jualan)
create or replace function public.seller_reapply_reset() returns jsonb language plpgsql security definer set search_path = public as $$
declare s sellers;
begin
  if auth.uid() is null then raise exception 'Sila log masuk dahulu.'; end if;
  select * into s from sellers where user_id = auth.uid();
  if not found then return jsonb_build_object('ok', true); end if;
  if s.status <> 'rejected' then raise exception 'Hanya permohonan yang ditolak boleh didaftar semula.'; end if;
  if exists (select 1 from products where seller_id = s.id) or exists (select 1 from seller_earnings where seller_id = s.id) then
    raise exception 'Akaun seller ini mempunyai rekod produk / jualan. Sila hubungi admin.';
  end if;
  delete from sellers where id = s.id;
  return jsonb_build_object('ok', true, 'message', 'Sila isi semula borang pendaftaran seller.');
end $$;
grant execute on function public.seller_reapply_reset() to authenticated;

-- Senarai seller untuk admin: tambah sejarah maklum balas, sebab ditolak & user_id (untuk semak e-mel disahkan)
create or replace function public.admin_sellers() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform iq_need_admin(); perform seller_mature();
  return coalesce((select jsonb_agg(seller_public(s) || seller_stats(s.id) || jsonb_build_object('id_no', s.id_no, 'bank_account_no', s.bank_account_no,
    'documents', s.documents, 'agreement', s.agreement, 'rate', case when s.status = 'active' then seller_rate_info(s.id) end,
    'user_id', s.user_id, 'feedback', coalesce(s.feedback, '[]'), 'reject_reason', s.reject_reason) order by (s.status = 'pending') desc, s.created_at desc) from sellers s), '[]');
end $$;

-- ---------------------------------------------------------------------
-- 12. Seller betulkan maklumat + hantar dokumen dalam SATU langkah (semasa permohonan pending)
--     Maklumat yang ditukar (cth: alamat) terus dikemas kini dalam akaun seller dan admin nampak serta-merta.
-- ---------------------------------------------------------------------
create or replace function public.seller_resubmit(p_info jsonb default '{}', p_documents jsonb default '[]', p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s sellers; docs jsonb; changed text[] := '{}'; v text; acct text; reply text; was_open boolean;
begin
  if auth.uid() is null then raise exception 'Sila log masuk dahulu.'; end if;
  select * into s from sellers where user_id = auth.uid() for update;
  if not found then raise exception 'Akaun seller tidak ditemui.'; end if;
  if s.status <> 'pending' then raise exception 'Hanya permohonan yang sedang disemak boleh dikemas kini di sini.'; end if;
  p_info := coalesce(p_info, '{}');
  was_open := s.info_request is not null and (s.info_request->>'responded_at') is null;

  v := trim(coalesce(p_info->>'full_name', ''));
  if v <> '' and v is distinct from s.full_name then
    if length(v) < 3 then raise exception 'Nama penuh terlalu pendek.'; end if;
    s.full_name := left(v, 120); changed := array_append(changed, 'Nama penuh'); end if;
  v := trim(coalesce(p_info->>'phone', ''));
  if v <> '' and v is distinct from s.phone then
    if length(regexp_replace(v, '\D', '', 'g')) < 9 then raise exception 'Nombor telefon tidak lengkap.'; end if;
    s.phone := left(v, 20); changed := array_append(changed, 'No. telefon'); end if;
  v := trim(coalesce(p_info->>'address', ''));
  if v <> '' and v is distinct from s.address then
    if length(v) < 10 then raise exception 'Alamat terlalu pendek — tulis alamat penuh (no. rumah, jalan, poskod, bandar, negeri).'; end if;
    s.address := left(v, 300); changed := array_append(changed, 'Alamat'); end if;
  v := upper(trim(coalesce(p_info->>'id_no', '')));
  if v <> '' and v is distinct from s.id_no then
    if length(regexp_replace(v, '\W', '', 'g')) < 6 then raise exception 'No. IC / pasport tidak lengkap.'; end if;
    s.id_no := left(v, 30); changed := array_append(changed, 'No. IC / pasport'); end if;
  v := upper(trim(coalesce(p_info->>'ssm_no', '')));
  if v <> '' and v is distinct from coalesce(s.ssm_no, '') then s.ssm_no := left(v, 40); changed := array_append(changed, 'No. SSM'); end if;
  v := trim(coalesce(p_info->>'about', ''));
  if v <> '' and v is distinct from coalesce(s.about, '') then s.about := left(v, 300); changed := array_append(changed, 'Penerangan kedai'); end if;
  v := trim(coalesce(p_info->>'bank_name', ''));
  if v <> '' and v is distinct from s.bank_name then s.bank_name := left(v, 60); s.bank_verified := false; changed := array_append(changed, 'Bank'); end if;
  v := trim(coalesce(p_info->>'bank_account_name', ''));
  if v <> '' and v is distinct from s.bank_account_name then
    if length(v) < 3 then raise exception 'Nama pemegang akaun terlalu pendek.'; end if;
    s.bank_account_name := left(v, 120); s.bank_verified := false; changed := array_append(changed, 'Nama pemegang akaun'); end if;
  acct := regexp_replace(coalesce(p_info->>'bank_account_no', ''), '\D', '', 'g');
  if acct <> '' and acct is distinct from s.bank_account_no then
    if length(acct) < 8 then raise exception 'Nombor akaun bank tidak lengkap.'; end if;
    s.bank_account_no := acct; s.bank_verified := false; changed := array_append(changed, 'No. akaun bank'); end if;

  docs := seller_docs_clean(coalesce(p_documents, '[]'), auth.uid());
  if coalesce(array_length(changed, 1), 0) = 0 and jsonb_array_length(docs) = 0 and length(trim(coalesce(p_note, ''))) < 3 then
    raise exception 'Tiada perubahan. Betulkan maklumat atau muat naik dokumen yang diminta.';
  end if;

  reply := concat_ws(' · ',
    case when array_length(changed, 1) > 0 then 'Dikemas kini: ' || array_to_string(changed, ', ') end,
    case when jsonb_array_length(docs) > 0 then jsonb_array_length(docs) || ' dokumen baharu' end,
    nullif(trim(coalesce(p_note, '')), ''));

  update sellers set full_name = s.full_name, phone = s.phone, address = s.address, id_no = s.id_no, ssm_no = s.ssm_no, about = s.about,
    bank_name = s.bank_name, bank_account_name = s.bank_account_name, bank_account_no = s.bank_account_no, bank_verified = s.bank_verified,
    bank_updated_at = case when s.bank_verified is distinct from bank_verified or s.bank_account_no is distinct from bank_account_no then now() else bank_updated_at end,
    documents = documents || docs,
    info_request = case when info_request is null then null else info_request || jsonb_build_object('responded_at', now(), 'reply', left(reply, 600)) end
  where id = s.id;
  -- bila permintaan admin masih terbuka, pencetus (trigger) sudah mencatat; selain itu catat di sini
  if not was_open then perform iq_seller_log(s.id, 'seller', 'resubmit', '{}', reply); end if;
  update profiles set full_name = s.full_name, phone = s.phone where id = auth.uid();
  return jsonb_build_object('ok', true, 'changed', to_jsonb(changed), 'message',
    'Terima kasih! ' || coalesce(nullif(reply, ''), 'Maklumat dihantar') || '. Admin akan menyemak semula permohonan anda.');
end $$;

grant execute on function public.seller_resubmit(jsonb, jsonb, text) to authenticated;

-- Affiliate: betulkan maklumat (nama / telefon / saluran) + bank + penyata dalam SATU langkah
create or replace function public.affiliate_resubmit(p_info jsonb default '{}', p_bank_doc text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a affiliates; changed text[] := '{}'; v text; acct text; reply text;
begin
  if auth.uid() is null then raise exception 'Sila log masuk dahulu.'; end if;
  select * into a from affiliates where user_id = auth.uid() for update;
  if not found then raise exception 'Akaun affiliate tidak ditemui.'; end if;
  if a.status not in ('pending', 'active') then raise exception 'Akaun ini tidak boleh dikemas kini di sini.'; end if;
  p_info := coalesce(p_info, '{}');
  v := trim(coalesce(p_info->>'full_name', ''));
  if v <> '' and v is distinct from a.full_name then
    if length(v) < 3 then raise exception 'Nama penuh terlalu pendek.'; end if;
    a.full_name := left(v, 120); changed := array_append(changed, 'Nama penuh'); end if;
  v := trim(coalesce(p_info->>'phone', ''));
  if v <> '' and v is distinct from a.phone then
    if length(regexp_replace(v, '\D', '', 'g')) < 9 then raise exception 'Nombor telefon tidak lengkap.'; end if;
    a.phone := left(v, 20); changed := array_append(changed, 'No. telefon'); end if;
  v := trim(coalesce(p_info->>'promo_channel', ''));
  if v <> '' and v is distinct from coalesce(a.promo_channel, '') then a.promo_channel := left(v, 300); changed := array_append(changed, 'Saluran promosi'); end if;
  v := trim(coalesce(p_info->>'bank_name', ''));
  if v <> '' and v is distinct from a.bank_name then a.bank_name := left(v, 60); changed := array_append(changed, 'Bank'); end if;
  v := trim(coalesce(p_info->>'bank_account_name', ''));
  if v <> '' and v is distinct from a.bank_account_name then
    if length(v) < 3 then raise exception 'Nama pemegang akaun terlalu pendek.'; end if;
    a.bank_account_name := left(v, 120); changed := array_append(changed, 'Nama pemegang akaun'); end if;
  acct := regexp_replace(coalesce(p_info->>'bank_account_no', ''), '\D', '', 'g');
  if acct <> '' and acct is distinct from a.bank_account_no then
    if length(acct) < 8 then raise exception 'Nombor akaun bank tidak lengkap.'; end if;
    a.bank_account_no := acct; changed := array_append(changed, 'No. akaun bank'); end if;
  if p_bank_doc is not null then perform iq_check_bank_doc(p_bank_doc); changed := array_append(changed, 'Penyata bank baharu'); end if;
  if coalesce(array_length(changed, 1), 0) = 0 then raise exception 'Tiada perubahan. Betulkan maklumat atau muat naik penyata yang diminta.'; end if;
  -- maklumat bank berubah tanpa penyata baharu → minta penyata
  if p_bank_doc is null and (changed && array['Bank', 'Nama pemegang akaun', 'No. akaun bank']) then
    raise exception 'Anda menukar maklumat bank — sila muat naik penyata bank yang sepadan.';
  end if;
  reply := 'Dikemas kini: ' || array_to_string(changed, ', ');
  update affiliates set full_name = a.full_name, phone = a.phone, promo_channel = a.promo_channel,
    bank_name = a.bank_name, bank_account_name = a.bank_account_name, bank_account_no = a.bank_account_no, bank_account_last4 = right(a.bank_account_no, 4),
    bank_verified = case when p_bank_doc is not null then false else bank_verified end,
    bank_doc_path = coalesce(p_bank_doc, bank_doc_path), bank_doc_uploaded_at = case when p_bank_doc is not null then now() else bank_doc_uploaded_at end,
    bank_doc_note = null
  where id = a.id;
  update profiles set full_name = a.full_name, phone = a.phone where id = auth.uid();
  perform iq_aff_log(a.id, 'affiliate', 'resubmit', '{}', reply);
  return jsonb_build_object('ok', true, 'message', 'Terima kasih! ' || reply || '. Admin akan menyemak semula.');
end $$;
grant execute on function public.affiliate_resubmit(jsonb, text) to authenticated;

-- ---------------------------------------------------------------------
-- 13. Rekod e-mel alu-aluan yang sudah dihantar (supaya setiap jenis dihantar sekali sahaja)
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists emails_sent jsonb not null default '{}';

-- ---------------------------------------------------------------------
-- 14. Affiliate jemputan (A jemput B) + KPI jualan bulanan & bonus
--     • B yang mendaftar melalui pautan A direkod "dijemput oleh A" (invited_by).
--     • A TIDAK mendapat komisen daripada jualan B kepada pelanggan lain.
--     • KPI A = jualan melalui kod A dalam bulan itu (pesanan berbayar, bukan refund).
--       Yuran keahlian affiliate jemputan hanya dikira jika admin menghidupkan kpi_count_membership (default OFF).
--     • Bonus = peratus peringkat tertinggi yang dicapai × jumlah jualan KPI. Admin meluluskan → masuk payout biasa.
-- ---------------------------------------------------------------------
alter table public.affiliates add column if not exists invited_by uuid references public.affiliates(id) on delete set null;
alter table public.affiliates add column if not exists invited_at timestamptz;
create index if not exists affiliates_invited_idx on public.affiliates (invited_by);
alter table public.affiliate_settings add column if not exists kpi_enabled boolean not null default true;
alter table public.affiliate_settings add column if not exists kpi_tiers jsonb not null default '[{"min_sen":200000,"pct":5},{"min_sen":500000,"pct":10}]';
alter table public.affiliate_settings add column if not exists kpi_count_membership boolean not null default false;
-- bonus disimpan sebagai pelarasan komisen (tiada pesanan) supaya ikut payout biasa
alter table public.commissions alter column order_id drop not null;

create table if not exists public.affiliate_bonuses (
  id uuid primary key default gen_random_uuid(),
  affiliate_id uuid not null references public.affiliates(id) on delete cascade,
  period text not null check (period ~ '^\d{4}-\d{2}$'),
  sales_sen int not null default 0,
  membership_sen int not null default 0,
  total_sen int not null default 0,
  pct int not null default 0,
  amount_sen int not null default 0,
  status text not null default 'approved' check (status in ('approved', 'cancelled')),
  commission_id uuid references public.commissions(id) on delete set null,
  approved_at timestamptz not null default now(),
  unique (affiliate_id, period)
);
alter table public.affiliate_bonuses enable row level security;

-- Rekod penjemput (sekali sahaja, dalam 30 hari pertama, bukan diri sendiri)
create or replace function public.iq_set_inviter(p_user uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me affiliates; inv affiliates; c text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  select * into me from affiliates where user_id = p_user;
  if not found or c = '' then return jsonb_build_object('ok', false); end if;
  if me.invited_by is not null then return jsonb_build_object('ok', true, 'already', true); end if;
  if me.created_at < now() - interval '30 days' then return jsonb_build_object('ok', false, 'reason', 'expired'); end if;
  select * into inv from affiliates where code = c and status = 'active' and user_id <> p_user;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_inviter'); end if;
  update affiliates set invited_by = inv.id, invited_at = now() where id = me.id;
  return jsonb_build_object('ok', true, 'inviter', inv.full_name);
end $$;
revoke all on function public.iq_set_inviter(uuid, text) from public, anon, authenticated;
grant execute on function public.iq_set_inviter(uuid, text) to service_role;
create or replace function public.affiliate_set_inviter(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sila log masuk dahulu.'; end if;
  return iq_set_inviter(auth.uid(), p_code);
end $$;
grant execute on function public.affiliate_set_inviter(text) to authenticated;

-- Pengiraan KPI satu affiliate untuk satu bulan ('YYYY-MM', waktu Malaysia)
create or replace function public.aff_kpi(p_aff uuid, p_period text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare st affiliate_settings := aff_settings(); t0 timestamptz; t1 timestamptz; sales int; mem int := 0; tot int; pct int := 0; nxt int; t jsonb;
begin
  t0 := (p_period || '-01')::timestamp at time zone 'Asia/Kuala_Lumpur';
  t1 := ((p_period || '-01')::date + interval '1 month')::timestamp at time zone 'Asia/Kuala_Lumpur';
  select coalesce(sum(total_sen), 0) into sales from orders
   where affiliate_id = p_aff and status = 'paid' and order_type = 'shop' and not self_referral and paid_at >= t0 and paid_at < t1;
  if st.kpi_count_membership then
    select coalesce(sum(o.total_sen), 0) into mem from orders o join affiliates b on b.user_id = o.user_id
     where b.invited_by = p_aff and o.order_type = 'membership' and o.status = 'paid' and o.paid_at >= t0 and o.paid_at < t1;
  end if;
  tot := sales + mem;
  for t in select * from jsonb_array_elements(coalesce(st.kpi_tiers, '[]')) order by (value->>'min_sen')::int loop
    if tot >= (t->>'min_sen')::int then pct := (t->>'pct')::int;
    elsif nxt is null then nxt := (t->>'min_sen')::int; end if;
  end loop;
  return jsonb_build_object('period', p_period, 'sales_sen', sales, 'membership_sen', mem, 'total_sen', tot, 'pct', pct,
    'bonus_sen', (tot * pct / 100), 'next_min_sen', nxt, 'tiers', st.kpi_tiers, 'count_membership', st.kpi_count_membership, 'enabled', st.kpi_enabled);
end $$;
revoke all on function public.aff_kpi(uuid, text) from public, anon, authenticated;

-- Dashboard affiliate: KPI bulan ini & bulan lepas, sejarah bonus, senarai affiliate jemputan
create or replace function public.my_kpi() returns jsonb language plpgsql security definer set search_path = public as $$
declare a affiliates; cur text := to_char(now() at time zone 'Asia/Kuala_Lumpur', 'YYYY-MM');
  prev text := to_char((now() at time zone 'Asia/Kuala_Lumpur') - interval '1 month', 'YYYY-MM');
begin
  select * into a from affiliates where user_id = auth.uid();
  if not found then raise exception 'Akaun affiliate tidak ditemui.'; end if;
  return jsonb_build_object('current', aff_kpi(a.id, cur), 'previous', aff_kpi(a.id, prev),
    'bonuses', coalesce((select jsonb_agg(jsonb_build_object('period', period, 'total_sen', total_sen, 'pct', pct, 'amount_sen', amount_sen, 'status', status) order by period desc)
                         from affiliate_bonuses where affiliate_id = a.id and status = 'approved'), '[]'),
    'invited', coalesce((select jsonb_agg(jsonb_build_object('name', split_part(trim(b.full_name), ' ', 1), 'joined', b.invited_at,
                         'member', b.membership_expires_at is not null and b.membership_expires_at > now()) order by b.invited_at desc)
                         from affiliates b where b.invited_by = a.id), '[]'),
    'invited_by', (select split_part(trim(full_name), ' ', 1) from affiliates where id = a.invited_by));
end $$;
grant execute on function public.my_kpi() to authenticated;

-- Admin: senarai KPI semua affiliate untuk satu bulan
create or replace function public.admin_kpi_month(p_period text) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform iq_need_admin();
  if p_period !~ '^\d{4}-\d{2}$' then raise exception 'Bulan tidak sah.'; end if;
  return jsonb_build_object('period', p_period, 'settings', (select jsonb_build_object('kpi_enabled', kpi_enabled, 'kpi_tiers', kpi_tiers, 'kpi_count_membership', kpi_count_membership) from affiliate_settings where id = 1),
    'rows', coalesce((select jsonb_agg(r order by (r->>'total_sen')::int desc) from (
      select aff_kpi(a.id, p_period) || jsonb_build_object('affiliate_id', a.id, 'code', a.code, 'name', a.full_name, 'status', a.status,
        'invited_count', (select count(*) from affiliates b where b.invited_by = a.id),
        'bonus', (select jsonb_build_object('amount_sen', amount_sen, 'pct', pct, 'status', status, 'at', approved_at) from affiliate_bonuses x where x.affiliate_id = a.id and x.period = p_period)) as r
      from affiliates a where a.status in ('active', 'suspended')) q where (r->>'total_sen')::int > 0 or r->'bonus' <> 'null'::jsonb), '[]'));
end $$;
grant execute on function public.admin_kpi_month(text) to authenticated;

-- Admin: luluskan bonus (hanya bulan yang sudah tamat; sekali sahaja setiap affiliate setiap bulan)
create or replace function public.admin_kpi_approve(p_period text, p_ids uuid[]) returns jsonb language plpgsql security definer set search_path = public as $$
declare a affiliates; k jsonb; cid uuid; n int := 0; total int := 0;
  mname text := to_char((p_period || '-01')::date, 'FMMonth YYYY');
begin
  perform iq_need_admin();
  if p_period !~ '^\d{4}-\d{2}$' then raise exception 'Bulan tidak sah.'; end if;
  if p_period >= to_char(now() at time zone 'Asia/Kuala_Lumpur', 'YYYY-MM') then raise exception 'Bonus hanya boleh diluluskan selepas bulan itu tamat.'; end if;
  for a in select * from affiliates where id = any(p_ids) loop
    if exists (select 1 from affiliate_bonuses where affiliate_id = a.id and period = p_period and status = 'approved') then continue; end if;
    k := aff_kpi(a.id, p_period);
    if (k->>'bonus_sen')::int <= 0 then continue; end if;
    insert into commissions (affiliate_id, order_id, order_no, base_sen, rate_pct, amount_sen, status, is_adjustment, note, mature_at)
    values (a.id, null, 'BONUS-' || p_period, (k->>'total_sen')::int, (k->>'pct')::int, (k->>'bonus_sen')::int, 'approved', true,
            'Bonus KPI ' || p_period || ' (' || (k->>'pct') || '% × RM' || to_char((k->>'total_sen')::numeric / 100, 'FM999999990.00') || ')', now())
    returning id into cid;
    insert into affiliate_bonuses (affiliate_id, period, sales_sen, membership_sen, total_sen, pct, amount_sen, commission_id)
    values (a.id, p_period, (k->>'sales_sen')::int, (k->>'membership_sen')::int, (k->>'total_sen')::int, (k->>'pct')::int, (k->>'bonus_sen')::int, cid)
    on conflict (affiliate_id, period) do update set sales_sen = excluded.sales_sen, membership_sen = excluded.membership_sen, total_sen = excluded.total_sen,
      pct = excluded.pct, amount_sen = excluded.amount_sen, commission_id = excluded.commission_id, status = 'approved', approved_at = now();
    n := n + 1; total := total + (k->>'bonus_sen')::int;
  end loop;
  return jsonb_build_object('ok', true, 'count', n, 'total_sen', total,
    'message', case when n = 0 then 'Tiada bonus baharu untuk diluluskan.' else n || ' bonus diluluskan (RM' || to_char(total::numeric / 100, 'FM999999990.00') || '). Ia akan dibayar bersama payout seterusnya.' end);
end $$;
grant execute on function public.admin_kpi_approve(text, uuid[]) to authenticated;

-- Admin: simpan tetapan KPI
create or replace function public.admin_kpi_settings(p_enabled boolean, p_tiers jsonb, p_count_membership boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t jsonb;
begin
  perform iq_need_admin();
  if jsonb_typeof(p_tiers) <> 'array' or jsonb_array_length(p_tiers) = 0 or jsonb_array_length(p_tiers) > 5 then raise exception 'Masukkan 1 hingga 5 peringkat KPI.'; end if;
  for t in select * from jsonb_array_elements(p_tiers) loop
    if coalesce((t->>'min_sen')::int, 0) <= 0 or coalesce((t->>'pct')::int, 0) not between 1 and 50 then raise exception 'Setiap peringkat perlukan sasaran > RM0 dan bonus 1–50%%.'; end if;
  end loop;
  update affiliate_settings set kpi_enabled = coalesce(p_enabled, true), kpi_count_membership = coalesce(p_count_membership, false),
    kpi_tiers = (select jsonb_agg(jsonb_build_object('min_sen', (x->>'min_sen')::int, 'pct', (x->>'pct')::int) order by (x->>'min_sen')::int) from jsonb_array_elements(p_tiers) x),
    updated_at = now() where id = 1;
  return jsonb_build_object('ok', true, 'message', 'Tetapan KPI disimpan.');
end $$;
grant execute on function public.admin_kpi_settings(boolean, jsonb, boolean) to authenticated;

-- Semak kod jemputan semasa mendaftar (paparkan nama pertama penjemput sahaja)
create or replace function public.affiliate_invite_check(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('ok', true, 'name', split_part(trim(full_name), ' ', 1)) from affiliates
                   where code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')) and status = 'active' limit 1),
                  jsonb_build_object('ok', false));
$$;
grant execute on function public.affiliate_invite_check(text) to anon, authenticated;

-- Admin: rekod jemputan semua affiliate
create or replace function public.admin_affiliate_invites() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform iq_need_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'inviter_id', a.invited_by, 'inviter_name', i.full_name, 'inviter_code', i.code, 'invited_at', a.invited_at,
    'invited_count', (select count(*) from affiliates b where b.invited_by = a.id))) from affiliates a left join affiliates i on i.id = a.invited_by), '[]');
end $$;
grant execute on function public.admin_affiliate_invites() to authenticated;

-- Admin: tetapkan / betulkan / buang penjemput secara manual
create or replace function public.admin_affiliate_set_inviter(p_id uuid, p_code text) returns jsonb language plpgsql security definer set search_path = public as $$
declare inv affiliates; c text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  perform iq_need_admin();
  if c = '' then update affiliates set invited_by = null, invited_at = null where id = p_id; return jsonb_build_object('ok', true, 'message', 'Rekod penjemput dibuang.'); end if;
  select * into inv from affiliates where code = c;
  if not found then raise exception 'Kod affiliate % tidak ditemui.', c; end if;
  if inv.id = p_id then raise exception 'Affiliate tidak boleh menjemput dirinya sendiri.'; end if;
  if inv.invited_by = p_id then raise exception 'Tidak boleh — affiliate ini sendiri dijemput oleh affiliate tersebut.'; end if;
  update affiliates set invited_by = inv.id, invited_at = coalesce(invited_at, now()) where id = p_id;
  return jsonb_build_object('ok', true, 'message', 'Penjemput ditetapkan: ' || inv.full_name || ' (' || inv.code || ').');
end $$;
grant execute on function public.admin_affiliate_set_inviter(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 15. Butiran Pihak Pertama (UMB Group Resources) + cap jari SHA-256 Perjanjian Seller v1.0 (teks dwibahasa terkini)
--     Butiran hanya diisi jika masih kosong — nilai yang admin ubah di Tetapan tidak ditimpa.
-- ---------------------------------------------------------------------
update public.seller_settings set platform = coalesce(platform, '{}'::jsonb) || jsonb_build_object(
    'legal_name', coalesce(nullif(platform->>'legal_name', ''), 'UMB Group Resources'),
    'ssm_no',     coalesce(nullif(platform->>'ssm_no', ''), '202603319406 (AS0525892-T)'),
    'address',    coalesce(nullif(platform->>'address', ''), 'Jalan 27, Evergreen Height, 83000 Batu Pahat, Johor'),
    'email',      case when coalesce(platform->>'email', '') in ('', 'umbgroupresources@gmail.com') then 'customerservices@iqprodigital.com' else platform->>'email' end,
    'domain',     coalesce(nullif(platform->>'domain', ''), 'iqprodigital.com'))
  where id = 1;
-- e-mel rasmi kedai (resit & balasan pelanggan) — hanya jika masih kosong / e-mel sementara lama
update public.shop_profile set email = 'customerservices@iqprodigital.com'
  where coalesce(email, '') in ('', 'umbgroupresources@gmail.com');
update public.seller_settings set agreement_sha256 = '6500cc47e838d522652b76e7785f1f2c5259cfaf7709b4f7937e696e0fd2c80c' where id = 1;

-- ---------------------------------------------------------------------
-- 16. Laporan aktiviti affiliate & seller + buang yang tidak aktif
--     Aktif      : ada jualan dalam tempoh (default 90 hari)
--     Kurang aktif: tiada jualan, tetapi log masuk / tambah produk dalam tempoh
--     Tidak aktif: tiada jualan & tiada log masuk dalam tempoh (atau keahlian affiliate tamat / seller tiada produk live)
--     Buang     : jika TIADA rekod kewangan → rekod affiliate/seller dipadam (akaun kekal sebagai pelanggan biasa)
--                 jika ADA rekod kewangan  → digantung sahaja (rekod disimpan untuk audit & cukai)
--                 jika masih ada baki belum dibayar → tidak dibenarkan sehingga baki dibayar
-- ---------------------------------------------------------------------

create or replace function public.admin_member_activity(p_days int default 180) returns jsonb
language plpgsql security definer set search_path = public as $$
declare since timestamptz := now() - make_interval(days => greatest(coalesce(p_days, 180), 7));
begin
  perform iq_need_admin();
  return jsonb_build_object('days', greatest(coalesce(p_days, 180), 7),
  'affiliates', coalesce((select jsonb_agg(r order by r->>'activity', r->>'name') from (
    select jsonb_build_object('id', a.id, 'name', a.full_name, 'code', a.code, 'email', a.email, 'status', a.status, 'created_at', a.created_at,
      'last_login', ll, 'last_sale', ls, 'sales_n', sn, 'sales_sen', ss, 'membership_expires_at', a.membership_expires_at,
      'balance_sen', bal, 'has_history', hist,
      'activity', case
        when a.status in ('pending', 'rejected', 'suspended') then a.status
        when a.membership_expires_at is null or a.membership_expires_at < now() then 'inactive'   -- affiliate: tidak aktif hanya bila keahlian (1 tahun) tamat
        when ls >= since then 'active'
        else 'low' end) as r
    from affiliates a
    cross join lateral (select iq_last_login(a.user_id) as ll) l
    cross join lateral (select max(paid_at) as ls, count(*) filter (where paid_at >= since) as sn, coalesce(sum(total_sen) filter (where paid_at >= since), 0) as ss
                        from orders o where o.affiliate_id = a.id and o.status = 'paid' and not o.self_referral) o
    cross join lateral (select coalesce(sum(amount_sen) filter (where status in ('pending', 'approved') and payout_id is null), 0) as bal,
                               (count(*) > 0 or exists (select 1 from affiliate_payouts p where p.affiliate_id = a.id)
                                or exists (select 1 from orders x where x.affiliate_id = a.id)) as hist
                        from commissions c where c.affiliate_id = a.id) c) q), '[]'),
  'sellers', coalesce((select jsonb_agg(r order by r->>'activity', r->>'name') from (
    select jsonb_build_object('id', s.id, 'name', s.store_name, 'owner', s.full_name, 'code', s.seller_code, 'email', s.email, 'status', s.status, 'created_at', s.created_at,
      'last_login', ll, 'last_sale', ls, 'sales_n', sn, 'sales_sen', ss, 'products_live', pl, 'last_product', lp,
      'balance_sen', bal, 'has_history', hist,
      'activity', case
        when s.status in ('pending', 'rejected', 'suspended') then s.status
        when seller_is_inactive(s.id) then 'inactive'   -- tiada jualan & tiada log masuk 6 bulan berturut-turut
        when ls >= since then 'active'
        else 'low' end) as r
    from sellers s
    cross join lateral (select iq_last_login(s.user_id) as ll) l
    cross join lateral (select max(created_at) as ls, count(*) filter (where created_at >= since) as sn, coalesce(sum(net_sen) filter (where created_at >= since), 0) as ss,
                               coalesce(sum(amount_sen) filter (where status in ('pending', 'approved') and payout_id is null), 0) as bal, count(*) > 0 as he
                        from seller_earnings e where e.seller_id = s.id and not e.is_adjustment and e.status <> 'cancelled') e
    cross join lateral (select count(*) filter (where p.active and p.archived_at is null) as pl, max(greatest(p.created_at, p.updated_at)) as lp
                        from products p where p.seller_id = s.id) p
    cross join lateral (select (e.he or exists (select 1 from seller_payouts y where y.seller_id = s.id)
                                or exists (select 1 from orders x where x.referral_seller_id = s.id)
                                or exists (select 1 from order_items oi join products pp on pp.id = oi.product_id where pp.seller_id = s.id)) as hist) h) q), '[]'));
end $$;
grant execute on function public.admin_member_activity(int) to authenticated;

create or replace function public.admin_remove_member(p_kind text, p_id uuid, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare bal int; hist boolean; nm text; why text := coalesce(nullif(trim(p_reason), ''), 'Tidak aktif');
begin
  perform iq_need_admin();
  if p_kind = 'affiliate' then
    select full_name into nm from affiliates where id = p_id;
    if nm is null then raise exception 'Affiliate tidak ditemui.'; end if;
    select coalesce(sum(amount_sen) filter (where status in ('pending', 'approved') and payout_id is null), 0), count(*) > 0 into bal, hist from commissions where affiliate_id = p_id;
    if bal > 0 then raise exception 'Affiliate ini masih ada baki komisen RM% yang belum dibayar. Bayar atau batalkan baki dahulu.', to_char(bal::numeric / 100, 'FM999999990.00'); end if;
    hist := hist or exists (select 1 from affiliate_payouts where affiliate_id = p_id) or exists (select 1 from orders where affiliate_id = p_id);
    if hist then
      perform admin_affiliate_action(p_id, 'suspend', why);
      return jsonb_build_object('ok', true, 'mode', 'removed', 'message', nm || ' dibuang. Rekod komisen & bayaran disimpan untuk audit, dan kod referral tidak boleh digunakan lagi.');
    end if;
    update affiliates set invited_by = null where invited_by = p_id;
    delete from affiliates where id = p_id;
    return jsonb_build_object('ok', true, 'mode', 'deleted', 'message', 'Affiliate ' || nm || ' dibuang. Pengguna kekal sebagai pelanggan biasa dan boleh mendaftar semula.');
  elsif p_kind = 'seller' then
    select store_name into nm from sellers where id = p_id;
    if nm is null then raise exception 'Seller tidak ditemui.'; end if;
    select coalesce(sum(amount_sen) filter (where status in ('pending', 'approved') and payout_id is null), 0), count(*) filter (where not is_adjustment) > 0
      into bal, hist from seller_earnings where seller_id = p_id and status <> 'cancelled';
    if bal > 0 then raise exception 'Seller ini masih ada baki hak jualan RM% yang belum dibayar. Bayar baki dahulu.', to_char(bal::numeric / 100, 'FM999999990.00'); end if;
    hist := hist or exists (select 1 from seller_payouts where seller_id = p_id) or exists (select 1 from orders where referral_seller_id = p_id)
            or exists (select 1 from order_items oi join products pp on pp.id = oi.product_id where pp.seller_id = p_id);
    if hist then
      perform admin_seller_action(p_id, 'suspend', why);
      update products set active = false where seller_id = p_id;
      return jsonb_build_object('ok', true, 'mode', 'suspended', 'message', nm || ' digantung dan semua produknya disembunyikan. Rekod jualan disimpan untuk audit, jadi kedai tidak dipadam sepenuhnya.');
    end if;
    delete from products where seller_id = p_id;
    delete from sellers where id = p_id;
    return jsonb_build_object('ok', true, 'mode', 'deleted', 'message', 'Seller ' || nm || ' dan produknya dibuang. Pengguna kekal sebagai pelanggan biasa dan boleh mendaftar semula.');
  end if;
  raise exception 'Jenis tidak dikenali.';
end $$;
grant execute on function public.admin_remove_member(text, uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 17. Imbasan harian seller tidak aktif (dipanggil oleh fungsi berjadual tugas-harian) → e-mel kepada admin
--     Pulangkan seller yang BARU menjadi tidak aktif (sekali sahaja setiap seller), dan set semula tanda jika seller aktif kembali.
-- ---------------------------------------------------------------------
create or replace function public.seller_inactive_scan() returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  update sellers set inactive_notified_at = null where inactive_notified_at is not null and not seller_is_inactive(id);
  with n as (
    update sellers set inactive_notified_at = now() where inactive_notified_at is null and seller_is_inactive(id)
    returning id, store_name, full_name, email, seller_code, approved_at)
  select coalesce(jsonb_agg(jsonb_build_object('store_name', store_name, 'owner', full_name, 'email', email, 'code', seller_code,
    'last_activity', coalesce(seller_last_activity(id), approved_at))), '[]') into r from n;
  return r;
end $$;
revoke all on function public.seller_inactive_scan() from public, anon, authenticated;
grant execute on function public.seller_inactive_scan() to service_role;

-- ---------------------------------------------------------------------
-- 18. Harga minimum produk seller: RM15 (boleh diubah admin melalui seller_settings.min_price_sen)
--     Produk seller dengan harga / harga promosi bawah minimum ditolak secara automatik semasa disimpan.
--     Produk IQ Pro Digital sendiri (seller_id kosong) tidak terlibat.
-- ---------------------------------------------------------------------
alter table public.seller_settings add column if not exists min_price_sen int not null default 1500 check (min_price_sen >= 100);
create or replace function public.products_seller_min_price() returns trigger language plpgsql security definer set search_path = public as $$
declare m int := coalesce((select min_price_sen from seller_settings where id = 1), 1500);
begin
  if new.seller_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.price_sen is not distinct from old.price_sen and new.sale_price_sen is not distinct from old.sale_price_sen then return new; end if;
  if new.price_sen < m then
    raise exception 'Harga minimum produk seller ialah RM%. Produk dengan harga lebih rendah ditolak secara automatik.', to_char(m / 100.0, 'FM999990.00');
  end if;
  if new.sale_price_sen is not null and new.sale_price_sen < m then
    raise exception 'Harga promosi juga mesti sekurang-kurangnya RM% (harga minimum produk seller).', to_char(m / 100.0, 'FM999990.00');
  end if;
  return new;
end $$;
drop trigger if exists products_seller_min_price on public.products;
create trigger products_seller_min_price before insert or update of price_sen, sale_price_sen on public.products
  for each row execute function public.products_seller_min_price();

-- ---------------------------------------------------------------------
-- 19. Kewangan admin: untung bersih bulanan & padanan dengan penyata bank
--     Untung bersih = jualan (kedai + keahlian) − refund − caj payment gateway − hak seller − komisen & bonus affiliate
--     Caj gateway: anggaran (bilangan bayaran × caj FPX) ATAU jumlah sebenar daripada penyata gateway yang admin masukkan.
-- ---------------------------------------------------------------------
alter table public.orders add column if not exists gateway text;
alter table public.orders add column if not exists payment_fee_sen int;
create table if not exists public.finance_settings (
  id int primary key default 1 check (id = 1),
  fpx_fee_sen int not null default 100 check (fpx_fee_sen between 0 and 1000),
  updated_at timestamptz not null default now()
);
insert into public.finance_settings (id) values (1) on conflict do nothing;
alter table public.finance_settings enable row level security;
create table if not exists public.finance_months (
  period text primary key check (period ~ '^\d{4}-\d{2}$'),
  actual_fee_sen int check (actual_fee_sen is null or actual_fee_sen >= 0),
  actual_bank_sen int,
  note text,
  updated_at timestamptz not null default now()
);
alter table public.finance_months enable row level security;

create or replace function public.admin_finance(p_period text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t0 timestamptz; t1 timestamptz; fs finance_settings; fm finance_months;
  shop int; shop_n int; mem int; mem_n int; refunds int; refund_n int; paid_n int;
  sel int; sel_adj int; plat int; own int; aff int; aff_adj int; fee_est int; fee int;
  sp_paid int; ap_paid int; sel_due int; aff_due int; settle int; bank_exp int; net int;
begin
  perform iq_need_admin();
  if p_period !~ '^\d{4}-\d{2}$' then raise exception 'Bulan tidak sah.'; end if;
  t0 := (p_period || '-01')::timestamp at time zone 'Asia/Kuala_Lumpur';
  t1 := ((p_period || '-01')::date + interval '1 month')::timestamp at time zone 'Asia/Kuala_Lumpur';
  select * into fs from finance_settings where id = 1;
  select * into fm from finance_months where period = p_period;
  -- wang masuk (pesanan yang dibayar dalam bulan ini; termasuk yang kemudiannya direfund)
  select coalesce(sum(total_sen) filter (where order_type = 'shop'), 0), count(*) filter (where order_type = 'shop'),
         coalesce(sum(total_sen) filter (where order_type = 'membership'), 0), count(*) filter (where order_type = 'membership'),
         coalesce(sum(total_sen) filter (where status = 'refunded'), 0), count(*) filter (where status = 'refunded'),
         count(*) filter (where total_sen > 0)
    into shop, shop_n, mem, mem_n, refunds, refund_n, paid_n
    from orders where status in ('paid', 'refunded') and paid_at >= t0 and paid_at < t1;
  -- hak seller & bahagian platform bagi pesanan bulan ini (tidak termasuk yang dibatalkan / refund)
  select coalesce(sum(e.amount_sen), 0), coalesce(sum(e.platform_sen), 0) into sel, plat
    from seller_earnings e join orders o on o.id = e.order_id
   where not e.is_adjustment and e.status <> 'cancelled' and o.paid_at >= t0 and o.paid_at < t1;
  select coalesce(sum(amount_sen), 0) into sel_adj from seller_earnings where is_adjustment and status <> 'cancelled' and created_at >= t0 and created_at < t1;
  -- komisen affiliate bagi pesanan bulan ini + bonus / pelarasan yang diluluskan bulan ini
  select coalesce(sum(c.amount_sen), 0) into aff from commissions c join orders o on o.id = c.order_id
   where not c.is_adjustment and c.status <> 'cancelled' and o.paid_at >= t0 and o.paid_at < t1;
  select coalesce(sum(amount_sen), 0) into aff_adj from commissions where is_adjustment and status <> 'cancelled' and created_at >= t0 and created_at < t1;
  -- hasil produk IQ Pro Digital sendiri (bukan produk seller), pesanan berbayar
  select coalesce(sum(oi.price_sen), 0) into own from order_items oi join orders o on o.id = oi.order_id join products p on p.id = oi.product_id
   where p.seller_id is null and o.status = 'paid' and o.order_type = 'shop' and o.paid_at >= t0 and o.paid_at < t1;
  -- caj direkod bagi setiap pesanan (CHIP: FPX RM1 / kad %; senangPay: %) — jika tiada rekod, guna anggaran caj FPX
  select coalesce(sum(coalesce(payment_fee_sen, fs.fpx_fee_sen)), 0) into fee_est
    from orders where status in ('paid', 'refunded') and total_sen > 0 and paid_at >= t0 and paid_at < t1;
  fee := coalesce(fm.actual_fee_sen, fee_est);
  net := shop + mem - refunds - fee - sel - sel_adj - aff - aff_adj;
  -- pergerakan tunai dalam bulan ini
  select coalesce(sum(amount_sen), 0) into sp_paid from seller_payouts where status = 'paid' and paid_at >= t0 and paid_at < t1;
  select coalesce(sum(amount_sen), 0) into ap_paid from affiliate_payouts where status = 'paid' and paid_at >= t0 and paid_at < t1;
  settle := shop + mem - fee;
  bank_exp := settle - refunds - sp_paid - ap_paid;
  -- liabiliti semasa (semua masa): wang dalam bank yang masih milik seller / affiliate
  select coalesce(sum(amount_sen), 0) into sel_due from seller_earnings where status in ('pending', 'approved') and payout_id is null;
  select coalesce(sum(amount_sen), 0) into aff_due from commissions where status in ('pending', 'approved') and payout_id is null;
  return jsonb_build_object('period', p_period, 'fpx_fee_sen', fs.fpx_fee_sen,
    'income', jsonb_build_object('shop_sen', shop, 'shop_n', shop_n, 'membership_sen', mem, 'membership_n', mem_n, 'gross_sen', shop + mem, 'own_products_sen', own, 'platform_share_sen', plat),
    'costs', jsonb_build_object('refunds_sen', refunds, 'refund_n', refund_n, 'fee_sen', fee, 'fee_est_sen', fee_est, 'fee_actual', fm.actual_fee_sen is not null, 'paid_n', paid_n,
      'seller_sen', sel + sel_adj, 'affiliate_sen', aff, 'affiliate_bonus_sen', aff_adj),
    'net_sen', net,
    'bank', jsonb_build_object('settlement_sen', settle, 'refunds_sen', refunds, 'seller_paid_sen', sp_paid, 'affiliate_paid_sen', ap_paid, 'expected_sen', bank_exp,
      'actual_sen', fm.actual_bank_sen, 'diff_sen', case when fm.actual_bank_sen is null then null else fm.actual_bank_sen - bank_exp end, 'note', fm.note),
    'liabilities', jsonb_build_object('seller_due_sen', sel_due, 'affiliate_due_sen', aff_due));
end $$;
grant execute on function public.admin_finance(text) to authenticated;

create or replace function public.admin_finance_save(p_period text, p_actual_fee_sen int, p_actual_bank_sen int, p_note text, p_fpx_fee_sen int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform iq_need_admin();
  if p_period !~ '^\d{4}-\d{2}$' then raise exception 'Bulan tidak sah.'; end if;
  insert into finance_months (period, actual_fee_sen, actual_bank_sen, note, updated_at) values (p_period, p_actual_fee_sen, p_actual_bank_sen, left(p_note, 500), now())
  on conflict (period) do update set actual_fee_sen = excluded.actual_fee_sen, actual_bank_sen = excluded.actual_bank_sen, note = excluded.note, updated_at = now();
  if p_fpx_fee_sen is not null then update finance_settings set fpx_fee_sen = p_fpx_fee_sen, updated_at = now() where id = 1; end if;
  return jsonb_build_object('ok', true, 'message', 'Disimpan.');
end $$;
grant execute on function public.admin_finance_save(text, int, int, text, int) to authenticated;

-- =====================================================================
-- 21. Fail produk berbilang (bundle) — fail utama + sehingga 4 fail tambahan (jumlah 5)
--     products.file_path / file_name kekal sebagai fail utama (pesanan lama tidak terjejas).
--     products.extra_files = [{"path": "...", "name": "..."}, ...] (maks 4)
-- =====================================================================
alter table public.products add column if not exists extra_files jsonb not null default '[]'::jsonb;
alter table public.products drop constraint if exists products_extra_files_max;
alter table public.products add constraint products_extra_files_max
  check (jsonb_typeof(extra_files) = 'array' and jsonb_array_length(extra_files) <= 4);

-- Seller kemas kini fail tambahan produk sendiri. Perubahan fail = semakan semula admin.
create or replace function public.seller_set_extra_files(p_id uuid, p_files jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s sellers; ex products; v jsonb := '[]'::jsonb; e jsonb; v_path text; v_name text; removed jsonb; review boolean := false;
begin
  select * into s from sellers where user_id = auth.uid() and status = 'active';
  if not found then raise exception 'Akaun seller anda belum aktif.'; end if;
  select * into ex from products where id = p_id and seller_id = s.id;
  if not found then raise exception 'Produk tidak ditemui.'; end if;
  if ex.kind = 'download' then
    if p_files is not null and jsonb_typeof(p_files) <> 'array' then raise exception 'Senarai fail tidak sah.'; end if;
    if jsonb_array_length(coalesce(p_files, '[]'::jsonb)) > 4 then raise exception 'Maksimum 5 fail bagi setiap produk (1 fail utama + 4 fail tambahan).'; end if;
    for e in select * from jsonb_array_elements(coalesce(p_files, '[]'::jsonb)) loop
      v_path := e->>'path'; v_name := left(trim(coalesce(e->>'name', '')), 160);
      if v_path is null or v_path not like 'sellers/' || auth.uid() || '/%' then raise exception 'Laluan fail tidak sah.'; end if;
      if v_name = '' then v_name := regexp_replace(v_path, '^.*/', ''); end if;
      v := v || jsonb_build_array(jsonb_build_object('path', v_path, 'name', v_name));
    end loop;
  end if;
  select coalesce(jsonb_agg(o->>'path'), '[]'::jsonb) into removed from jsonb_array_elements(ex.extra_files) o
    where not exists (select 1 from jsonb_array_elements(v) n where n->>'path' = o->>'path');
  if v = ex.extra_files then
    return jsonb_build_object('ok', true, 'changed', false, 'review', false, 'removed', '[]'::jsonb);
  end if;
  review := ex.review_status = 'approved';
  update products set extra_files = v,
    active = case when review then false else active end,
    review_status = case when review then 'pending' else review_status end,
    review_note = case when review then null else review_note end
  where id = ex.id;
  return jsonb_build_object('ok', true, 'changed', true, 'review', review, 'removed', removed,
    'message', case when review then 'Fail produk dikemas kini dan dihantar untuk semakan. Produk disembunyikan sementara sehingga diluluskan.'
                    else 'Fail produk dikemas kini.' end);
end $$;
grant execute on function public.seller_set_extra_files(uuid, jsonb) to authenticated;


-- =====================================================================
-- 22. Sejarah KPI & keuntungan affiliate — 12 bulan (bulan ini + 11 bulan lepas, waktu Malaysia)
--     Keuntungan bulanan = komisen jualan (pesanan dibayar dalam bulan itu & tidak di-refund)
--                        + bonus KPI yang telah diluluskan admin. (Sama asas dengan kiraan jualan KPI.)
-- =====================================================================
create or replace function public.my_kpi_history() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a affiliates; cur text := to_char(now() at time zone 'Asia/Kuala_Lumpur', 'YYYY-MM');
  m date; per text; t0 timestamptz; t1 timestamptz; k jsonb; com int; b affiliate_bonuses; bpaid boolean;
  st text; bonus int; rows jsonb := '[]'::jsonb; first_m date; i int;
begin
  select * into a from affiliates where user_id = auth.uid();
  if not found then raise exception 'Akaun affiliate tidak ditemui.'; end if;
  first_m := date_trunc('month', coalesce(a.created_at, now()) at time zone 'Asia/Kuala_Lumpur')::date;
  for i in 0..11 loop
    m := (date_trunc('month', now() at time zone 'Asia/Kuala_Lumpur') - make_interval(months => i))::date;
    exit when m < first_m;
    per := to_char(m, 'YYYY-MM');
    t0 := m::timestamp at time zone 'Asia/Kuala_Lumpur';
    t1 := (m + interval '1 month')::timestamp at time zone 'Asia/Kuala_Lumpur';
    k := aff_kpi(a.id, per);
    select coalesce(sum(c.amount_sen), 0) into com from commissions c join orders o on o.id = c.order_id
     where c.affiliate_id = a.id and not c.is_adjustment and c.status <> 'cancelled' and o.status = 'paid' and o.paid_at >= t0 and o.paid_at < t1;
    select * into b from affiliate_bonuses where affiliate_id = a.id and period = per and status = 'approved';
    bonus := 0;
    if found then
      select exists (select 1 from commissions where id = b.commission_id and (status = 'paid' or payout_id is not null)) into bpaid;
      st := case when bpaid then 'paid' else 'approved' end; bonus := b.amount_sen;
    elsif per = cur then st := 'running';
    elsif (k->>'bonus_sen')::int > 0 then st := 'pending';
    else st := 'none'; end if;
    rows := rows || jsonb_build_array(jsonb_build_object(
      'period', per, 'sales_sen', (k->>'total_sen')::int, 'pct', case when found then b.pct else (k->>'pct')::int end,
      'commission_sen', com, 'bonus_sen', bonus, 'bonus_est_sen', (k->>'bonus_sen')::int,
      'earn_sen', com + bonus, 'status', st));
  end loop;
  return jsonb_build_object('months', rows,
    'total_earn_sen', coalesce((select sum((r->>'earn_sen')::int) from jsonb_array_elements(rows) r), 0),
    'total_sales_sen', coalesce((select sum((r->>'sales_sen')::int) from jsonb_array_elements(rows) r), 0));
end $$;
grant execute on function public.my_kpi_history() to authenticated;

-- =====================================================================
-- 23. Gambar banner kedai seller (pilihan — tanpa semakan admin; admin boleh buang jika tidak sesuai)
--     Disimpan dalam bucket awam product-images di folder sellers/<user_id>/...
--     Jika tiada gambar, warna kedai (banner_color) digunakan seperti biasa.
-- =====================================================================
alter table public.sellers add column if not exists banner_path text;

create or replace function public.seller_public(s sellers) returns jsonb language sql stable as $$
  select jsonb_build_object('id', s.id, 'seller_code', s.seller_code, 'status', s.status, 'store_name', s.store_name, 'about', s.about,
    'seller_type', s.seller_type, 'full_name', s.full_name, 'id_last4', right(regexp_replace(s.id_no, '\W', '', 'g'), 4), 'ssm_no', s.ssm_no,
    'email', s.email, 'phone', s.phone, 'address', s.address, 'bank_name', s.bank_name, 'bank_account_name', s.bank_account_name,
    'bank_account_last4', right(s.bank_account_no, 4), 'bank_verified', s.bank_verified, 'suspended_reason', s.suspended_reason,
    'agreement', s.agreement - 'ip', 'created_at', s.created_at, 'approved_at', s.approved_at,
    'documents', coalesce((select jsonb_agg(d - 'path') from jsonb_array_elements(s.documents) d), '[]'), 'info_request', s.info_request,
    'store_slug', s.store_slug, 'logo_path', s.logo_path, 'banner_color', s.banner_color, 'banner_path', s.banner_path, 'featured', s.featured);
$$;


create or replace function public.public_store(p_slug text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'store', jsonb_build_object('store_name', s.store_name, 'store_slug', s.store_slug, 'tagline', coalesce(s.tagline, ''), 'about', s.about,
      'banner_color', s.banner_color, 'banner_path', s.banner_path, 'logo_path', s.logo_path, 'socials', s.socials, 'seller_code', s.seller_code,
      'featured', s.featured, 'since', s.approved_at, 'seller_type', s.seller_type, 'ssm_no', s.ssm_no, 'address', s.address,
      'units_sold', (select count(*) from seller_earnings e where e.seller_id = s.id and e.status <> 'cancelled' and not e.is_adjustment)),
    'products', coalesce((select jsonb_agg((to_jsonb(p) - 'file_path' - 'app_url') || jsonb_build_object('sold',
                            (select count(*) from seller_earnings e where e.product_id = p.id and e.status <> 'cancelled' and not e.is_adjustment))
                          order by p.created_at desc) from products p
                          where p.seller_id = s.id and p.active and p.review_status = 'approved'), '[]'))
  from sellers s where (s.store_slug = p_slug or p_slug = any(s.old_slugs)) and s.status = 'active'
  order by (s.store_slug = p_slug) desc limit 1;
$$;

-- Seller tetapkan / buang gambar banner sendiri (p_path null = buang). Pulangkan laluan lama untuk dipadam dari storage.
create or replace function public.seller_set_banner(p_path text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s sellers; old text;
begin
  select * into s from sellers where user_id = auth.uid() and status = 'active';
  if not found then raise exception 'Akaun seller anda belum aktif.'; end if;
  if p_path is not null and p_path not like 'sellers/' || auth.uid() || '/%' then raise exception 'Laluan gambar tidak sah.'; end if;
  old := s.banner_path;
  update sellers set banner_path = nullif(p_path, '') where id = s.id;
  return jsonb_build_object('ok', true, 'banner_path', nullif(p_path, ''), 'old', case when old is distinct from nullif(p_path, '') then old end,
    'message', case when nullif(p_path, '') is null then 'Gambar banner dibuang. Warna kedai digunakan.' else 'Gambar banner dikemas kini.' end);
end $$;
grant execute on function public.seller_set_banner(text) to authenticated;

-- Admin buang gambar banner seller yang tidak sesuai
create or replace function public.admin_seller_clear_banner(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare old text;
begin
  perform iq_need_admin();
  select banner_path into old from sellers where id = p_id;
  update sellers set banner_path = null where id = p_id;
  return jsonb_build_object('ok', true, 'old', old, 'message', 'Gambar banner seller dibuang.');
end $$;
grant execute on function public.admin_seller_clear_banner(uuid) to authenticated;

-- =====================================================================
-- 24. Notifikasi seller: rekod masa produk disemak admin & masa akaun bank disahkan
--     (dashboard seller membina notifikasi daripada data sedia ada + dua tarikh ini)
-- =====================================================================
alter table public.products add column if not exists reviewed_at timestamptz;
alter table public.sellers add column if not exists bank_verified_at timestamptz;

create or replace function public.products_reviewed_at() returns trigger language plpgsql as $$
begin
  if new.review_status is distinct from old.review_status then new.reviewed_at := now(); end if;
  return new;
end $$;
drop trigger if exists products_reviewed_at on public.products;
create trigger products_reviewed_at before update of review_status on public.products for each row execute function public.products_reviewed_at();

create or replace function public.sellers_bank_verified_at() returns trigger language plpgsql as $$
begin
  if new.bank_verified and not coalesce(old.bank_verified, false) then new.bank_verified_at := now();
  elsif not new.bank_verified then new.bank_verified_at := null; end if;
  return new;
end $$;
drop trigger if exists sellers_bank_verified_at on public.sellers;
create trigger sellers_bank_verified_at before update of bank_verified on public.sellers for each row execute function public.sellers_bank_verified_at();

create or replace function public.seller_public(s sellers) returns jsonb language sql stable as $$
  select jsonb_build_object('id', s.id, 'seller_code', s.seller_code, 'status', s.status, 'store_name', s.store_name, 'about', s.about,
    'seller_type', s.seller_type, 'full_name', s.full_name, 'id_last4', right(regexp_replace(s.id_no, '\W', '', 'g'), 4), 'ssm_no', s.ssm_no,
    'email', s.email, 'phone', s.phone, 'address', s.address, 'bank_name', s.bank_name, 'bank_account_name', s.bank_account_name,
    'bank_account_last4', right(s.bank_account_no, 4), 'bank_verified', s.bank_verified, 'bank_verified_at', s.bank_verified_at, 'suspended_reason', s.suspended_reason,
    'agreement', s.agreement - 'ip', 'created_at', s.created_at, 'approved_at', s.approved_at,
    'documents', coalesce((select jsonb_agg(d - 'path') from jsonb_array_elements(s.documents) d), '[]'), 'info_request', s.info_request,
    'store_slug', s.store_slug, 'logo_path', s.logo_path, 'banner_color', s.banner_color, 'banner_path', s.banner_path, 'featured', s.featured);
$$;

-- =====================================================================
-- 25. Backup data (admin): semua jadual dalam skema public dalam satu fail JSON
--     Fail Storage (produk & gambar) tidak termasuk.
-- =====================================================================
create or replace function public.admin_backup() returns jsonb language plpgsql security definer set search_path = public as $$
declare r record; v jsonb; tabs jsonb := '{}'::jsonb;
begin
  perform iq_need_admin();
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' order by c.relname loop
    execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from public.%I t', r.relname) into v;
    tabs := tabs || jsonb_build_object(r.relname, v);
  end loop;
  return jsonb_build_object('app', 'IQ Pro Digital', 'generated_at', now(), 'version', 1, 'tables', tabs);
end $$;
revoke all on function public.admin_backup() from public, anon;
grant execute on function public.admin_backup() to authenticated;

-- =====================================================================
-- 26. Aduan & notifikasi "Perlu tindakan"
--   • Aduan kekal "Perlu tindakan" (dan dalam senarai tugasan) selagi belum ditanda selesai / ditutup.
--   • ID notifikasi stabil: hanya mesej baharu daripada pelanggan / seller menjadikannya notifikasi baharu,
--     jadi bila admin tanda selesai, notifikasi yang sama hilang label "Perlu tindakan" dan dikira dibaca.
--   • Pilihan: rujuk aduan produk seller kepada seller secara automatik (tarikh akhir 2 hari bekerja).
--   • seller_notified_at: rekod e-mel makluman kepada seller (sekali bagi setiap rujukan).
-- =====================================================================
alter table public.complaints add column if not exists seller_notified_at timestamptz;

create table if not exists public.complaint_settings (
  id int primary key default 1 check (id = 1),
  auto_refer boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.complaint_settings (id) values (1) on conflict (id) do nothing;
alter table public.complaint_settings enable row level security;
revoke all on public.complaint_settings from anon, authenticated;

create or replace function public.admin_complaint_settings(p_auto_refer boolean default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare st complaint_settings;
begin
  if not iq_is_admin() then raise exception 'Akses admin sahaja.'; end if;
  if p_auto_refer is not null then update complaint_settings set auto_refer = p_auto_refer, updated_at = now() where id = 1; end if;
  select * into st from complaint_settings where id = 1;
  return jsonb_build_object('auto_refer', st.auto_refer);
end $$;
grant execute on function public.admin_complaint_settings(boolean) to authenticated;

-- Rujuk automatik: aduan baharu bagi produk seller terus dirujuk kepada seller jika tetapan dihidupkan
create or replace function public.complaints_auto_refer() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.seller_id is not null and new.status = 'open' and coalesce((select auto_refer from complaint_settings where id = 1), false) then
    new.status := 'referred'; new.referred_at := now(); new.due_at := add_working_days(now(), 2); new.seller_replied_at := null;
  end if;
  return new;
end $$;
drop trigger if exists complaints_auto_refer on public.complaints;
create trigger complaints_auto_refer before insert on public.complaints for each row execute function public.complaints_auto_refer();

create or replace function public.complaints_auto_refer_note() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'referred' and new.referred_at is not null then
    insert into complaint_messages (complaint_id, author_role, body, internal, created_at)
    values (new.id, 'system', 'Aduan dirujuk secara automatik kepada seller. Seller perlu membalas dalam 2 hari bekerja.', true, now() + interval '1 second');
  end if;
  return null;
end $$;
drop trigger if exists complaints_auto_refer_note on public.complaints;
create trigger complaints_auto_refer_note after insert on public.complaints for each row execute function public.complaints_auto_refer_note();

-- Notifikasi loceng admin bagi aduan
create or replace function public.admin_activity_complaints(p_days int default 30) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x), '[]') from (
    select jsonb_build_object(
      'id', 'cp:' || c.id || ':' || (select count(*) from complaint_messages m where m.complaint_id = c.id and m.author_role in ('customer', 'seller')),
      'type', 'complaint', 'at', coalesce(lm.created_at, c.updated_at),
      'title', case when c.status in ('resolved', 'closed') then 'Aduan selesai'
                    when c.status = 'referred' and c.due_at < now() and c.seller_replied_at is null then 'Seller lewat membalas aduan'
                    when lm.author_role = 'seller' then 'Seller membalas aduan'
                    when lm.author_role = 'customer' and (select count(*) from complaint_messages m where m.complaint_id = c.id and m.author_role = 'customer') > 1 then 'Pelanggan membalas aduan'
                    when c.status = 'open' then 'Aduan pelanggan baharu'
                    when c.status = 'referred' then 'Aduan baharu — dirujuk kepada seller'
                    else 'Aduan sedang berjalan' end,
      'detail', c.ref_no || ' · ' || c.product_title || coalesce(' · ' || (select store_name from sellers where id = c.seller_id), ''),
      'ref', c.id,
      'action', c.status not in ('resolved', 'closed')) x
    from complaints c
    left join lateral (select m.author_role, m.created_at from complaint_messages m
                       where m.complaint_id = c.id and m.author_role in ('customer', 'seller') order by m.created_at desc limit 1) lm on true
    where c.status not in ('resolved', 'closed') or c.updated_at >= now() - make_interval(days => p_days)) q;
$$;
revoke all on function public.admin_activity_complaints(int) from public, anon, authenticated;

-- Ulasan: ID notifikasi stabil supaya kelulusan tidak mencipta notifikasi baharu
create or replace function public.admin_activity_reviews(p_days int default 30) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', 'rv:' || r.id,
    'type', 'review', 'at', r.created_at, 'title', case when r.status = 'pending' then 'Ulasan baharu menunggu kelulusan' else 'Ulasan baharu' end,
    'detail', repeat('★', r.rating) || ' · ' || coalesce(r.product_title, 'Testimoni') || ' · ' || r.display_name, 'ref', r.id, 'action', r.status = 'pending')), '[]')
  from reviews r where r.source = 'buyer' and (r.status = 'pending' or r.created_at >= now() - make_interval(days => p_days));
$$;
revoke all on function public.admin_activity_reviews(int) from public, anon, authenticated;


-- =====================================================================
-- 27. Tugasan admin: bila admin sudah "minta lengkapkan dokumen", permohonan affiliate / seller
--     tidak lagi dikira tugasan admin (menunggu pemohon). Ia muncul semula bila pemohon hantar semula.
-- =====================================================================
create or replace function public.admin_activity(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare since timestamptz := now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 90)); r jsonb;
begin
  if not iq_is_admin() then raise exception 'Akses admin sahaja.'; end if;
  select coalesce(jsonb_agg(x order by (x->>'at')::timestamptz desc), '[]') into r from (
    select jsonb_build_object('id', 'o:' || o.id, 'type', 'order', 'at', coalesce(o.paid_at, o.created_at),
      'title', 'Pesanan baru RM' || to_char(o.total_sen / 100.0, 'FM999990.00'), 'detail', o.order_no || ' · ' || coalesce(o.full_name, o.email), 'ref', o.order_no) x
      from orders o where o.status = 'paid' and coalesce(o.paid_at, o.created_at) >= since
    union all
    select jsonb_build_object('id', 'c:' || p.id, 'type', 'customer', 'at', (to_jsonb(p)->>'created_at')::timestamptz, 'title', 'Pelanggan baru mendaftar',
      'detail', coalesce(to_jsonb(p)->>'full_name', '—') || ' · ' || coalesce(to_jsonb(p)->>'email', ''), 'ref', to_jsonb(p)->>'email')
      from profiles p where (to_jsonb(p)->>'created_at')::timestamptz >= since and not exists (select 1 from admins a where a.user_id = p.id)
    union all
    select jsonb_build_object('id', 's:' || s.id, 'type', 'seller', 'at', s.created_at, 'title', 'Permohonan seller baru',
      'detail', s.store_name || case when s.status = 'pending' then ' · menunggu kelulusan' else '' end, 'seller_id', s.id, 'action', s.status = 'pending' and not (coalesce(s.info_request->>'kind', '') = 'request' and s.info_request->>'responded_at' is null))
      from sellers s where s.created_at >= since
    union all
    select jsonb_build_object('id', 'sr:' || s.id || ':' || (s.rename_request->>'requested_at'), 'type', 'seller', 'at', s.rename_request->>'requested_at',
      'title', 'Permohonan tukar nama kedai', 'detail', s.store_name || ' → ' || (s.rename_request->>'name'), 'seller_id', s.id, 'action', true)
      from sellers s where s.rename_request->>'status' = 'pending'
    union all
    select jsonb_build_object('id', 'sd:' || s.id || ':' || (d->>'uploaded_at'), 'type', 'seller', 'at', d->>'uploaded_at', 'title', 'Seller muat naik dokumen',
      'detail', s.store_name || ' · ' || coalesce(d->>'label', d->>'name'), 'seller_id', s.id)
      from sellers s, jsonb_array_elements(coalesce(s.documents, '[]')) d
      where (d->>'uploaded_at')::timestamptz >= since and (d->>'uploaded_at')::timestamptz > s.created_at + interval '1 minute'
    union all
    select jsonb_build_object('id', 'sb:' || s.id || ':' || s.bank_updated_at, 'type', 'seller', 'at', s.bank_updated_at, 'title', 'Seller tukar akaun bank',
      'detail', s.store_name || ' · perlu disahkan', 'seller_id', s.id, 'action', true)
      from sellers s where s.bank_updated_at >= since and not s.bank_verified
    union all
    select jsonb_build_object('id', 'p:' || p.id || ':' || coalesce(to_jsonb(p)->>'updated_at', to_jsonb(p)->>'created_at', ''), 'type', 'product',
      'at', coalesce((to_jsonb(p)->>'updated_at')::timestamptz, (to_jsonb(p)->>'created_at')::timestamptz), 'title', 'Produk seller untuk disemak',
      'detail', p.title || ' · ' || coalesce(p.seller_name, ''), 'action', true)
      from products p where p.seller_id is not null and p.review_status = 'pending'
    union all
    select jsonb_build_object('id', 'a:' || a.id, 'type', 'affiliate', 'at', (to_jsonb(a)->>'created_at')::timestamptz,
      'title', case when a.status = 'pending' then 'Permohonan affiliate baru' else 'Affiliate baru' end,
      'detail', coalesce(to_jsonb(a)->>'full_name', '—') || ' · ' || coalesce(to_jsonb(a)->>'email', ''), 'ref', a.id, 'action', a.status = 'pending' and a.bank_doc_note is null)
      from affiliates a where (to_jsonb(a)->>'created_at')::timestamptz >= since
  ) q;
  -- aduan pelanggan (05-aduan.sql) dan ulasan (06-ulasan.sql), jika sudah dipasang
  if to_regprocedure('public.admin_activity_complaints(integer)') is not null then
    execute 'select coalesce(jsonb_agg(x order by (x->>''at'')::timestamptz desc), ''[]'') from jsonb_array_elements($1 || public.admin_activity_complaints($2)) x'
      into r using r, least(greatest(coalesce(p_days, 30), 1), 90);
  end if;
  if to_regprocedure('public.admin_activity_reviews(integer)') is not null then
    execute 'select coalesce(jsonb_agg(x order by (x->>''at'')::timestamptz desc), ''[]'') from jsonb_array_elements($1 || public.admin_activity_reviews($2)) x'
      into r using r, least(greatest(coalesce(p_days, 30), 1), 90);
  end if;
  return r;
end $$;

create or replace function public.admin_pending_tasks() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb := '[]';
begin
  perform iq_need_admin();
  select coalesce(jsonb_agg(x order by (x->>'at')::timestamptz), '[]') into r from (
    -- Affiliate: sahkan akaun bank berdasarkan penyata
    select jsonb_build_object('key', 'ab:' || a.id, 'view', 'affiliates', 'type', 'affiliate', 'ref', a.id,
      'at', coalesce(a.bank_doc_uploaded_at, a.created_at), 'title', 'Sahkan akaun bank affiliate',
      'detail', a.full_name || ' · ' || coalesce(a.bank_name, '') || ' ····' || coalesce(a.bank_account_last4, '')) x
      from affiliates a where a.status = 'active' and not a.bank_verified and a.bank_doc_path is not null and a.bank_doc_note is null
    union all
    select jsonb_build_object('key', 'ap:' || a.id, 'view', 'affiliates', 'type', 'affiliate', 'ref', a.id, 'at', a.created_at,
      'title', 'Permohonan affiliate menunggu kelulusan', 'detail', a.full_name || ' · ' || coalesce(a.email, ''))
      from affiliates a where a.status = 'pending' and a.bank_doc_note is null   -- admin sudah minta dokumen → tunggu affiliate
    union all
    select jsonb_build_object('key', 'apo:' || p.id, 'view', 'affiliates', 'type', 'affiliate', 'ref', p.affiliate_id, 'at', p.created_at,
      'title', 'Bayar komisen affiliate RM' || to_char(p.amount_sen / 100.0, 'FM999990.00'), 'detail', coalesce(a.full_name, '') || ' · ' || coalesce(p.ref, ''))
      from affiliate_payouts p join affiliates a on a.id = p.affiliate_id where p.status = 'pending'
    union all
    -- Seller
    select jsonb_build_object('key', 'sp:' || s.id, 'view', 'sellers', 'type', 'seller', 'seller_id', s.id, 'at', s.created_at,
      'title', 'Permohonan seller menunggu kelulusan', 'detail', s.store_name || ' · ' || s.full_name)
      from sellers s where s.status = 'pending'
        and not (coalesce(s.info_request->>'kind', '') = 'request' and s.info_request->>'responded_at' is null)   -- admin sudah minta dokumen → tunggu seller
    union all
    select jsonb_build_object('key', 'sr:' || s.id, 'view', 'sellers', 'type', 'seller', 'seller_id', s.id, 'at', s.rename_request->>'requested_at',
      'title', 'Permohonan tukar nama kedai', 'detail', s.store_name || ' → ' || (s.rename_request->>'name'))
      from sellers s where s.rename_request->>'status' = 'pending'
    union all
    select jsonb_build_object('key', 'sb:' || s.id, 'view', 'sellers', 'type', 'seller', 'seller_id', s.id, 'at', coalesce(s.bank_updated_at, s.approved_at, s.created_at),
      'title', 'Sahkan akaun bank seller', 'detail', s.store_name || ' · ' || coalesce(s.bank_name, ''))
      from sellers s where s.status = 'active' and not s.bank_verified
    union all
    select jsonb_build_object('key', 'pr:' || p.id, 'view', 'sellers', 'type', 'product', 'pid', p.id,
      'at', coalesce((to_jsonb(p)->>'updated_at')::timestamptz, p.created_at), 'title', 'Semak produk seller', 'detail', p.title || ' · ' || coalesce(p.seller_name, ''))
      from products p where p.seller_id is not null and p.review_status = 'pending' and p.archived_at is null
    union all
    select jsonb_build_object('key', 'spo:' || p.id, 'view', 'sellers', 'type', 'seller', 'seller_id', p.seller_id, 'at', p.created_at,
      'title', 'Bayar hak seller RM' || to_char(p.amount_sen / 100.0, 'FM999990.00'), 'detail', coalesce(s.store_name, '') || ' · ' || p.period)
      from seller_payouts p join sellers s on s.id = p.seller_id where p.status = 'pending'
    union all
    -- Seller tidak aktif: tiada jualan & tiada log masuk 6 bulan berturut-turut (lihat §17)
    select jsonb_build_object('key', 'si:' || s.id, 'view', 'activity', 'type', 'seller', 'seller_id', s.id, 'at', coalesce(s.inactive_notified_at, now()),
      'title', 'Seller tidak aktif 6 bulan', 'detail', s.store_name || ' · tiada jualan & log masuk sejak ' || to_char(coalesce(seller_last_activity(s.id), s.approved_at, s.created_at) at time zone 'Asia/Kuala_Lumpur', 'DD/MM/YYYY'))
      from sellers s where seller_is_inactive(s.id)
  ) q;
  -- Aduan & ulasan yang perlu tindakan (05-aduan.sql, 06-ulasan.sql)
  return r || coalesce((select jsonb_agg(t) from (
      select jsonb_build_object('key', 'cp:' || (x->>'ref'), 'view', 'complaints', 'type', 'complaint', 'ref', x->>'ref', 'at', x->>'at',
        'title', case when x->>'title' = 'Seller lewat membalas aduan' then x->>'title' else 'Balas aduan pelanggan' end, 'detail', x->>'detail') t
      from jsonb_array_elements(public.admin_activity_complaints(3650)) x where (x->>'action')::boolean
      union all
      select jsonb_build_object('key', 'rv:' || (x->>'ref'), 'view', 'reviews', 'type', 'review', 'ref', x->>'ref', 'at', x->>'at',
        'title', 'Luluskan ulasan pelanggan', 'detail', x->>'detail')
      from jsonb_array_elements(public.admin_activity_reviews(3650)) x where (x->>'action')::boolean) y), '[]');
end $$;
