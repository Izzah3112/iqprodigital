-- =====================================================================
-- IQ Pro Digital — 01 · ASAS KEDAI
-- Jalankan PERTAMA dalam Supabase → SQL Editor (projek baru).
-- Kandungan: pelanggan, admin, produk, bundle, kod diskaun, pesanan, lesen,
--            sesi lesen, maklumat kedai & nombor resit, storan fail, laporan admin.
-- Selamat dijalankan semula (idempotent).
-- =====================================================================

create extension if not exists pgcrypto;
-- Di Supabase, pgcrypto dipasang dalam skema "extensions". Fungsi ini mencarinya di mana-mana skema
-- supaya fungsi lain (yang guna search_path = public) sentiasa berfungsi.
create or replace function public.iq_random_bytes(n int) returns bytea language plpgsql volatile
set search_path = public, extensions, pg_catalog as $$ begin return gen_random_bytes(n); end $$;

-- ---------------------------------------------------------------------
-- 1. Pelanggan (profiles) & admin
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  phone text,
  created_at timestamptz not null default now()
);

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.iq_is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid());
$$;

-- Profil dicipta automatik bila pelanggan mendaftar (nama & telefon dari borang daftar)
create or replace function public.iq_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, full_name, phone)
  values (new.id, new.email, nullif(trim(new.raw_user_meta_data->>'full_name'), ''), nullif(trim(new.raw_user_meta_data->>'phone'), ''))
  on conflict (id) do update set email = excluded.email;
  return new;
end $$;
drop trigger if exists iq_new_user on auth.users;
create trigger iq_new_user after insert on auth.users for each row execute function public.iq_new_user();

-- e-mel profil ikut e-mel log masuk jika pelanggan menukarnya
create or replace function public.iq_user_email() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.email is distinct from old.email then update profiles set email = new.email where id = new.id; end if;
  return new;
end $$;
drop trigger if exists iq_user_email on auth.users;
create trigger iq_user_email after update of email on auth.users for each row execute function public.iq_user_email();

-- Pengguna sedia ada (jika ada) → cipta profil
insert into public.profiles (id, email, full_name, phone)
select u.id, u.email, u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'phone' from auth.users u
on conflict (id) do nothing;

alter table public.profiles enable row level security;
alter table public.admins enable row level security;
drop policy if exists profiles_own_select on public.profiles;
drop policy if exists profiles_own_update on public.profiles;
drop policy if exists profiles_admin on public.profiles;
create policy profiles_own_select on public.profiles for select using (id = auth.uid());
create policy profiles_own_update on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_admin on public.profiles for select using (public.iq_is_admin());
drop policy if exists admins_self on public.admins;
create policy admins_self on public.admins for select using (user_id = auth.uid());

-- pelanggan hanya boleh ubah nama & telefon (bukan e-mel / id)
revoke update on public.profiles from authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

-- ---------------------------------------------------------------------
-- 2. Produk & bundle
-- ---------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  description text not null default '',
  category text not null default 'Pendidikan',
  kind text not null default 'download' check (kind in ('download', 'license', 'bundle')),
  price_sen int not null check (price_sen >= 0),
  sale_price_sen int check (sale_price_sen is null or sale_price_sen >= 0),
  sale_ends_at timestamptz,
  badge text,
  icon text default 'worksheet',
  color text default '#9b7bff',
  image_path text,          -- bucket awam  product-images
  file_path text,           -- bucket peribadi product-files (fail untuk dimuat turun)
  file_name text,
  app_url text,             -- produk jenis license: pautan app
  active boolean not null default true,
  featured boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists products_active_idx on public.products (active, sort);

-- Tahap pendidikan (boleh lebih daripada satu) & subjek (ikut istilah buku teks)
alter table public.products add column if not exists levels text[] not null default '{}',
  add column if not exists subject text;
do $$ begin
  alter table public.products add constraint products_levels_check
    check (levels <@ array['prasekolah','rendah','menengah','prau','dewasa']::text[]);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.products add constraint products_subject_len check (subject is null or length(subject) between 2 and 60);
exception when duplicate_object then null; end $$;
create index if not exists products_levels_idx on public.products using gin (levels);

create or replace function public.iq_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists products_touch on public.products;
create trigger products_touch before update on public.products for each row execute function public.iq_touch();

-- Produk aktif mesti boleh dihantar kepada pembeli (fail / pautan app)
create or replace function public.products_ready_guard() returns trigger language plpgsql as $$
begin
  if new.active and new.kind = 'download' and new.file_path is null then
    raise exception 'Produk muat turun perlu fail sebelum dipaparkan. Muat naik fail, atau simpan sebagai draf (tidak dipaparkan).';
  end if;
  if new.active and new.kind = 'license' and coalesce(new.app_url, '') !~ '^https?://' then
    raise exception 'Produk app perlu pautan (https://…) sebelum dipaparkan.';
  end if;
  if new.active and new.category = 'Pendidikan' and cardinality(new.levels) = 0 then
    raise exception 'Pilih sekurang-kurangnya satu Tahap untuk produk Pendidikan sebelum dipaparkan.';
  end if;
  if new.sale_price_sen is not null and new.sale_price_sen >= new.price_sen then
    raise exception 'Harga promosi mesti lebih rendah daripada harga asal.';
  end if;
  return new;
end $$;
drop trigger if exists products_ready_guard on public.products;
create trigger products_ready_guard before insert or update on public.products for each row execute function public.products_ready_guard();

create table if not exists public.bundle_items (
  bundle_id uuid not null references public.products(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  primary key (bundle_id, product_id),
  check (bundle_id <> product_id)
);

alter table public.products enable row level security;
alter table public.bundle_items enable row level security;
drop policy if exists products_public on public.products;
drop policy if exists products_admin on public.products;
create policy products_public on public.products for select using (active);
create policy products_admin on public.products for all using (public.iq_is_admin()) with check (public.iq_is_admin());
drop policy if exists bundle_public on public.bundle_items;
drop policy if exists bundle_admin on public.bundle_items;
create policy bundle_public on public.bundle_items for select using (true);
create policy bundle_admin on public.bundle_items for all using (public.iq_is_admin()) with check (public.iq_is_admin());

-- Harga semasa (harga promosi jika masih berjalan)
create or replace function public.price_now(p public.products) returns int language sql stable as $$
  select case when p.sale_price_sen is not null and p.sale_price_sen < p.price_sen and (p.sale_ends_at is null or p.sale_ends_at > now())
              then p.sale_price_sen else p.price_sen end;
$$;

-- ---------------------------------------------------------------------
-- 3. Kod diskaun
-- ---------------------------------------------------------------------
create table if not exists public.discount_codes (
  code text primary key check (code ~ '^[A-Z0-9]{3,20}$'),
  kind text not null check (kind in ('percent', 'fixed')),
  value int not null check (value > 0),
  min_total_sen int not null default 0,
  max_uses int,
  used_count int not null default 0,
  starts_at timestamptz,
  ends_at timestamptz,
  active boolean not null default true,
  note text,
  created_at timestamptz not null default now()
);
alter table public.discount_codes enable row level security;
drop policy if exists codes_admin on public.discount_codes;
create policy codes_admin on public.discount_codes for all using (public.iq_is_admin()) with check (public.iq_is_admin());

-- ---------------------------------------------------------------------
-- 4. Pesanan
--    Pesanan dicipta oleh fungsi Netlify (service role) dengan status 'pending',
--    kemudian ditukar ke 'paid' oleh callback ToyyibPay.
-- ---------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique,
  user_id uuid references auth.users(id) on delete set null,
  email text,
  full_name text,
  phone text,
  order_type text not null default 'shop' check (order_type in ('shop', 'membership')),
  subtotal_sen int not null default 0,
  discount_sen int not null default 0,
  member_discount_sen int not null default 0,
  total_sen int not null default 0,
  discount_code text,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'cancelled', 'refunded')),
  bill_code text,
  payment_ref text,
  payment_method text,
  paid_at timestamptz,
  email_sent_at timestamptz,
  receipt_no text unique,
  referral_code text,
  referral_type text,
  affiliate_id uuid,
  self_referral boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orders_user_idx on public.orders (user_id, created_at desc);
create index if not exists orders_status_idx on public.orders (status, created_at desc);
create index if not exists orders_bill_idx on public.orders (bill_code);
drop trigger if exists orders_touch on public.orders;
create trigger orders_touch before update on public.orders for each row execute function public.iq_touch();

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  title text not null,
  price_sen int not null default 0,
  kind text
);
create index if not exists order_items_order_idx on public.order_items (order_id);

alter table public.orders enable row level security;
alter table public.order_items enable row level security;
drop policy if exists orders_own on public.orders;
drop policy if exists orders_admin on public.orders;
create policy orders_own on public.orders for select using (user_id = auth.uid());
create policy orders_admin on public.orders for select using (public.iq_is_admin());
drop policy if exists items_own on public.order_items;
drop policy if exists items_admin on public.order_items;
create policy items_own on public.order_items for select using (exists (select 1 from orders o where o.id = order_id and o.user_id = auth.uid()));
create policy items_admin on public.order_items for select using (public.iq_is_admin());
-- Perubahan status pesanan hanya melalui fungsi Netlify (service role): tiada polisi insert/update untuk pelayar.

-- ---------------------------------------------------------------------
-- 5. Lesen (license key) & sesi aktif (satu sesi pada satu masa)
-- ---------------------------------------------------------------------
create table if not exists public.licenses (
  id uuid primary key default gen_random_uuid(),
  license_key text not null unique,
  product_id uuid references public.products(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  user_id uuid references auth.users(id) on delete set null,
  status text not null default 'active' check (status in ('active', 'revoked')),
  source text not null default 'order' check (source in ('order', 'membership', 'manual')),
  created_at timestamptz not null default now()
);
create index if not exists licenses_user_idx on public.licenses (user_id);

create table if not exists public.license_sessions (
  license_id uuid primary key references public.licenses(id) on delete cascade,
  session_token text not null,
  device text,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

alter table public.licenses enable row level security;
alter table public.license_sessions enable row level security;
drop policy if exists lic_own on public.licenses;
drop policy if exists lic_admin on public.licenses;
create policy lic_own on public.licenses for select using (user_id = auth.uid());
create policy lic_admin on public.licenses for all using (public.iq_is_admin()) with check (public.iq_is_admin());
drop policy if exists ls_admin on public.license_sessions;
create policy ls_admin on public.license_sessions for all using (public.iq_is_admin()) with check (public.iq_is_admin());

create or replace function public.iq_license_key() returns text language sql volatile as $$
  select 'IQ-' || upper(substr(h, 1, 4)) || '-' || upper(substr(h, 5, 4)) || '-' || upper(substr(h, 9, 4)) || '-' || upper(substr(h, 13, 4))
  from (select encode(public.iq_random_bytes(8), 'hex') as h) x;
$$;

-- ---------------------------------------------------------------------
-- 6. Maklumat kedai (untuk resit rasmi) & nombor resit automatik
-- ---------------------------------------------------------------------
create table if not exists public.shop_profile (
  id int primary key default 1 check (id = 1),
  business_name text not null default 'IQ Pro Digital',
  ssm_no text,
  address text,
  email text,
  phone text,
  receipt_prefix text not null default 'IQ-R-' check (receipt_prefix ~ '^[A-Z0-9-]{1,10}$'),
  receipt_note text default 'Terima kasih atas pembelian anda. Ini ialah resit yang dijana oleh komputer dan tidak memerlukan tandatangan.',
  receipt_seq int not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.shop_profile (id) values (1) on conflict (id) do nothing;
alter table public.shop_profile enable row level security;
drop policy if exists shop_read on public.shop_profile;
drop policy if exists shop_admin on public.shop_profile;
create policy shop_read on public.shop_profile for select using (true);
create policy shop_admin on public.shop_profile for update using (public.iq_is_admin()) with check (public.iq_is_admin());
revoke update (receipt_seq) on public.shop_profile from authenticated, anon;

-- Bila pesanan dibayar: nombor resit, kaedah bayaran, lesen app, kiraan kod diskaun
create or replace function public.iq_on_order_paid() returns trigger language plpgsql security definer set search_path = public as $$
declare seq int; pre text;
begin
  if new.status = 'paid' and old.status is distinct from 'paid' then
    new.paid_at := coalesce(new.paid_at, now());
    if new.receipt_no is null then
      update shop_profile set receipt_seq = receipt_seq + 1 where id = 1 returning receipt_seq, receipt_prefix into seq, pre;
      new.receipt_no := coalesce(pre, 'IQ-R-') || lpad(seq::text, 6, '0');
    end if;
    new.payment_method := coalesce(new.payment_method,
      case when new.total_sen = 0 then 'Percuma (kod diskaun)' when new.payment_ref = 'MANUAL' then 'Bayaran manual' else 'ToyyibPay (FPX / kad)' end);
    if new.discount_code is not null then
      update discount_codes set used_count = used_count + 1 where code = new.discount_code;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists iq_on_order_paid on public.orders;
create trigger iq_on_order_paid before update of status on public.orders for each row execute function public.iq_on_order_paid();

-- Selepas dibayar: jana license key untuk setiap produk app (termasuk app dalam bundle)
create or replace function public.iq_order_licenses() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'paid' and old.status is distinct from 'paid' and new.order_type = 'shop' then
    insert into licenses (license_key, product_id, order_id, user_id, source)
    select iq_license_key(), p.id, new.id, new.user_id, 'order'
    from (select oi.product_id as pid from order_items oi where oi.order_id = new.id
          union select bi.product_id from order_items oi join bundle_items bi on bi.bundle_id = oi.product_id where oi.order_id = new.id) x
    join products p on p.id = x.pid and p.kind = 'license'
    where not exists (select 1 from licenses l where l.order_id = new.id and l.product_id = p.id);
  elsif new.status in ('refunded', 'cancelled') and old.status = 'paid' then
    update licenses set status = 'revoked' where order_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists iq_order_licenses on public.orders;
create trigger iq_order_licenses after update of status on public.orders for each row execute function public.iq_order_licenses();

-- ---------------------------------------------------------------------
-- 7. Pustaka pelanggan (produk yang dimiliki) — akan dilanjutkan oleh 02-affiliate.sql
-- ---------------------------------------------------------------------
create or replace function public.owned_product_ids(p_user uuid) returns setof uuid language sql stable security definer set search_path = public as $$
  select oi.product_id from orders o join order_items oi on oi.order_id = o.id
  where o.user_id = p_user and o.status = 'paid' and oi.product_id is not null
  union
  select bi.product_id from orders o join order_items oi on oi.order_id = o.id join bundle_items bi on bi.bundle_id = oi.product_id
  where o.user_id = p_user and o.status = 'paid';
$$;

create or replace function public.my_library() returns setof jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sila log masuk dahulu.'; end if;
  return query
    select to_jsonb(p) || jsonb_build_object('via_membership', false, 'membership_expires_at', null)
    from products p where p.id in (select owned_product_ids(auth.uid()))
    order by p.title;
end $$;

-- ---------------------------------------------------------------------
-- 8. Laporan admin
-- ---------------------------------------------------------------------
create or replace function public.admin_sales(p_from date, p_to date, p_group text default 'day')
returns table (period date, orders int, revenue_sen bigint) language plpgsql stable security definer set search_path = public as $$
begin
  if not iq_is_admin() then raise exception 'Akses admin sahaja.'; end if;
  return query
    select (date_trunc(case when p_group = 'month' then 'month' else 'day' end, o.paid_at at time zone 'Asia/Kuala_Lumpur'))::date,
           count(*)::int, sum(o.total_sen)::bigint
    from orders o
    where o.status = 'paid' and (o.paid_at at time zone 'Asia/Kuala_Lumpur')::date between p_from and p_to
    group by 1 order by 1;
end $$;

create or replace function public.admin_top_products(p_from date, p_to date)
returns table (title text, sold int, revenue_sen bigint) language plpgsql stable security definer set search_path = public as $$
begin
  if not iq_is_admin() then raise exception 'Akses admin sahaja.'; end if;
  return query
    select oi.title, count(*)::int, sum(oi.price_sen)::bigint
    from orders o join order_items oi on oi.order_id = o.id
    where o.status = 'paid' and (o.paid_at at time zone 'Asia/Kuala_Lumpur')::date between p_from and p_to
    group by oi.title order by 3 desc limit 10;
end $$;

create or replace function public.admin_customers()
returns table (id uuid, email text, full_name text, phone text, created_at timestamptz, orders int, spent_sen bigint, last_order timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not iq_is_admin() then raise exception 'Akses admin sahaja.'; end if;
  return query
    select p.id, p.email, p.full_name, p.phone, p.created_at,
           count(o.id) filter (where o.status = 'paid')::int,
           coalesce(sum(o.total_sen) filter (where o.status = 'paid'), 0)::bigint,
           max(o.paid_at)
    from profiles p left join orders o on o.user_id = p.id
    where not exists (select 1 from admins a where a.user_id = p.id)
    group by p.id order by p.created_at desc;
end $$;

-- ---------------------------------------------------------------------
-- 9. Storan fail
--    product-images : awam (gambar produk)
--    product-files  : peribadi (fail produk — dimuat turun melalui pautan sementara sahaja)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('product-images', 'product-images', true, 5242880),
       ('product-files', 'product-files', false, 524288000)
on conflict (id) do update set public = excluded.public;

drop policy if exists pimg_read on storage.objects;
drop policy if exists pimg_admin on storage.objects;
drop policy if exists pfile_admin on storage.objects;
create policy pimg_read on storage.objects for select using (bucket_id = 'product-images');
create policy pimg_admin on storage.objects for all to authenticated
  using (bucket_id = 'product-images' and public.iq_is_admin()) with check (bucket_id = 'product-images' and public.iq_is_admin());
create policy pfile_admin on storage.objects for all to authenticated
  using (bucket_id = 'product-files' and public.iq_is_admin()) with check (bucket_id = 'product-files' and public.iq_is_admin());

-- ---------------------------------------------------------------------
-- 10. Kebenaran fungsi
-- ---------------------------------------------------------------------
revoke all on function public.owned_product_ids(uuid) from public, anon, authenticated;
grant execute on function public.owned_product_ids(uuid) to service_role;
grant execute on function public.my_library(), public.admin_sales(date, date, text), public.admin_top_products(date, date), public.admin_customers() to authenticated;

-- =====================================================================
-- SELEPAS ini: jalankan 02-affiliate.sql, kemudian 03-seller.sql, kemudian 04-affiliate-detail.sql.
-- Untuk jadikan diri anda admin (selepas daftar akaun di website):
--   insert into public.admins (user_id) select id from auth.users where email = 'EMEL-ANDA@contoh.com';
-- =====================================================================
