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
    'files', jsonb_build_object('file', p.file_path, 'image', p.image_path, 'gallery', coalesce(to_jsonb(p)->'gallery', '[]'::jsonb)));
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
