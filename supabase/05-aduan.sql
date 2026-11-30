-- =====================================================================
-- IQ Pro Digital — 05 · SISTEM ADUAN PELANGGAN (Perjanjian Seller, Fasal 9)
-- Jalankan SELEPAS 01, 02, 03 dan 04. Selamat dijalankan semula.
--   • Pelanggan buat aduan untuk produk dalam pesanan yang dibayar.
--   • Admin balas, rujuk kepada seller (produk seller), selesaikan atau tutup.
--   • Seller wajib membalas dalam 2 hari bekerja (Isnin–Jumaat, waktu Malaysia) selepas dirujuk.
--   • Nota dalaman (admin ↔ seller) tidak dipaparkan kepada pelanggan.
-- =====================================================================

-- Semak fail sebelum ini sudah dijalankan
do $$ begin
  if to_regclass('public.orders') is null then raise exception 'Jalankan 01-kedai.sql dahulu.'; end if;
  if to_regclass('public.sellers') is null then raise exception 'Jalankan 03-seller.sql dahulu (jadual sellers belum wujud).'; end if;
end $$;

-- ---------------------------------------------------------------------
-- 1. Jadual
-- ---------------------------------------------------------------------
create table if not exists public.complaints (
  id uuid primary key default gen_random_uuid(),
  ref_no text not null unique,
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_title text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  seller_id uuid references public.sellers(id) on delete set null,   -- pemilik produk (null = produk IQ Pro Digital)
  type text not null check (type in ('file', 'license', 'content', 'access', 'other')),
  status text not null default 'open' check (status in ('open', 'referred', 'answered', 'resolved', 'closed')),
  referred_at timestamptz,
  due_at timestamptz,                 -- tarikh akhir balasan seller (2 hari bekerja)
  seller_replied_at timestamptz,      -- balasan pertama seller selepas dirujuk
  resolution text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz
);
create index if not exists complaints_user_idx on public.complaints (user_id, created_at desc);
create index if not exists complaints_seller_idx on public.complaints (seller_id, status);
create index if not exists complaints_status_idx on public.complaints (status, created_at desc);
create unique index if not exists complaints_one_open on public.complaints (order_id, product_id) where status not in ('resolved', 'closed');

create table if not exists public.complaint_messages (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  author_role text not null check (author_role in ('customer', 'admin', 'seller', 'system')),
  author_id uuid,
  body text not null,
  files jsonb not null default '[]',      -- [{path, name}] dalam bucket peribadi complaint-files
  internal boolean not null default false, -- true = admin ↔ seller sahaja
  created_at timestamptz not null default now()
);
create index if not exists complaint_messages_idx on public.complaint_messages (complaint_id, created_at);
alter table public.complaint_messages add column if not exists links jsonb not null default '[]';   -- [{label, url}] pautan yang dikongsi (https sahaja)

alter table public.complaints enable row level security;
alter table public.complaint_messages enable row level security;   -- semua akses melalui fungsi di bawah

-- ---------------------------------------------------------------------
-- 2. Fungsi bantu
-- ---------------------------------------------------------------------
-- Tambah N hari bekerja (Isnin–Jumaat, waktu Malaysia). Cuti umum tidak dikira.
create or replace function public.add_working_days(p_from timestamptz, p_days int) returns timestamptz language plpgsql stable as $$
declare t timestamp := p_from at time zone 'Asia/Kuala_Lumpur'; n int := 0;
begin
  while n < p_days loop
    t := t + interval '1 day';
    if extract(isodow from t) < 6 then n := n + 1; end if;
  end loop;
  return t at time zone 'Asia/Kuala_Lumpur';
end $$;

create or replace function public.complaint_type_label(t text) returns text language sql immutable as $$
  select case t when 'file' then 'Fail tidak boleh dibuka / rosak' when 'license' then 'License key / app tidak berfungsi'
    when 'content' then 'Isi tidak sama dengan penerangan' when 'access' then 'Tidak dapat akses / muat turun' else 'Lain-lain' end;
$$;

create or replace function public.complaint_files_clean(p_files jsonb, p_uid uuid) returns jsonb language plpgsql stable as $$
declare f jsonb; out jsonb := '[]';
begin
  for f in select * from jsonb_array_elements(coalesce(p_files, '[]')) loop
    if coalesce(f->>'path', '') not like 'complaints/' || p_uid || '/%' then raise exception 'Laluan lampiran tidak sah.'; end if;
    out := out || jsonb_build_object('path', f->>'path', 'name', left(coalesce(f->>'name', 'lampiran'), 120));
  end loop;
  if jsonb_array_length(out) > 4 then raise exception 'Maksimum 4 lampiran.'; end if;
  return out;
end $$;

create or replace function public.complaint_links_clean(p_links jsonb) returns jsonb language plpgsql immutable as $$
declare l jsonb; out jsonb := '[]'; u text;
begin
  for l in select * from jsonb_array_elements(coalesce(p_links, '[]')) loop
    u := trim(coalesce(l->>'url', ''));
    if u = '' then continue; end if;
    if u !~* '^https://[^\s<>"]+$' or length(u) > 500 then raise exception 'Pautan mesti bermula dengan https:// (tanpa ruang).'; end if;
    out := out || jsonb_build_object('url', u, 'label', left(coalesce(nullif(trim(l->>'label'), ''), 'Pautan'), 80));
  end loop;
  if jsonb_array_length(out) > 3 then raise exception 'Maksimum 3 pautan bagi setiap balasan.'; end if;
  return out;
end $$;

-- Aduan sebagai JSON (pelanggan tidak nampak nota dalaman / maklumat seller dalaman)
create or replace function public.complaint_json(c public.complaints, p_role text) returns jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(c) || jsonb_build_object(
    'type_label', complaint_type_label(c.type),
    'order_no', (select order_no from orders where id = c.order_id),
    'store_name', (select store_name from sellers where id = c.seller_id),
    'late', c.status = 'referred' and c.seller_replied_at is null and c.due_at is not null and c.due_at < now(),
    'customer', case when p_role = 'admin' then (select jsonb_build_object('name', p.full_name, 'email', p.email) from profiles p where p.id = c.user_id)
                     when p_role = 'seller' then (select jsonb_build_object('name', split_part(coalesce(p.full_name, 'Pelanggan'), ' ', 1)) from profiles p where p.id = c.user_id) end,
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'role', m.author_role, 'body', m.body, 'files', m.files, 'links', m.links, 'internal', m.internal, 'at', m.created_at) order by m.created_at)
       from complaint_messages m where m.complaint_id = c.id and (p_role <> 'customer' or not m.internal)), '[]'));
$$;

-- ---------------------------------------------------------------------
-- 3. Pelanggan
-- ---------------------------------------------------------------------
create or replace function public.complaint_create(p_order uuid, p_product uuid, p_type text, p_body text, p_files jsonb default '[]')
returns jsonb language plpgsql security definer set search_path = public as $$
declare o orders; it order_items; pr products; c complaints; ref text; n int := 0;
begin
  if auth.uid() is null then raise exception 'Sila log masuk dahulu.'; end if;
  select * into o from orders where id = p_order and user_id = auth.uid();
  if not found then raise exception 'Pesanan tidak dijumpai.'; end if;
  if o.status not in ('paid', 'refunded') then raise exception 'Aduan hanya untuk pesanan yang telah dibayar.'; end if;
  select * into it from order_items where order_id = o.id and product_id = p_product limit 1;
  if not found then raise exception 'Produk ini tiada dalam pesanan tersebut.'; end if;
  if p_type not in ('file', 'license', 'content', 'access', 'other') then raise exception 'Jenis aduan tidak sah.'; end if;
  if length(trim(coalesce(p_body, ''))) < 15 then raise exception 'Terangkan masalah sekurang-kurangnya 15 aksara.'; end if;
  if exists (select 1 from complaints where order_id = o.id and product_id = p_product and status not in ('resolved', 'closed')) then
    raise exception 'Anda sudah ada aduan terbuka untuk produk ini. Sila balas dalam aduan tersebut.'; end if;
  select * into pr from products where id = p_product;
  loop
    ref := 'ADU-' || to_char(now() at time zone 'Asia/Kuala_Lumpur', 'YYMMDD') || '-' || upper(substr(encode(public.iq_random_bytes(3), 'hex'), 1, 4));
    exit when not exists (select 1 from complaints where ref_no = ref); n := n + 1; exit when n > 5;
  end loop;
  insert into complaints (ref_no, order_id, product_id, product_title, user_id, seller_id, type)
  values (ref, o.id, p_product, it.title, auth.uid(), pr.seller_id, p_type) returning * into c;
  insert into complaint_messages (complaint_id, author_role, author_id, body, files)
  values (c.id, 'customer', auth.uid(), left(trim(p_body), 3000), complaint_files_clean(p_files, auth.uid()));
  return jsonb_build_object('ok', true, 'ref_no', ref, 'message', 'Aduan ' || ref || ' dihantar. Kami akan membalas secepat mungkin.');
end $$;

create or replace function public.my_complaints() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sila log masuk dahulu.'; end if;
  return coalesce((select jsonb_agg(complaint_json(c, 'customer') order by c.updated_at desc) from complaints c where c.user_id = auth.uid()), '[]');
end $$;

-- ---------------------------------------------------------------------
-- 4. Balas (pelanggan / seller / admin — peranan ditentukan oleh pelayan)
-- ---------------------------------------------------------------------
drop function if exists public.complaint_reply(uuid, text, jsonb, boolean);
create or replace function public.complaint_reply(p_id uuid, p_body text, p_files jsonb default '[]', p_internal boolean default false, p_links jsonb default '[]')
returns jsonb language plpgsql security definer set search_path = public as $$
declare c complaints; role text; sid uuid;
begin
  if auth.uid() is null then raise exception 'Sila log masuk dahulu.'; end if;
  select * into c from complaints where id = p_id for update;
  if not found then raise exception 'Aduan tidak dijumpai.'; end if;
  select id into sid from sellers where user_id = auth.uid();
  role := case when iq_is_admin() then 'admin' when c.user_id = auth.uid() then 'customer'
               when sid is not null and c.seller_id = sid and c.referred_at is not null then 'seller' end;
  if role is null then raise exception 'Anda tiada akses kepada aduan ini.'; end if;
  if c.status = 'closed' then raise exception 'Aduan ini telah ditutup.'; end if;
  if length(trim(coalesce(p_body, ''))) < 2 then raise exception 'Tulis balasan anda.'; end if;
  insert into complaint_messages (complaint_id, author_role, author_id, body, files, links, internal)
  values (c.id, role, auth.uid(), left(trim(p_body), 3000), complaint_files_clean(p_files, auth.uid()), complaint_links_clean(p_links), role <> 'customer' and coalesce(p_internal, false));
  update complaints set updated_at = now(),
    seller_replied_at = case when role = 'seller' then coalesce(seller_replied_at, now()) else seller_replied_at end,
    status = case
      when role = 'customer' and status in ('answered', 'resolved') then case when referred_at is not null then 'referred' else 'open' end
      when role in ('seller', 'admin') and not coalesce(p_internal, false) and status in ('open', 'referred') then 'answered'
      else status end
  where id = c.id;
  return jsonb_build_object('ok', true, 'message', 'Balasan dihantar.');
end $$;

-- ---------------------------------------------------------------------
-- 5. Seller
-- ---------------------------------------------------------------------
create or replace function public.seller_complaints() returns jsonb language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  select id into sid from sellers where user_id = auth.uid();
  if sid is null then raise exception 'Akaun seller tidak ditemui.'; end if;
  return coalesce((select jsonb_agg(complaint_json(c, 'seller') order by (c.status = 'referred') desc, c.due_at nulls last, c.updated_at desc)
    from complaints c where c.seller_id = sid and c.referred_at is not null), '[]');
end $$;

-- ---------------------------------------------------------------------
-- 6. Admin
-- ---------------------------------------------------------------------
create or replace function public.admin_complaints() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not iq_is_admin() then raise exception 'Akses admin sahaja.'; end if;
  return coalesce((select jsonb_agg(complaint_json(c, 'admin') order by (c.status in ('open', 'referred')) desc, c.updated_at desc) from complaints c), '[]');
end $$;

create or replace function public.admin_complaint_action(p_id uuid, p_action text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c complaints; msg text;
begin
  if not iq_is_admin() then raise exception 'Akses admin sahaja.'; end if;
  select * into c from complaints where id = p_id for update;
  if not found then raise exception 'Aduan tidak dijumpai.'; end if;
  if p_action = 'refer' then
    if c.seller_id is null then raise exception 'Produk ini milik IQ Pro Digital — tiada seller untuk dirujuk.'; end if;
    if c.status in ('resolved', 'closed') then raise exception 'Aduan ini sudah selesai.'; end if;
    update complaints set status = 'referred', referred_at = now(), due_at = add_working_days(now(), 2), seller_replied_at = null, updated_at = now() where id = c.id;
    insert into complaint_messages (complaint_id, author_role, author_id, body, internal)
    values (c.id, 'system', auth.uid(), 'Aduan dirujuk kepada seller. Seller perlu membalas dalam 2 hari bekerja.' || coalesce(' Nota admin: ' || nullif(trim(p_note), ''), ''), true);
    msg := 'Aduan dirujuk kepada seller. Tarikh akhir balasan: ' || to_char(add_working_days(now(), 2) at time zone 'Asia/Kuala_Lumpur', 'DD/MM/YYYY HH24:MI') || '.';
  elsif p_action = 'resolve' then
    update complaints set status = 'resolved', resolution = nullif(trim(p_note), ''), closed_at = now(), updated_at = now() where id = c.id;
    insert into complaint_messages (complaint_id, author_role, author_id, body) values (c.id, 'system', auth.uid(), 'Aduan ditanda selesai.' || coalesce(' ' || nullif(trim(p_note), ''), ''));
    msg := 'Aduan ditanda selesai.';
  elsif p_action = 'close' then
    update complaints set status = 'closed', resolution = coalesce(nullif(trim(p_note), ''), resolution), closed_at = now(), updated_at = now() where id = c.id;
    insert into complaint_messages (complaint_id, author_role, author_id, body) values (c.id, 'system', auth.uid(), 'Aduan ditutup.' || coalesce(' ' || nullif(trim(p_note), ''), ''));
    msg := 'Aduan ditutup.';
  elsif p_action = 'reopen' then
    update complaints set status = case when referred_at is not null then 'referred' else 'open' end, closed_at = null, updated_at = now() where id = c.id;
    msg := 'Aduan dibuka semula.';
  else raise exception 'Tindakan tidak dikenali.';
  end if;
  return jsonb_build_object('ok', true, 'message', msg);
end $$;

-- ---------------------------------------------------------------------
-- 7. Lampiran: bucket peribadi complaint-files (complaints/<id pengguna>/…)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit) values ('complaint-files', 'complaint-files', false, 5242880)
on conflict (id) do nothing;
drop policy if exists cf_upload_own on storage.objects;
drop policy if exists cf_read on storage.objects;
create policy cf_upload_own on storage.objects for insert to authenticated with check (
  bucket_id = 'complaint-files' and (storage.foldername(name))[1] = 'complaints' and (storage.foldername(name))[2] = auth.uid()::text);
-- baca: pemilik fail, admin, seller yang aduannya dirujuk kepadanya, atau pelanggan (lampiran bukan dalaman dalam aduannya)
create policy cf_read on storage.objects for select to authenticated using (
  bucket_id = 'complaint-files' and (
    (storage.foldername(name))[2] = auth.uid()::text or public.iq_is_admin() or exists (
      select 1 from public.complaint_messages m join public.complaints c on c.id = m.complaint_id join public.sellers s on s.id = c.seller_id
      where s.user_id = auth.uid() and c.referred_at is not null and m.files @> jsonb_build_array(jsonb_build_object('path', name)))
    or exists (
      select 1 from public.complaint_messages m join public.complaints c on c.id = m.complaint_id
      where c.user_id = auth.uid() and not m.internal and m.files @> jsonb_build_array(jsonb_build_object('path', name)))));

-- ---------------------------------------------------------------------
-- 8. Notifikasi admin (loceng): tambah aduan ke admin_activity
-- ---------------------------------------------------------------------
create or replace function public.admin_activity_complaints(p_days int default 30) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x), '[]') from (
    select jsonb_build_object('id', 'cp:' || c.id || ':' || c.status || ':' || (select count(*) from complaint_messages m where m.complaint_id = c.id),
      'type', 'complaint', 'at', c.updated_at,
      'title', case when c.status = 'referred' and c.due_at < now() and c.seller_replied_at is null then 'Seller lewat membalas aduan'
                    when c.status = 'open' then 'Aduan pelanggan baharu' else 'Aduan dikemas kini' end,
      'detail', c.ref_no || ' · ' || c.product_title, 'ref', c.id,
      'action', c.status = 'open' or (c.status = 'referred' and c.due_at < now() and c.seller_replied_at is null)) x
    from complaints c where c.updated_at >= now() - make_interval(days => p_days) and c.status not in ('closed')) q;
$$;

-- admin_activity() dalam 03-seller.sql memanggil fungsi ini secara automatik jika ia wujud.

-- ---------------------------------------------------------------------
-- 9. Kebenaran
-- ---------------------------------------------------------------------
revoke all on function public.complaint_json(public.complaints, text), public.complaint_files_clean(jsonb, uuid), public.admin_activity_complaints(int) from public, anon, authenticated;
-- fungsi di atas dipanggil dari dalam fungsi security definer sahaja
grant execute on function public.complaint_create(uuid, uuid, text, text, jsonb), public.my_complaints(), public.complaint_reply(uuid, text, jsonb, boolean, jsonb),
  public.seller_complaints(), public.admin_complaints(), public.admin_complaint_action(uuid, text, text) to authenticated;
