-- =====================================================================
-- IQ Pro Digital — 03 · MARKETPLACE SELLER (Become a Seller)
-- Jalankan dalam Supabase → SQL Editor SELEPAS 01-kedai.sql dan 02-affiliate.sql.
--
-- Peraturan:
--   • Seller daftar PERCUMA, terima Seller Agreement (IQP-LEG-SEL-001 v1.0), admin luluskan.
--   • Komisen platform 25% daripada harga yang dibayar pelanggan (selepas diskaun) bagi setiap item seller.
--   • Seller pilih produk mana dibuka kepada affiliate + kadar (5–50%). Komisen affiliate DITOLAK dari bahagian seller.
--   • Hak seller matang selepas 14 hari, dibayar bulanan (minimum RM20) melalui pindahan bank manual.
--   • Setiap produk baharu / perubahan disemak admin sebelum dipaparkan.
--
-- Andaian schema sedia ada (sama seperti demo):
--   profiles(id, email, full_name, phone) · admins(user_id) · products(id uuid, slug, title, …, active)
--   orders(id uuid, order_no, user_id, full_name, total_sen, status, paid_at, affiliate_id, referral_type, self_referral, order_type)
--   order_items(order_id, product_id, title, price_sen, kind) · affiliates(id, status) · affiliate_settings(rate_pct, payout_day, …)
-- Jika nama lajur anda berbeza, ubah di bahagian yang ditanda  ⚠.
-- =====================================================================

create extension if not exists pgcrypto;

create or replace function public.iq_is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid());
$$;

-- ---------------------------------------------------------------------
-- 1. Tetapan marketplace (satu baris)
-- ---------------------------------------------------------------------
create table if not exists public.seller_settings (
  id int primary key default 1 check (id = 1),
  commission_pct int not null default 25 check (commission_pct between 1 and 90),
  hold_days int not null default 14 check (hold_days between 0 and 90),
  min_payout_sen int not null default 2000 check (min_payout_sen >= 100),
  payout_day int not null default 5 check (payout_day between 1 and 28),
  aff_min_pct int not null default 5,
  aff_max_pct int not null default 50,
  agreement_version text not null default 'IQP-LEG-SEL-001 v1.0',
  agreement_sha256 text not null default '88b2857a0ce89f701aee0fde8afa4fe29b36220ab5222986f8ff3cd6db1558ba',
  check (aff_min_pct >= 1 and aff_min_pct <= aff_max_pct and commission_pct + aff_max_pct < 100)
);
insert into public.seller_settings (id) values (1) on conflict do nothing;
-- versi perjanjian semasa (klausa 6.4 dikemas kini: diskaun ahli affiliate)
update public.seller_settings set agreement_sha256 = '88b2857a0ce89f701aee0fde8afa4fe29b36220ab5222986f8ff3cd6db1558ba' where id = 1;
alter table public.seller_settings enable row level security;

-- ---------------------------------------------------------------------
-- 2. Seller
-- ---------------------------------------------------------------------
create table if not exists public.sellers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete restrict,
  seller_code text unique,
  status text not null default 'pending' check (status in ('pending','active','suspended','rejected')),
  store_name text not null,
  about text,
  seller_type text not null,
  full_name text not null,
  id_no text not null,                -- penuh: admin sahaja (tidak pernah dipulangkan kepada seller)
  ssm_no text,
  email text,
  phone text not null,
  address text not null,
  bank_name text not null,
  bank_account_name text not null,
  bank_account_no text not null,      -- penuh: admin sahaja
  bank_verified boolean not null default false,
  suspended_reason text,
  agreement jsonb not null,           -- rekod penerimaan (versi, hash, tandatangan, masa, IP, peranti)
  documents jsonb not null default '[]', -- [{type, label, path, name, uploaded_at}] dalam bucket peribadi seller-docs
  info_request jsonb,                 -- {note, at, responded_at, reply} bila admin minta maklumat tambahan
  created_at timestamptz not null default now(),
  approved_at timestamptz
);
alter table public.sellers add column if not exists documents jsonb not null default '[]', add column if not exists info_request jsonb;
-- Ganjaran seller: halaman kedai, lencana Seller Pilihan
alter table public.sellers add column if not exists store_slug text unique, add column if not exists logo_path text,
  add column if not exists banner_color text not null default '#9b7bff', add column if not exists featured boolean not null default false,
  add column if not exists tagline text, add column if not exists socials jsonb not null default '{}';
-- Kod referral seller: pesanan merekod seller yang membawa pelanggan (referral_type = 'seller')
alter table public.orders add column if not exists referral_seller_id uuid references public.sellers(id);
-- Kategori koleksi: Game, Pendidikan, E-book, Template, Pakej Bundle
update public.products set category = 'Pakej Bundle' where kind = 'bundle' and category is distinct from 'Pakej Bundle';
update public.products set category = 'Pendidikan' where category is null or category not in ('Game','Pendidikan','E-book','Template','Pakej Bundle');
alter table public.sellers add column if not exists bank_updated_at timestamptz;
-- Tukar nama kedai (perlu kelulusan admin, sekali setiap 90 hari; pautan lama kekal berfungsi)
alter table public.sellers add column if not exists rename_request jsonb,        -- {name, reason, doc_path, doc_name, status, requested_at, decided_at, note}
  add column if not exists name_history jsonb not null default '[]',            -- [{from, to, at, old_slug, reason}]
  add column if not exists old_slugs text[] not null default '{}';
create index if not exists sellers_old_slugs_idx on public.sellers using gin (old_slugs);
-- seller aktif sedia ada tanpa slug kedai → jana sekali
update public.sellers s set store_slug = coalesce(nullif(left(trim(both '-' from regexp_replace(lower(s.store_name), '[^a-z0-9]+', '-', 'g')), 40), ''), 'kedai')
  || case when exists (select 1 from public.sellers x where x.id <> s.id and x.store_slug = left(trim(both '-' from regexp_replace(lower(s.store_name), '[^a-z0-9]+', '-', 'g')), 40))
          then '-' || left(s.id::text, 4) else '' end
where s.store_slug is null and s.status <> 'pending';
-- Komisen pengenalan + bertingkat (jualan bersih BULAN LEPAS menentukan kadar bulan ini)
alter table public.seller_settings add column if not exists intro_pct int not null default 25 check (intro_pct between 0 and 90),
  add column if not exists intro_days int not null default 90 check (intro_days between 0 and 365),
  add column if not exists platform jsonb not null default '{}',   -- butiran Pihak Pertama dalam perjanjian (tanpa No. IC)
  add column if not exists tiers jsonb not null default '[{"min_sen":0,"pct":25},{"min_sen":50000,"pct":20},{"min_sen":200000,"pct":15}]';
alter table public.seller_settings alter column intro_pct set default 25,
  alter column tiers set default '[{"min_sen":0,"pct":25},{"min_sen":50000,"pct":20},{"min_sen":200000,"pct":15}]';
-- Kadar baharu (16 Nov 2026): tukar HANYA jika tetapan masih kadar asal lama (15% pengenalan; 25/22/20) — tetapan yang admin ubah sendiri tidak disentuh
update public.seller_settings set intro_pct = 25 where id = 1 and intro_pct = 15;
update public.seller_settings set tiers = '[{"min_sen":0,"pct":25},{"min_sen":50000,"pct":20},{"min_sen":200000,"pct":15}]'
where id = 1 and tiers = '[{"min_sen":0,"pct":25},{"min_sen":50000,"pct":22},{"min_sen":200000,"pct":20}]'::jsonb;
create unique index if not exists sellers_store_name_key on public.sellers (lower(store_name));
alter table public.sellers enable row level security;
drop policy if exists sellers_admin_all on public.sellers;
create policy sellers_admin_all on public.sellers for all using (public.iq_is_admin()) with check (public.iq_is_admin());
-- Seller tidak membaca jadual ini terus — semua melalui RPC (supaya no. IC & akaun penuh tidak terdedah).

-- ---------------------------------------------------------------------
-- 3. Produk: lajur seller
-- ---------------------------------------------------------------------
alter table public.products
  add column if not exists seller_id uuid references public.sellers(id) on delete restrict,
  add column if not exists seller_name text,
  add column if not exists review_status text not null default 'approved' check (review_status in ('pending','approved','changes','rejected')),
  add column if not exists review_note text,
  add column if not exists aff_open boolean not null default true,
  add column if not exists aff_rate_pct int not null default 0 check (aff_rate_pct between 0 and 90),
  add column if not exists licence_note text,
  add column if not exists featured_until timestamptz;   -- "Pilihan minggu ini" di halaman utama
create index if not exists products_seller_idx on public.products (seller_id);

-- Produk seller hanya boleh live jika diluluskan & seller aktif (pertahanan tambahan selain RPC)
create or replace function public.products_seller_guard() returns trigger language plpgsql as $$
begin
  if new.seller_id is not null and new.active and (
       new.review_status <> 'approved'
       or not exists (select 1 from sellers s where s.id = new.seller_id and s.status = 'active')) then
    raise exception 'Produk seller mesti diluluskan dan seller aktif sebelum dipaparkan.';
  end if;
  return new;
end $$;
drop trigger if exists products_seller_guard on public.products;
create trigger products_seller_guard before insert or update on public.products for each row execute function public.products_seller_guard();

-- ---------------------------------------------------------------------
-- 4. Hak seller (satu baris setiap item seller dalam pesanan) & payout
-- ---------------------------------------------------------------------
create table if not exists public.seller_payouts (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.sellers(id),
  amount_sen int not null,
  status text not null default 'pending' check (status in ('pending','paid','failed')),
  method text not null default 'Bank transfer',
  ref text not null,
  period text not null,
  bank_name text, bank_account_name text, bank_account_no text, bank_last4 text,
  earning_count int not null default 0,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create table if not exists public.seller_earnings (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.sellers(id),
  order_id uuid not null references public.orders(id),
  product_id uuid references public.products(id),
  order_no text, title text, buyer text,
  net_sen int not null, platform_pct int, platform_sen int not null, aff_sen int not null default 0, aff_rate int not null default 0,
  amount_sen int not null,
  status text not null default 'pending' check (status in ('pending','approved','paid','cancelled')),
  mature_at timestamptz not null,
  payout_id uuid references public.seller_payouts(id),
  note text,
  is_adjustment boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.seller_earnings add column if not exists platform_pct int;
create unique index if not exists seller_earnings_once on public.seller_earnings (order_id, product_id) where not is_adjustment;
alter table public.seller_earnings enable row level security;
alter table public.seller_payouts enable row level security;
drop policy if exists se_admin on public.seller_earnings;
create policy se_admin on public.seller_earnings for select using (public.iq_is_admin());
drop policy if exists sp_admin on public.seller_payouts;
create policy sp_admin on public.seller_payouts for select using (public.iq_is_admin());

-- ---------------------------------------------------------------------
-- 4b. Kadar komisen platform seorang seller pada satu masa
-- ---------------------------------------------------------------------
create or replace function public.seller_rate_info(p_seller uuid, p_at timestamptz default now()) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare st seller_settings; s sellers; intro_end timestamptz; m0 timestamptz; m1 timestamptz; mprev timestamptz;
  last_sen int; this_sen int; t jsonb; tier int := 0; ntier int := 0; i int;
begin
  select * into st from seller_settings where id = 1;
  select * into s from sellers where id = p_seller;
  m0 := date_trunc('month', p_at at time zone 'Asia/Kuala_Lumpur') at time zone 'Asia/Kuala_Lumpur';
  m1 := (date_trunc('month', p_at at time zone 'Asia/Kuala_Lumpur') + interval '1 month') at time zone 'Asia/Kuala_Lumpur';
  mprev := (date_trunc('month', p_at at time zone 'Asia/Kuala_Lumpur') - interval '1 month') at time zone 'Asia/Kuala_Lumpur';
  select coalesce(sum(net_sen) filter (where created_at >= mprev and created_at < m0), 0),
         coalesce(sum(net_sen) filter (where created_at >= m0 and created_at < m1), 0)
    into last_sen, this_sen
    from seller_earnings where seller_id = p_seller and status <> 'cancelled' and not is_adjustment;
  intro_end := coalesce(s.approved_at, p_at) + make_interval(days => st.intro_days);
  select jsonb_agg(x order by (x->>'min_sen')::int) into t from jsonb_array_elements(st.tiers) x;
  if st.intro_pct > 0 and p_at < intro_end then
    return jsonb_build_object('pct', st.intro_pct, 'kind', 'intro', 'intro_until', intro_end, 'this_month_sen', this_sen, 'tiers', t);
  end if;
  for i in 0 .. jsonb_array_length(t) - 1 loop
    if last_sen >= (t->i->>'min_sen')::int then tier := i; end if;
    if this_sen >= (t->i->>'min_sen')::int then ntier := i; end if;
  end loop;
  return jsonb_build_object('pct', (t->tier->>'pct')::int, 'kind', 'tier', 'tier', tier, 'last_month_sen', last_sen, 'this_month_sen', this_sen,
    'next_month_pct', (t->ntier->>'pct')::int, 'next_tier', t->(ntier + 1), 'tiers', t, 'intro_until', case when st.intro_pct > 0 then intro_end end);
end $$;

create or replace function public.seller_commission_pct(p_seller uuid, p_at timestamptz default now()) returns int
language sql stable security definer set search_path = public as $$ select (public.seller_rate_info(p_seller, p_at)->>'pct')::int; $$;

-- ---------------------------------------------------------------------
-- 5. Pecahan wang setiap item pesanan (dikongsi oleh hak seller & komisen affiliate)
--    Diskaun pesanan diagih ikut nilai item; item terakhir ambil baki supaya jumlah tepat.
-- ---------------------------------------------------------------------
drop function if exists public.order_split(uuid);
create or replace function public.order_split(p_order uuid)
returns table (product_id uuid, title text, seller_id uuid, net_sen int, platform_pct int, platform_sen int, aff_rate int, aff_sen int, seller_sen int)
language plpgsql stable security definer set search_path = public as $$
declare
  o orders; st seller_settings; store_rate int; aff_ok boolean;
  sub int; left_sen int; n int; i int := 0; r record; net int; rate int;
begin
  select * into o from orders where id = p_order;            -- ⚠ nama lajur pesanan
  select * into st from seller_settings where id = 1;
  select rate_pct into store_rate from affiliate_settings limit 1;  -- ⚠ jadual tetapan affiliate
  aff_ok := o.referral_type = 'affiliate' and not coalesce(o.self_referral, false) and o.affiliate_id is not null
            and exists (select 1 from affiliates a where a.id = o.affiliate_id and a.status = 'active');
  select coalesce(sum(oi.price_sen), 0), count(*) into sub, n from order_items oi where oi.order_id = p_order;
  if n = 0 then return; end if;
  left_sen := o.total_sen;
  for r in select oi.product_id as pid, oi.title as t, oi.price_sen as price, p.seller_id as sid, p.aff_open, p.aff_rate_pct
           from order_items oi left join products p on p.id = oi.product_id
           where oi.order_id = p_order order by oi.product_id loop
    i := i + 1;
    net := case when i = n then left_sen else round(r.price::numeric * o.total_sen / greatest(sub, 1))::int end;
    left_sen := left_sen - net;
    product_id := r.pid; title := r.t; seller_id := r.sid; net_sen := net;
    if r.sid is not null then
      rate := case when aff_ok and r.aff_open then r.aff_rate_pct else 0 end;
      platform_pct := seller_commission_pct(r.sid, coalesce(o.paid_at, now()));
      platform_sen := round(net * platform_pct / 100.0)::int;
      aff_rate := rate; aff_sen := round(net * rate / 100.0)::int;
      seller_sen := net - platform_sen - aff_sen;
    else
      rate := case when aff_ok then coalesce(store_rate, 0) else 0 end;
      platform_pct := 100; platform_sen := net; aff_rate := rate; aff_sen := round(net * rate / 100.0)::int; seller_sen := 0;
    end if;
    return next;
  end loop;
end $$;

-- ⚠ PENTING: dalam trigger komisen affiliate sedia ada (affiliate.sql), gantikan
--     amount_sen = round(total_sen * rate_pct / 100)
--   dengan
--     amount_sen = public.affiliate_commission_amount(new.id)
--   supaya produk seller guna kadar seller (atau 0 jika tidak dibuka kepada affiliate).
create or replace function public.affiliate_commission_amount(p_order uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(aff_sen), 0)::int from public.order_split(p_order);
$$;

-- Pecahan komisen setiap item, disimpan dalam commissions.items supaya affiliate & admin nampak kiraan:
--   [{title, seller_name, net_sen, rate_pct, amount_sen, closed}]
-- ⚠ Dalam trigger komisen yang sama, tambah juga:  items = public.affiliate_commission_items(new.id)
alter table if exists public.commissions add column if not exists items jsonb;
create or replace function public.affiliate_commission_items(p_order uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('title', x.title, 'seller_name', s.store_name, 'net_sen', x.net_sen, 'rate_pct', x.aff_rate,
    'amount_sen', x.aff_sen, 'closed', x.seller_id is not null and x.aff_rate = 0)), '[]')
  from public.order_split(p_order) x left join public.sellers s on s.id = x.seller_id;
$$;

-- ---------------------------------------------------------------------
-- 6. Trigger pesanan: dibayar → rekod hak seller; refund → batal / pelarasan
-- ---------------------------------------------------------------------
create or replace function public.seller_on_order_status() returns trigger language plpgsql security definer set search_path = public as $$
declare st seller_settings; buyer text;
begin
  select * into st from seller_settings where id = 1;
  if new.status = 'paid' and old.status is distinct from 'paid' and coalesce(new.order_type, 'shop') <> 'membership' then
    buyer := split_part(coalesce(new.full_name, ''), ' ', 1) || coalesce(' ' || nullif(left(split_part(coalesce(new.full_name, ''), ' ', 2), 1), '') || '.', '');
    insert into seller_earnings (seller_id, order_id, product_id, order_no, title, buyer, net_sen, platform_pct, platform_sen, aff_sen, aff_rate, amount_sen, mature_at, created_at)
    select s.seller_id, new.id, s.product_id, new.order_no, s.title, buyer, s.net_sen, s.platform_pct, s.platform_sen, s.aff_sen, s.aff_rate, s.seller_sen,
           coalesce(new.paid_at, now()) + make_interval(days => st.hold_days), coalesce(new.paid_at, now())
    from order_split(new.id) s where s.seller_id is not null
    on conflict do nothing;
  elsif new.status = 'refunded' and old.status = 'paid' then
    -- belum dibayar → batal; sudah dibayar → baris pelarasan negatif (ditolak dari payout seterusnya)
    update seller_earnings set status = 'cancelled', note = 'Refund' where order_id = new.id and not is_adjustment and status in ('pending','approved') and payout_id is null;
    insert into seller_earnings (seller_id, order_id, product_id, order_no, title, buyer, net_sen, platform_sen, aff_sen, aff_rate, amount_sen, status, mature_at, note, is_adjustment)
    select e.seller_id, e.order_id, e.product_id, e.order_no, e.title, e.buyer, -e.net_sen, -e.platform_sen, -e.aff_sen, e.aff_rate, -e.amount_sen, 'approved', now(), 'Pelarasan refund ' || e.order_no, true
    from seller_earnings e where e.order_id = new.id and not e.is_adjustment and (e.status = 'paid' or e.payout_id is not null)
      and not exists (select 1 from seller_earnings x where x.order_id = e.order_id and x.product_id = e.product_id and x.is_adjustment);
  end if;
  return new;
end $$;
drop trigger if exists seller_on_order_status on public.orders;
create trigger seller_on_order_status after update of status on public.orders for each row execute function public.seller_on_order_status();

create or replace function public.seller_mature() returns int language sql security definer set search_path = public as $$
  with u as (update seller_earnings set status = 'approved' where status = 'pending' and mature_at <= now() returning 1) select count(*)::int from u;
$$;
-- Jadual harian (Supabase → Database → Cron):  select cron.schedule('seller-mature', '15 16 * * *', 'select public.seller_mature()');

-- ---------------------------------------------------------------------
-- 7. Fungsi bantu
-- ---------------------------------------------------------------------
create or replace function public.seller_next_payout() returns timestamptz language sql stable set search_path = public as $$
  select (case when extract(day from (now() at time zone 'Asia/Kuala_Lumpur')) >= st.payout_day
               then date_trunc('month', now() at time zone 'Asia/Kuala_Lumpur') + interval '1 month'
               else date_trunc('month', now() at time zone 'Asia/Kuala_Lumpur') end
          + make_interval(days => st.payout_day - 1, hours => 9)) at time zone 'Asia/Kuala_Lumpur'
  from seller_settings st where st.id = 1;
$$;

create or replace function public.seller_public(s sellers) returns jsonb language sql stable as $$
  select jsonb_build_object('id', s.id, 'seller_code', s.seller_code, 'status', s.status, 'store_name', s.store_name, 'about', s.about,
    'seller_type', s.seller_type, 'full_name', s.full_name, 'id_last4', right(regexp_replace(s.id_no, '\W', '', 'g'), 4), 'ssm_no', s.ssm_no,
    'email', s.email, 'phone', s.phone, 'address', s.address, 'bank_name', s.bank_name, 'bank_account_name', s.bank_account_name,
    'bank_account_last4', right(s.bank_account_no, 4), 'bank_verified', s.bank_verified, 'suspended_reason', s.suspended_reason,
    'agreement', s.agreement - 'ip', 'created_at', s.created_at, 'approved_at', s.approved_at,
    'documents', coalesce((select jsonb_agg(d - 'path') from jsonb_array_elements(s.documents) d), '[]'), 'info_request', s.info_request,
    'store_slug', s.store_slug, 'logo_path', s.logo_path, 'banner_color', s.banner_color, 'featured', s.featured);
$$;

create or replace function public.seller_stats(p_seller uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'orders', count(distinct order_id) filter (where status <> 'cancelled' and amount_sen > 0),
    'units', count(*) filter (where status <> 'cancelled' and amount_sen > 0),
    'gross_sen', coalesce(sum(net_sen) filter (where status <> 'cancelled'), 0),
    'platform_sen', coalesce(sum(platform_sen) filter (where status <> 'cancelled'), 0),
    'aff_sen', coalesce(sum(aff_sen) filter (where status <> 'cancelled'), 0),
    'pending_sen', coalesce(sum(amount_sen) filter (where status = 'pending'), 0),
    'approved_sen', coalesce(sum(amount_sen) filter (where status = 'approved' and payout_id is null), 0),
    'paid_sen', coalesce(sum(amount_sen) filter (where status = 'paid'), 0),
    'own_orders', (select count(distinct e.order_id) from seller_earnings e join orders o on o.id = e.order_id
                   where e.seller_id = p_seller and e.status <> 'cancelled' and e.amount_sen > 0 and o.referral_type = 'seller' and o.referral_seller_id = p_seller),
    'own_units', (select count(*) from seller_earnings e join orders o on o.id = e.order_id
                   where e.seller_id = p_seller and e.status <> 'cancelled' and e.amount_sen > 0 and o.referral_type = 'seller' and o.referral_seller_id = p_seller),
    'own_sen', (select coalesce(sum(e.amount_sen), 0) from seller_earnings e join orders o on o.id = e.order_id
                   where e.seller_id = p_seller and e.status <> 'cancelled' and e.amount_sen > 0 and o.referral_type = 'seller' and o.referral_seller_id = p_seller),
    'products_live', (select count(*) from products where seller_id = p_seller and active and review_status = 'approved'),
    'products_review', (select count(*) from products where seller_id = p_seller and review_status = 'pending'))
  from seller_earnings where seller_id = p_seller;
$$;

create or replace function public.seller_settings_json() returns jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(st) || jsonb_build_object('next_payout', seller_next_payout(), 'aff_store_rate', (select rate_pct from affiliate_settings limit 1))
  from seller_settings st where id = 1;
$$;

create or replace function public.seller_docs_clean(p_docs jsonb, p_uid uuid) returns jsonb language plpgsql stable as $$
declare d jsonb; out jsonb := '[]';
begin
  for d in select * from jsonb_array_elements(coalesce(p_docs, '[]')) loop
    if coalesce(d->>'path', '') not like 'sellers/' || p_uid || '/docs/%' then raise exception 'Laluan dokumen tidak sah.'; end if;
    out := out || jsonb_build_object('type', case when d->>'type' in ('ic','bank','ssm') then d->>'type' else 'other' end,
      'label', case d->>'type' when 'ic' then 'Kad pengenalan / pasport' when 'bank' then 'Penyata bank (header)' when 'ssm' then 'Pendaftaran SSM' else 'Dokumen tambahan' end,
      'path', d->>'path', 'name', left(coalesce(d->>'name', 'fail'), 120), 'uploaded_at', now());
  end loop;
  return out;
end $$;

create or replace function public.slugify(t text) returns text language sql immutable as $$
  select trim(both '-' from left(regexp_replace(lower(t), '[^a-z0-9]+', '-', 'g'), 70));
$$;

-- ---------------------------------------------------------------------
-- 8. RPC seller (nama argumen sama dengan seller.js)
-- ---------------------------------------------------------------------
create or replace function public.seller_dashboard() returns jsonb language plpgsql security definer set search_path = public as $$
declare s sellers; p profiles;
begin
  if auth.uid() is null then raise exception 'Sila log masuk dahulu.'; end if;
  perform seller_mature();
  select * into s from sellers where user_id = auth.uid();
  if not found then
    select * into p from profiles where id = auth.uid();
    return jsonb_build_object('settings', seller_settings_json(), 'seller', null,
      'profile', jsonb_build_object('full_name', p.full_name, 'phone', p.phone, 'email', p.email));
  end if;
  return jsonb_build_object('settings', seller_settings_json(), 'seller', seller_public(s), 'stats', seller_stats(s.id),
    'rename', jsonb_build_object('request', s.rename_request, 'history', s.name_history, 'days', 90,
      'next_at', (select case when (h->>'at')::timestamptz + interval '90 days' > now() then (h->>'at')::timestamptz + interval '90 days' end
                  from jsonb_array_elements(s.name_history) h order by (h->>'at')::timestamptz desc limit 1)),
    'rate', case when s.status = 'active' then seller_rate_info(s.id) end,
    'products', coalesce((select jsonb_agg(to_jsonb(x) - 'file_path' order by x.created_at desc) from products x where x.seller_id = s.id), '[]'),
    'earnings', coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc) from seller_earnings e where e.seller_id = s.id), '[]'),
    'payouts', coalesce((select jsonb_agg(to_jsonb(y) - 'bank_account_no' order by y.created_at desc) from seller_payouts y where y.seller_id = s.id), '[]'));
end $$;

drop function if exists public.seller_apply(text,text,text,text,text,text,text,text,text,boolean[],text,text,text);
create or replace function public.seller_apply(
  store_name text, seller_type text, full_name text, id_no text, phone text, address text,
  bank_name text, bank_account_name text, bank_account_no text, declarations boolean[], signature text,
  about text default null, ssm_no text default null, documents jsonb default '[]')
returns jsonb language plpgsql security definer set search_path = public as $$
#variable_conflict use_variable
declare st seller_settings; acct text; hdr json; docs jsonb;
begin
  if auth.uid() is null then raise exception 'Sila log masuk dahulu.'; end if;
  if exists (select 1 from sellers s where s.user_id = auth.uid()) then raise exception 'Anda sudah mempunyai permohonan seller.'; end if;
  select * into st from seller_settings where id = 1;
  if coalesce(trim(store_name), '') = '' or coalesce(trim(full_name), '') = '' or coalesce(trim(id_no), '') = '' or coalesce(trim(phone), '') = ''
     or coalesce(trim(address), '') = '' or coalesce(bank_name, '') = '' or coalesce(trim(bank_account_name), '') = '' then
    raise exception 'Sila lengkapkan semua maklumat wajib.'; end if;
  if seller_type not in ('Individu','Pemilik tunggal (SSM)','Perkongsian (SSM)','Syarikat (Sdn. Bhd.)') then raise exception 'Jenis seller tidak sah.'; end if;
  if seller_type <> 'Individu' and coalesce(trim(ssm_no), '') = '' then raise exception 'No. pendaftaran SSM wajib untuk perniagaan berdaftar.'; end if;
  if exists (select 1 from sellers s where lower(s.store_name) = lower(trim(store_name))) then raise exception 'Nama kedai ini sudah digunakan. Pilih nama lain.'; end if;
  if coalesce(array_length(declarations, 1), 0) <> 8 or false = any(declarations) then raise exception 'Sila tanda semua 8 pengakuan.'; end if;
  if lower(regexp_replace(trim(signature), '\s+', ' ', 'g')) <> lower(regexp_replace(trim(full_name), '\s+', ' ', 'g')) then
    raise exception 'Tandatangan mesti sama dengan nama penuh anda.'; end if;
  acct := regexp_replace(bank_account_no, '\D', '', 'g');
  if length(acct) < 8 then raise exception 'Nombor akaun bank tidak lengkap.'; end if;
  docs := seller_docs_clean(documents, auth.uid());
  if not docs @> '[{"type":"ic"}]' then raise exception 'Sila muat naik salinan IC / pasport.'; end if;
  if not docs @> '[{"type":"bank"}]' then raise exception 'Sila muat naik penyata bank (bahagian atas yang menunjukkan nama & no. akaun).'; end if;
  if seller_type <> 'Individu' and not docs @> '[{"type":"ssm"}]' then raise exception 'Sila muat naik dokumen pendaftaran SSM.'; end if;
  hdr := nullif(current_setting('request.headers', true), '')::json;
  insert into sellers (user_id, store_name, about, seller_type, full_name, id_no, ssm_no, email, phone, address, bank_name, bank_account_name, bank_account_no, documents, agreement)
  values (auth.uid(), trim(store_name), nullif(trim(about), ''), seller_type, trim(full_name), trim(id_no), nullif(trim(ssm_no), ''),
    (select email from auth.users where id = auth.uid()), trim(phone), trim(address), bank_name, trim(bank_account_name), acct, docs,
    jsonb_build_object('version', st.agreement_version, 'hash', st.agreement_sha256, 'signature', trim(signature), 'signed_at', now(),
      'declarations', 8, 'ip', split_part(coalesce(hdr->>'x-forwarded-for', ''), ',', 1), 'device', left(coalesce(hdr->>'user-agent', ''), 200)));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.seller_check_aff(p_open boolean, p_rate int) returns int language plpgsql stable set search_path = public as $$
declare st seller_settings;
begin
  if not coalesce(p_open, false) then return 0; end if;
  select * into st from seller_settings where id = 1;
  if p_rate is null or p_rate < st.aff_min_pct or p_rate > st.aff_max_pct then
    raise exception '%', format('Komisen affiliate mesti antara %s%% hingga %s%%.', st.aff_min_pct, st.aff_max_pct); end if;
  return p_rate;
end $$;

drop function if exists public.seller_save_product(text, text, text, text, int, boolean, int, uuid, text, text, text, text, text, text, text);
drop function if exists public.seller_save_product(text, text, text, text, int, boolean, int, uuid, text, text, text, text, text, text, text, int, timestamptz, boolean);
create or replace function public.seller_save_product(
  title text, description text, kind text, category text, price_sen int, aff_open boolean, aff_rate_pct int,
  id uuid default null, app_url text default null, icon text default 'worksheet', color text default '#9b7bff', licence_note text default null,
  file_path text default null, file_name text default null, image_path text default null,
  sale_price_sen int default null, sale_ends_at timestamptz default null, remove_image boolean default false,
  levels text[] default '{}', subject text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
#variable_conflict use_variable
declare s sellers; ex products; base text; sl text; n int := 2; rate int; v_lv text[]; v_subj text;
  v_app text; v_file text; v_fname text; v_img text; v_end timestamptz; changed boolean;
begin
  select * into s from sellers where user_id = auth.uid();
  if not found or s.status <> 'active' then raise exception 'Akaun seller anda belum aktif.'; end if;
  if id is not null then
    select * into ex from products p where p.id = seller_save_product.id and p.seller_id = s.id;
    if not found then raise exception 'Produk tidak ditemui.'; end if;
  end if;
  if length(trim(title)) < 4 then raise exception 'Nama produk terlalu pendek.'; end if;
  if length(trim(description)) < 20 then raise exception 'Penerangan sekurang-kurangnya 20 aksara.'; end if;
  if price_sen is null or price_sen < 100 then raise exception 'Harga minimum RM1.00.'; end if;
  if sale_price_sen is not null and (sale_price_sen < 100 or sale_price_sen >= price_sen) then
    raise exception 'Harga promosi mesti sekurang-kurangnya RM1.00 dan lebih rendah daripada harga asal.'; end if;
  v_end := case when sale_price_sen is not null then sale_ends_at end;
  if v_end is not null and v_end <= now() then raise exception 'Tarikh tamat promosi sudah lepas.'; end if;
  if kind not in ('download','license') then raise exception 'Jenis produk tidak sah.'; end if;
  if category not in ('Game','Pendidikan','E-book','Template','Pakej Bundle') then raise exception 'Kategori tidak sah.'; end if;
  if kind = 'download' and coalesce(file_path, ex.file_path) is null then raise exception 'Sila muat naik fail produk.'; end if;
  if kind = 'license' and coalesce(app_url, '') !~ '^https://' then raise exception 'Pautan app / kursus mesti bermula dengan https://'; end if;
  -- fail mesti dalam folder seller sendiri
  if file_path is not null and file_path not like 'sellers/' || auth.uid() || '/%' then raise exception 'Laluan fail tidak sah.'; end if;
  if image_path is not null and image_path not like 'sellers/' || auth.uid() || '/%' then raise exception 'Laluan gambar tidak sah.'; end if;
  select coalesce(array_agg(distinct x), '{}') into v_lv from unnest(coalesce(levels, '{}')) x;
  if not v_lv <@ array['prasekolah','rendah','menengah','prau','dewasa']::text[] then raise exception 'Tahap tidak sah.'; end if;
  if category = 'Pendidikan' and cardinality(v_lv) = 0 then raise exception 'Pilih sekurang-kurangnya satu Tahap untuk produk Pendidikan.'; end if;
  v_subj := nullif(left(trim(coalesce(subject, '')), 60), '');
  rate := seller_check_aff(aff_open, aff_rate_pct);
  v_app := case when kind = 'license' then app_url end;
  v_file := coalesce(file_path, ex.file_path); v_fname := case when file_path is not null then file_name else ex.file_name end;
  v_img := case when coalesce(remove_image, false) then null else coalesce(image_path, ex.image_path) end;

  if ex.id is null then
    base := coalesce(nullif(slugify(title), ''), 'produk'); sl := base;
    while exists (select 1 from products p where p.slug = sl) loop sl := base || '-' || n; n := n + 1; end loop;
    insert into products (title, slug, description, category, levels, subject, kind, price_sen, sale_price_sen, sale_ends_at, icon, color, app_url, licence_note, aff_open, aff_rate_pct,
      file_path, file_name, image_path, seller_id, seller_name, review_status, active, featured, sort)
    values (trim(title), sl, trim(description), category, v_lv, v_subj, kind, price_sen, sale_price_sen, v_end, icon, color, v_app, nullif(trim(licence_note), ''),
      coalesce(aff_open, false), rate, v_file, v_fname, v_img, s.id, s.store_name, 'pending', false, false, 50);
    return jsonb_build_object('ok', true, 'id', (select p.id from products p where p.slug = sl), 'message', 'Produk dihantar untuk semakan admin.');
  end if;

  -- Perubahan kandungan (nama, penerangan, jenis, kategori, pautan, fail, gambar) perlu disemak semula.
  -- Harga, promosi, ikon, warna, terma lesen dan affiliate dikemas kini terus.
  changed := trim(title) is distinct from ex.title or trim(description) is distinct from ex.description or kind is distinct from ex.kind
    or category is distinct from ex.category or v_app is distinct from ex.app_url or v_file is distinct from ex.file_path or v_img is distinct from ex.image_path;

  update products p set levels = v_lv, subject = v_subj,
    price_sen = seller_save_product.price_sen, sale_price_sen = seller_save_product.sale_price_sen, sale_ends_at = v_end,
    icon = seller_save_product.icon, color = seller_save_product.color, licence_note = nullif(trim(seller_save_product.licence_note), ''),
    aff_open = coalesce(seller_save_product.aff_open, false), aff_rate_pct = rate
  where p.id = ex.id;
  if not changed then
    return jsonb_build_object('ok', true, 'live', true, 'id', ex.id, 'message',
      case when ex.review_status = 'approved' then 'Perubahan disimpan dan terus dikemas kini di kedai.' else 'Perubahan disimpan.' end);
  end if;

  base := coalesce(nullif(slugify(title), ''), 'produk'); sl := base;
  while exists (select 1 from products p where p.slug = sl and p.id <> ex.id) loop sl := base || '-' || n; n := n + 1; end loop;
  update products p set title = trim(seller_save_product.title), slug = sl, description = trim(seller_save_product.description),
    category = seller_save_product.category, kind = seller_save_product.kind, app_url = v_app, file_path = v_file, file_name = v_fname, image_path = v_img,
    active = false, review_status = 'pending', review_note = null
  where p.id = ex.id;
  return jsonb_build_object('ok', true, 'id', ex.id, 'message', 'Perubahan kandungan dihantar untuk semakan. Produk disembunyikan sementara sehingga diluluskan.');
end $$;

create or replace function public.seller_set_affiliate(p_id uuid, p_open boolean, p_rate int) returns jsonb language plpgsql security definer set search_path = public as $$
declare s sellers; rate int;
begin
  select * into s from sellers where user_id = auth.uid() and status = 'active';
  if not found then raise exception 'Akaun seller anda belum aktif.'; end if;
  rate := seller_check_aff(p_open, p_rate);
  update products set aff_open = coalesce(p_open, false), aff_rate_pct = rate where id = p_id and seller_id = s.id;
  if not found then raise exception 'Produk tidak ditemui.'; end if;
  return jsonb_build_object('ok', true, 'message', case when p_open then 'Produk dibuka kepada affiliate (' || rate || '%). Terpakai untuk pesanan baharu.' else 'Produk ditutup daripada program affiliate.' end);
end $$;

create or replace function public.seller_toggle_product(p_id uuid, p_active boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare s sellers;
begin
  select * into s from sellers where user_id = auth.uid() and status = 'active';
  if not found then raise exception 'Akaun seller anda belum aktif.'; end if;
  update products set active = p_active where id = p_id and seller_id = s.id and review_status = 'approved';
  if not found then raise exception 'Produk belum diluluskan admin.'; end if;
  return jsonb_build_object('ok', true, 'message', case when p_active then 'Produk dipaparkan di kedai.' else 'Produk disembunyikan.' end);
end $$;

create or replace function public.seller_add_documents(documents jsonb, note text default null) returns jsonb language plpgsql security definer set search_path = public as $$
#variable_conflict use_variable
declare docs jsonb;
begin
  docs := seller_docs_clean(documents, auth.uid());
  if jsonb_array_length(docs) = 0 then raise exception 'Pilih sekurang-kurangnya satu fail.'; end if;
  update sellers s set documents = s.documents || docs,
    info_request = case when s.info_request is null then null else s.info_request || jsonb_build_object('responded_at', now(), 'reply', nullif(trim(note), '')) end
  where s.user_id = auth.uid();
  if not found then raise exception 'Akaun seller tidak ditemui.'; end if;
  return jsonb_build_object('ok', true, 'message', 'Dokumen dihantar. Admin akan menyemak semula permohonan anda.');
end $$;

create or replace function public.seller_update_bank(bank_name text, bank_account_name text, bank_account_no text) returns jsonb language plpgsql security definer set search_path = public as $$
#variable_conflict use_variable
declare acct text := regexp_replace(bank_account_no, '\D', '', 'g');
begin
  if length(acct) < 8 then raise exception 'Nombor akaun bank tidak lengkap.'; end if;
  update sellers s set bank_name = seller_update_bank.bank_name, bank_account_name = trim(seller_update_bank.bank_account_name), bank_account_no = acct, bank_verified = false, bank_updated_at = now()
  where s.user_id = auth.uid();
  if not found then raise exception 'Akaun seller tidak ditemui.'; end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------
-- 9. RPC admin (nama argumen sama dengan admin-seller.js)
-- ---------------------------------------------------------------------
create or replace function public.iq_need_admin() returns void language plpgsql stable security definer set search_path = public as $$
begin if not iq_is_admin() then raise exception 'Akses admin sahaja.'; end if; end $$;

create or replace function public.admin_sellers() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform iq_need_admin(); perform seller_mature();
  -- admin nampak semua: no. IC & akaun penuh, laluan dokumen, IP perjanjian
  return coalesce((select jsonb_agg(seller_public(s) || seller_stats(s.id) || jsonb_build_object('id_no', s.id_no, 'bank_account_no', s.bank_account_no,
    'documents', s.documents, 'agreement', s.agreement, 'rate', case when s.status = 'active' then seller_rate_info(s.id) end) order by (s.status = 'pending') desc, s.created_at desc) from sellers s), '[]');
end $$;

create or replace function public.admin_seller_action(p_id uuid, p_action text, p_reason text default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare s sellers; d text; c text; msg text; new_slug text; base_slug text; n int;
begin
  perform iq_need_admin();
  select * into s from sellers where id = p_id for update;
  if not found then raise exception 'Seller tidak ditemui.'; end if;
  if p_action = 'approve' then
    if s.status <> 'pending' then raise exception 'Hanya permohonan pending boleh diluluskan.'; end if;
    d := regexp_replace(s.phone, '\D', '', 'g'); if length(d) < 6 then d := lpad(d, 6, '0'); end if;
    c := 'SL' || right(d, 4);
    if exists (select 1 from sellers where seller_code = c) then c := 'SL' || right(d, 5); end if;
    if exists (select 1 from sellers where seller_code = c) then c := 'SL' || right(d, 4) || upper(substr(md5(random()::text), 1, 2)); end if;
    update sellers set status = 'active', seller_code = c, approved_at = now(), info_request = null,
      store_slug = coalesce(store_slug, (select case when exists (select 1 from sellers x where x.store_slug = b.sg) then b.sg || '-' || lower(substr(md5(random()::text), 1, 4)) else b.sg end
                                         from (select coalesce(nullif(left(slugify(s.store_name), 40), ''), 'kedai') sg) b))
    where id = s.id;
    msg := 'Seller diluluskan. ID ' || c || ' — seller kini boleh muat naik produk.';
  elsif p_action = 'reject' then update sellers set status = 'rejected' where id = s.id; msg := 'Permohonan seller ditolak.';
  elsif p_action = 'suspend' then
    update sellers set status = 'suspended', suspended_reason = p_reason where id = s.id;
    update products set active = false where seller_id = s.id;
    msg := 'Seller digantung. Semua produknya disembunyikan dan baki ditahan.';
  elsif p_action = 'reactivate' then update sellers set status = 'active', suspended_reason = null where id = s.id; msg := 'Seller diaktifkan semula.';
  elsif p_action = 'verify_bank' then update sellers set bank_verified = true where id = s.id; msg := 'Akaun bank seller disahkan.';
  elsif p_action = 'feature' then update sellers set featured = true where id = s.id; msg := 'Lencana Seller Pilihan diberi kepada ' || s.store_name || '.';
  elsif p_action = 'unfeature' then update sellers set featured = false where id = s.id; msg := 'Lencana Seller Pilihan ditarik balik.';
  elsif p_action = 'approve_rename' then
    if s.rename_request is null or s.rename_request->>'status' <> 'pending' then raise exception 'Tiada permohonan tukar nama.'; end if;
    if exists (select 1 from sellers x where x.id <> s.id and lower(x.store_name) = lower(s.rename_request->>'name')) then raise exception 'Nama ini sudah digunakan oleh seller lain.'; end if;
    new_slug := coalesce(nullif(left(trim(both '-' from regexp_replace(lower(s.rename_request->>'name'), '[^a-z0-9]+', '-', 'g')), 40), ''), 'kedai');
    base_slug := new_slug; n := 2;
    while exists (select 1 from sellers x where x.id <> s.id and (x.store_slug = new_slug or new_slug = any(x.old_slugs))) loop new_slug := base_slug || '-' || n; n := n + 1; end loop;
    update sellers set store_name = s.rename_request->>'name', store_slug = new_slug,
      old_slugs = case when s.store_slug is not null and s.store_slug <> new_slug and not (s.store_slug = any(s.old_slugs)) then s.old_slugs || s.store_slug else s.old_slugs end,
      name_history = s.name_history || jsonb_build_array(jsonb_build_object('from', s.store_name, 'to', s.rename_request->>'name', 'at', now(), 'old_slug', s.store_slug, 'reason', s.rename_request->>'reason')),
      documents = case when s.rename_request->>'doc_path' is not null then s.documents || jsonb_build_array(jsonb_build_object('type', 'ssm', 'label', 'SSM — nama baru',
        'path', s.rename_request->>'doc_path', 'name', coalesce(s.rename_request->>'doc_name', 'ssm-nama-baru'), 'uploaded_at', s.rename_request->>'requested_at')) else s.documents end,
      rename_request = s.rename_request || jsonb_build_object('status', 'approved', 'decided_at', now())
    where id = s.id;
    update products set seller_name = s.rename_request->>'name' where seller_id = s.id;
    msg := 'Nama kedai ditukar kepada ' || (s.rename_request->>'name') || '. Pautan lama /' || coalesce(s.store_slug, '') || ' akan terus membuka kedai ini.';
  elsif p_action = 'reject_rename' then
    if s.rename_request is null or s.rename_request->>'status' <> 'pending' then raise exception 'Tiada permohonan tukar nama.'; end if;
    if coalesce(trim(p_reason), '') = '' then raise exception 'Tulis sebab permohonan ditolak.'; end if;
    update sellers set rename_request = s.rename_request || jsonb_build_object('status', 'rejected', 'note', trim(p_reason), 'decided_at', now()) where id = s.id;
    msg := 'Permohonan tukar nama ditolak. Seller akan nampak sebabnya.';
  elsif p_action = 'request_info' then
    if coalesce(trim(p_reason), '') = '' then raise exception 'Tulis maklumat / dokumen yang diperlukan.'; end if;
    update sellers set info_request = jsonb_build_object('note', trim(p_reason), 'at', now(), 'responded_at', null, 'reply', null) where id = s.id;
    msg := 'Permintaan dihantar kepada seller. Ia dipaparkan di halaman seller.';
  else raise exception 'Tindakan tidak dikenali.'; end if;
  return jsonb_build_object('ok', true, 'message', msg);
end $$;

create or replace function public.admin_seller_products() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform iq_need_admin();
  return coalesce((select jsonb_agg(to_jsonb(p) || jsonb_build_object('seller_status', s.status, 'seller_code', s.seller_code)
    order by (p.review_status = 'pending') desc, p.created_at desc) from products p join sellers s on s.id = p.seller_id), '[]');
end $$;

create or replace function public.admin_product_review(p_id uuid, p_action text, p_note text default null) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform iq_need_admin();
  if not exists (select 1 from products where id = p_id and seller_id is not null) then raise exception 'Produk tidak ditemui.'; end if;
  if p_action = 'approve' then update products set review_status = 'approved', review_note = null, active = true where id = p_id;
  elsif p_action = 'changes' then
    if coalesce(trim(p_note), '') = '' then raise exception 'Tulis apa yang perlu dibetulkan.'; end if;
    update products set review_status = 'changes', review_note = trim(p_note), active = false where id = p_id;
  elsif p_action = 'reject' then update products set review_status = 'rejected', review_note = nullif(trim(p_note), ''), active = false where id = p_id;
  elsif p_action = 'hide' then update products set active = false where id = p_id;
  else raise exception 'Tindakan tidak dikenali.'; end if;
  return jsonb_build_object('ok', true, 'message', case p_action when 'approve' then 'Produk diluluskan dan dipaparkan di kedai.' when 'changes' then 'Seller diminta membuat pembetulan.'
    when 'reject' then 'Produk ditolak.' else 'Produk disembunyikan.' end);
end $$;

create or replace function public.admin_seller_earnings() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform iq_need_admin(); perform seller_mature();
  return coalesce((select jsonb_agg(to_jsonb(e) || jsonb_build_object('store_name', s.store_name, 'seller_code', s.seller_code,
      'buyer_name', o.full_name, 'buyer_email', o.email, 'buyer_phone', to_jsonb(o)->>'phone') order by e.created_at desc)
    from seller_earnings e join sellers s on s.id = e.seller_id left join orders o on o.id = e.order_id), '[]');
end $$;

create or replace function public.admin_seller_mature() returns jsonb language plpgsql security definer set search_path = public as $$
begin perform iq_need_admin(); return jsonb_build_object('approved', seller_mature()); end $$;

create or replace function public.admin_seller_payout_preview() returns jsonb language plpgsql security definer set search_path = public as $$
declare st seller_settings;
begin
  perform iq_need_admin(); perform seller_mature();
  select * into st from seller_settings where id = 1;
  return jsonb_build_object('next_payout', seller_next_payout(), 'min_payout_sen', st.min_payout_sen, 'rows', coalesce((
    select jsonb_agg(jsonb_build_object('code', s.seller_code, 'name', s.store_name, 'amount_sen', t.total,
      'ready', s.status = 'active' and s.bank_verified and t.total >= st.min_payout_sen,
      'reason', case when s.status <> 'active' then 'Akaun tidak aktif' when not s.bank_verified then 'Bank belum disahkan'
                     when t.total < st.min_payout_sen then 'Di bawah minimum' end))
    from sellers s join (select seller_id, sum(amount_sen)::int total from seller_earnings where status = 'approved' and payout_id is null group by seller_id) t on t.seller_id = s.id
    where t.total > 0), '[]'));
end $$;

create or replace function public.admin_run_seller_payout() returns jsonb language plpgsql security definer set search_path = public as $$
declare st seller_settings; r record; pid uuid; paid jsonb := '[]'; skipped jsonb := '[]';
begin
  perform iq_need_admin(); perform seller_mature();
  select * into st from seller_settings where id = 1;
  for r in select s.*, t.total, t.cnt from sellers s
           join (select seller_id, sum(amount_sen)::int total, count(*)::int cnt from seller_earnings where status = 'approved' and payout_id is null group by seller_id) t on t.seller_id = s.id
           where t.total > 0 loop
    if r.status <> 'active' or not r.bank_verified or r.total < st.min_payout_sen then
      skipped := skipped || jsonb_build_object('code', r.seller_code, 'name', r.store_name, 'amount_sen', r.total,
        'reason', case when r.status <> 'active' then 'Akaun tidak aktif' when not r.bank_verified then 'Akaun bank belum disahkan' else 'Baki di bawah minimum' end);
      continue;
    end if;
    insert into seller_payouts (seller_id, amount_sen, ref, period, bank_name, bank_account_name, bank_account_no, bank_last4, earning_count)
    values (r.id, r.total, 'SP-' || to_char(now() at time zone 'Asia/Kuala_Lumpur', 'YYMMDD') || '-' || upper(substr(md5(random()::text), 1, 5)),
            to_char(now() at time zone 'Asia/Kuala_Lumpur', 'YYYY-MM'), r.bank_name, r.bank_account_name, r.bank_account_no, right(r.bank_account_no, 4), r.cnt)
    returning id into pid;
    update seller_earnings set payout_id = pid where seller_id = r.id and status = 'approved' and payout_id is null;
    paid := paid || jsonb_build_object('code', r.seller_code, 'name', r.store_name, 'amount_sen', r.total);
  end loop;
  return jsonb_build_object('paid', paid, 'skipped', skipped);
end $$;

create or replace function public.admin_seller_payouts() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform iq_need_admin();
  return coalesce((select jsonb_agg(to_jsonb(p) || jsonb_build_object('code', s.seller_code, 'name', s.store_name, 'email', s.email)
    || jsonb_build_object('bank_account_no', case when p.status = 'pending' then p.bank_account_no end) order by p.created_at desc)
    from seller_payouts p join sellers s on s.id = p.seller_id), '[]');
end $$;

create or replace function public.admin_seller_payout_mark(p_id uuid, p_status text, p_ref text default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare p seller_payouts;
begin
  perform iq_need_admin();
  select * into p from seller_payouts where id = p_id for update;
  if not found then raise exception 'Payout tidak ditemui.'; end if;
  if p.status <> 'pending' then raise exception 'Payout ini sudah diproses.'; end if;
  if p_status = 'paid' then
    update seller_payouts set status = 'paid', paid_at = now(), ref = coalesce(nullif(trim(p_ref), ''), ref) where id = p_id;
    update seller_earnings set status = 'paid' where payout_id = p_id;
    return jsonb_build_object('ok', true, 'message', 'Payout seller ditanda dibayar.');
  end if;
  update seller_payouts set status = 'failed' where id = p_id;
  update seller_earnings set payout_id = null where payout_id = p_id;
  return jsonb_build_object('ok', true, 'message', 'Payout ditanda gagal. Baki kembali untuk payout seterusnya.');
end $$;

create or replace function public.admin_seller_settings(p_settings jsonb default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare st seller_settings;
begin
  perform iq_need_admin();
  if p_settings is not null then
    if p_settings ? 'tiers' then
      if jsonb_array_length(p_settings->'tiers') = 0 or (p_settings->'tiers'->0->>'min_sen')::int <> 0 then raise exception 'Tingkat pertama mesti bermula RM0.'; end if;
      if exists (select 1 from jsonb_array_elements(p_settings->'tiers') x where (x->>'pct')::int not between 1 and 90) then raise exception 'Kadar tingkat mesti 1%% hingga 90%%.'; end if;
      update seller_settings set tiers = p_settings->'tiers', commission_pct = (p_settings->'tiers'->0->>'pct')::int,
        intro_pct = coalesce((p_settings->>'intro_pct')::int, intro_pct), intro_days = coalesce((p_settings->>'intro_days')::int, intro_days) where id = 1;
    select * into st from seller_settings where id = 1;
    if st.intro_pct > 0 and st.intro_pct > coalesce((st.tiers->0->>'pct')::int, st.commission_pct) then
      raise exception '%', format('Kadar pengenalan tidak boleh lebih tinggi daripada kadar asas %s%% (ikut Perjanjian Seller).', coalesce((st.tiers->0->>'pct')::int, st.commission_pct));
    end if;
    if st.intro_days not between 0 and 365 then raise exception 'Tempoh pengenalan mesti 0 hingga 365 hari.'; end if;
    end if;
    if p_settings ? 'platform' then
      if coalesce(p_settings->'platform'->>'email', '') <> '' and (p_settings->'platform'->>'email') !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
        raise exception 'E-mel rasmi tidak sah.'; end if;
      update seller_settings set platform = (select coalesce(jsonb_object_agg(k, left(trim(p_settings->'platform'->>k), 200)), '{}')
        from unnest(array['legal_name','ssm_no','address','email','domain']) k where p_settings->'platform' ? k) where id = 1;
    end if;
    update seller_settings set
      hold_days = (p_settings->>'hold_days')::int,
      min_payout_sen = (p_settings->>'min_payout_sen')::int, payout_day = (p_settings->>'payout_day')::int,
      aff_min_pct = (p_settings->>'aff_min_pct')::int, aff_max_pct = (p_settings->>'aff_max_pct')::int
    where id = 1;
  end if;
  return seller_settings_json();
end $$;

-- ---------------------------------------------------------------------
-- 9b. Affiliate: produk untuk ditambah ke akses (produk kedai baharu selepas bayaran keahlian + produk seller)
--     ⚠ Andaian lajur affiliates: user_id, status, membership_expires_at, access_cutoff (sama seperti demo).
-- ---------------------------------------------------------------------
create or replace function public.affiliate_addon_products() returns jsonb language plpgsql security definer set search_path = public as $$
declare a affiliates; is_active boolean; owned uuid[];
begin
  if auth.uid() is null then raise exception 'Sila log masuk dahulu.'; end if;
  select * into a from affiliates where user_id = auth.uid();
  if not found or a.status <> 'active' then return jsonb_build_object('is_affiliate', false); end if;
  is_active := a.membership_expires_at is not null and a.membership_expires_at > now();
  select coalesce(array_agg(distinct x), '{}') into owned from (
    select oi.product_id x from orders o join order_items oi on oi.order_id = o.id
      where o.user_id = auth.uid() and o.status = 'paid' and coalesce(o.order_type, 'shop') <> 'membership'
    union select bi.product_id from orders o join order_items oi on oi.order_id = o.id join bundle_items bi on bi.bundle_id = oi.product_id
      where o.user_id = auth.uid() and o.status = 'paid') t;
  return jsonb_build_object('is_affiliate', true, 'active', is_active, 'access_cutoff', a.access_cutoff, 'expires_at', a.membership_expires_at,
    'access_count', case when is_active then (select count(*) from products p where p.active and p.kind <> 'bundle' and p.seller_id is null and p.created_at <= a.access_cutoff) else 0 end,
    'products', coalesce((select jsonb_agg((to_jsonb(p) - 'file_path') || jsonb_build_object('reason', case when p.seller_id is null then 'new' else 'seller' end)
        order by (p.seller_id is not null), p.created_at desc)
      from products p
      where p.active and p.kind <> 'bundle' and not (p.id = any(owned))
        and not (is_active and p.seller_id is null and p.created_at <= a.access_cutoff)), '[]'));
end $$;

-- ---------------------------------------------------------------------
-- 9c. Diskaun ahli affiliate (default 10%) — untuk affiliate aktif dengan keahlian aktif.
--     Tidak digabung dengan kod diskaun: fungsi quote / create-order guna yang lebih besar.
-- ---------------------------------------------------------------------
alter table if exists public.affiliate_settings add column if not exists member_discount_pct int not null default 10 check (member_discount_pct between 0 and 50);
alter table if exists public.orders add column if not exists member_discount_sen int not null default 0;

create or replace function public.member_discount_sen(p_user uuid, p_subtotal_sen int) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((
    select round(p_subtotal_sen * st.member_discount_pct / 100.0)::int
    from affiliates a, affiliate_settings st
    where a.user_id = p_user and a.status = 'active'
      and a.membership_expires_at > now() and st.member_discount_pct > 0
    limit 1), 0);
$$;
revoke all on function public.member_discount_sen(uuid, int) from public, anon, authenticated;  -- dipanggil oleh Netlify function (service role) sahaja

-- ---------------------------------------------------------------------
-- 9d. Ganjaran seller: profil kedai, halaman kedai awam, Pilihan minggu ini
-- ---------------------------------------------------------------------
drop function if exists public.seller_update_store(text,text,text);
create or replace function public.seller_update_store(about text default null, banner_color text default null, logo_path text default null,
  tagline text default null, socials jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
#variable_conflict use_variable
declare k text; v text; soc jsonb := '{}';
begin
  if logo_path is not null and logo_path not like 'sellers/' || auth.uid() || '/%' then raise exception 'Laluan logo tidak sah.'; end if;
  if banner_color is not null and banner_color !~* '^#[0-9a-f]{6}$' then raise exception 'Warna tidak sah.'; end if;
  if socials is not null then
    for k, v in select key, trim(value) from jsonb_each_text(socials) loop
      if k not in ('facebook','instagram','tiktok','youtube','website') or v = '' then continue; end if;
      if v !~* '^https://[^[:space:]]+$' then raise exception 'Pautan % mesti bermula dengan https://', k; end if;
      soc := soc || jsonb_build_object(k, left(v, 200));
    end loop;
  end if;
  update sellers s set about = coalesce(left(trim(seller_update_store.about), 300), s.about),
    tagline = coalesce(left(trim(seller_update_store.tagline), 70), s.tagline),
    banner_color = coalesce(seller_update_store.banner_color, s.banner_color),
    logo_path = coalesce(seller_update_store.logo_path, s.logo_path),
    socials = case when seller_update_store.socials is null then s.socials else soc end
  where s.user_id = auth.uid() and s.status = 'active';
  if not found then raise exception 'Akaun seller anda belum aktif.'; end if;
  return jsonb_build_object('ok', true, 'message', 'Profil kedai dikemas kini.');
end $$;

-- Senarai seller aktif (untuk pautan "Dijual oleh" & lencana) — boleh dibaca semua pelawat
create or replace function public.public_sellers() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'store_slug', store_slug, 'store_name', store_name, 'featured', featured, 'logo_path', logo_path)), '[]')
  from sellers where status = 'active';
$$;

-- Halaman kedai awam: maklumat kedai + produk live (pendedahan penjual ikut Peraturan e-Dagang 2024)
create or replace function public.public_store(p_slug text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'store', jsonb_build_object('store_name', s.store_name, 'store_slug', s.store_slug, 'tagline', coalesce(s.tagline, ''), 'about', s.about,
      'banner_color', s.banner_color, 'logo_path', s.logo_path, 'socials', s.socials, 'seller_code', s.seller_code,
      'featured', s.featured, 'since', s.approved_at, 'seller_type', s.seller_type, 'ssm_no', s.ssm_no, 'address', s.address,
      'units_sold', (select count(*) from seller_earnings e where e.seller_id = s.id and e.status <> 'cancelled' and not e.is_adjustment)),
    'products', coalesce((select jsonb_agg((to_jsonb(p) - 'file_path' - 'app_url') || jsonb_build_object('sold',
                            (select count(*) from seller_earnings e where e.product_id = p.id and e.status <> 'cancelled' and not e.is_adjustment))
                          order by p.created_at desc) from products p
                          where p.seller_id = s.id and p.active and p.review_status = 'approved'), '[]'))
  from sellers s where (s.store_slug = p_slug or p_slug = any(s.old_slugs)) and s.status = 'active'
  order by (s.store_slug = p_slug) desc limit 1;
$$;

create or replace function public.admin_product_feature(p_id uuid, p_days int) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform iq_need_admin();
  if p_days > 0 then
    update products set featured_until = now() + make_interval(days => p_days) where id = p_id and seller_id is not null and active and review_status = 'approved';
    if not found then raise exception 'Hanya produk seller yang live boleh dipilih.'; end if;
    return jsonb_build_object('ok', true, 'message', 'Produk dipaparkan dalam "Pilihan minggu ini" selama ' || p_days || ' hari.');
  end if;
  update products set featured_until = null where id = p_id;
  return jsonb_build_object('ok', true, 'message', 'Produk dikeluarkan daripada Pilihan minggu ini.');
end $$;

-- ---------------------------------------------------------------------
-- 9e. Seller Agreement: butiran Pihak Pertama (awam) & salinan perjanjian peribadi
-- ---------------------------------------------------------------------
create or replace function public.platform_info() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('legal_name', coalesce(platform->>'legal_name', ''), 'ssm_no', coalesce(platform->>'ssm_no', ''),
    'address', coalesce(platform->>'address', ''), 'email', coalesce(platform->>'email', ''), 'domain', coalesce(platform->>'domain', ''))
  from seller_settings where id = 1;
$$;

-- Seller: salinan sendiri (p_seller_id kosong). Admin: mana-mana seller.
create or replace function public.seller_agreement_copy(p_seller_id uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s sellers;
begin
  if auth.uid() is null then raise exception 'Sila log masuk dahulu.'; end if;
  if p_seller_id is null then select * into s from sellers where user_id = auth.uid();
  else select * into s from sellers where id = p_seller_id; end if;
  if not found then raise exception 'Rekod seller tidak ditemui.'; end if;
  if s.user_id <> auth.uid() and not iq_is_admin() then raise exception 'Anda hanya boleh melihat perjanjian anda sendiri.'; end if;
  return jsonb_build_object(
    'platform', platform_info(),
    'current_hash', (select agreement_sha256 from seller_settings where id = 1),
    'seller', jsonb_build_object('id', s.id, 'seller_code', s.seller_code, 'status', s.status, 'store_name', s.store_name, 'seller_type', s.seller_type,
      'full_name', s.full_name, 'id_no', s.id_no, 'ssm_no', s.ssm_no, 'email', s.email, 'phone', s.phone, 'address', s.address,
      'bank_name', s.bank_name, 'bank_account_name', s.bank_account_name, 'bank_account_last4', right(s.bank_account_no, 4),
      'agreement', s.agreement, 'approved_at', s.approved_at, 'created_at', s.created_at, 'name_history', s.name_history));
end $$;

-- ---------------------------------------------------------------------
-- 10. Kebenaran
-- ---------------------------------------------------------------------
revoke all on function public.order_split(uuid), public.seller_mature(), public.seller_stats(uuid), public.seller_on_order_status() from public, anon, authenticated;
revoke all on function public.affiliate_commission_amount(uuid), public.affiliate_commission_items(uuid) from public, anon, authenticated;
grant execute on function public.seller_dashboard(), public.seller_apply(text,text,text,text,text,text,text,text,text,boolean[],text,text,text,jsonb), public.seller_add_documents(jsonb,text),
  public.seller_save_product(text,text,text,text,int,boolean,int,uuid,text,text,text,text,text,text,text,int,timestamptz,boolean,text[],text),
  public.seller_set_affiliate(uuid,boolean,int), public.seller_toggle_product(uuid,boolean), public.seller_update_bank(text,text,text),
  public.admin_sellers(), public.admin_seller_action(uuid,text,text), public.admin_seller_products(), public.admin_product_review(uuid,text,text),
  public.admin_seller_earnings(), public.admin_seller_mature(), public.admin_seller_payout_preview(), public.admin_run_seller_payout(),
  public.admin_seller_payouts(), public.admin_seller_payout_mark(uuid,text,text), public.admin_seller_settings(jsonb), public.affiliate_addon_products(),
  public.seller_update_store(text,text,text,text,jsonb), public.admin_product_feature(uuid,int) to authenticated;
grant execute on function public.public_sellers(), public.public_store(text), public.platform_info() to anon, authenticated;
grant execute on function public.seller_agreement_copy(uuid) to authenticated;
revoke all on function public.seller_rate_info(uuid,timestamptz), public.seller_commission_pct(uuid,timestamptz) from public, anon, authenticated;

-- Storage: seller hanya boleh muat naik ke folder sendiri  sellers/<user_id>/…
drop policy if exists seller_upload_files on storage.objects;
create policy seller_upload_files on storage.objects for insert to authenticated with check (
  bucket_id in ('product-files', 'product-images')
  and (storage.foldername(name))[1] = 'sellers' and (storage.foldername(name))[2] = auth.uid()::text
  and exists (select 1 from public.sellers s where s.user_id = auth.uid() and s.status = 'active'));

-- Dokumen pengesahan seller: bucket PERIBADI "seller-docs" (buat di Storage → New bucket, Public = OFF)
insert into storage.buckets (id, name, public) values ('seller-docs', 'seller-docs', false) on conflict (id) do nothing;
drop policy if exists seller_docs_insert on storage.objects;
create policy seller_docs_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'seller-docs' and (storage.foldername(name))[1] = 'sellers' and (storage.foldername(name))[2] = auth.uid()::text and (storage.foldername(name))[3] = 'docs');
drop policy if exists seller_docs_admin_read on storage.objects;
create policy seller_docs_admin_read on storage.objects for select to authenticated using (bucket_id = 'seller-docs' and public.iq_is_admin());

-- ⚠ Keahlian affiliate: dalam fungsi akses keahlian (affiliate.sql), tambah  "and p.seller_id is null"
--   supaya produk seller TIDAK diberi percuma kepada affiliate.


-- ---------------------------------------------------------------------
-- 11. Tukar nama kedai — seller mohon, admin lulus / tolak (admin_seller_action: approve_rename / reject_rename)
-- ---------------------------------------------------------------------
create or replace function public.seller_request_rename(new_name text, reason text, doc_path text default null, doc_name text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
#variable_conflict use_variable
declare s sellers; nm text := regexp_replace(trim(coalesce(new_name, '')), '\s+', ' ', 'g'); last_at timestamptz;
begin
  if auth.uid() is null then raise exception 'Sila log masuk dahulu.'; end if;
  select * into s from sellers where user_id = auth.uid() for update;
  if not found or s.status <> 'active' then raise exception 'Akaun seller anda belum aktif.'; end if;
  if s.rename_request->>'status' = 'pending' then raise exception 'Anda sudah ada permohonan tukar nama yang sedang disemak.'; end if;
  select max((h->>'at')::timestamptz) into last_at from jsonb_array_elements(s.name_history) h;
  if last_at is not null and last_at + interval '90 days' > now() then
    raise exception '%', format('Nama kedai hanya boleh ditukar sekali setiap 90 hari. Anda boleh mohon semula selepas %s.', to_char((last_at + interval '90 days') at time zone 'Asia/Kuala_Lumpur', 'DD/MM/YYYY'));
  end if;
  if length(nm) < 3 or length(nm) > 60 then raise exception 'Nama kedai mesti antara 3 hingga 60 aksara.'; end if;
  if lower(nm) = lower(s.store_name) then raise exception 'Nama baru sama dengan nama sekarang.'; end if;
  if exists (select 1 from sellers x where x.id <> s.id and (lower(x.store_name) = lower(nm) or (x.rename_request->>'status' = 'pending' and lower(x.rename_request->>'name') = lower(nm)))) then
    raise exception 'Nama kedai ini sudah digunakan. Pilih nama lain.'; end if;
  if coalesce(trim(reason), '') = '' then raise exception 'Nyatakan sebab pertukaran nama.'; end if;
  if s.ssm_no is not null and doc_path is null then raise exception 'Kedai berdaftar SSM — muat naik sijil / profil SSM yang menunjukkan nama baru.'; end if;
  if doc_path is not null and doc_path not like 'sellers/' || auth.uid() || '/%' then raise exception 'Laluan dokumen tidak sah.'; end if;
  update sellers set rename_request = jsonb_build_object('name', nm, 'reason', left(trim(reason), 300), 'doc_path', doc_path, 'doc_name', left(doc_name, 120),
    'status', 'pending', 'requested_at', now()) where id = s.id;
  return jsonb_build_object('ok', true, 'message', 'Permohonan tukar nama dihantar. Nama kedai kekal sehingga admin meluluskannya.');
end $$;

create or replace function public.seller_cancel_rename() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  update sellers set rename_request = null where user_id = auth.uid() and status = 'active' and rename_request->>'status' = 'pending';
  if not found then raise exception 'Tiada permohonan untuk dibatalkan.'; end if;
  return jsonb_build_object('ok', true, 'message', 'Permohonan tukar nama dibatalkan.');
end $$;

revoke all on function public.seller_request_rename(text,text,text,text), public.seller_cancel_rename() from public, anon;
grant execute on function public.seller_request_rename(text,text,text,text), public.seller_cancel_rename() to authenticated;


-- ---------------------------------------------------------------------
-- 12. Notifikasi aktiviti admin (loceng dalam panel admin)
--     Pesanan berbayar, pelanggan baru, permohonan seller / affiliate, tukar nama kedai,
--     dokumen baru, tukar akaun bank dan produk seller yang menunggu semakan.
-- ---------------------------------------------------------------------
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
      'detail', s.store_name || case when s.status = 'pending' then ' · menunggu kelulusan' else '' end, 'seller_id', s.id, 'action', s.status = 'pending')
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
      'detail', coalesce(to_jsonb(a)->>'full_name', '—') || ' · ' || coalesce(to_jsonb(a)->>'email', ''), 'ref', a.id, 'action', a.status = 'pending')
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
revoke all on function public.admin_activity(int) from public, anon;
grant execute on function public.admin_activity(int) to authenticated;


-- ---------------------------------------------------------------------
-- 13. Kod referral seller (cth SL3311)
--     Dipanggil oleh fungsi Netlify quote & create-order SELEPAS semakan kod rasmi kedai dan SEBELUM kod affiliate.
--     Kod seller sah → referral_type = 'seller', referral_seller_id = id seller, affiliate_id = null (tiada komisen affiliate).
-- ---------------------------------------------------------------------
create or replace function public.seller_ref_check(p_code text, p_user uuid default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select case
    when s.id is null then jsonb_build_object('valid', false)
    when s.status <> 'active' then jsonb_build_object('valid', false, 'matched', true, 'message', 'Kod kedai ini tidak aktif buat masa ini.')
    else jsonb_build_object('valid', true, 'type', 'seller', 'code', s.seller_code, 'seller_id', s.id, 'store_name', s.store_name,
      'self', p_user is not null and s.user_id = p_user, 'message', 'Kod kedai ' || s.store_name || ' digunakan.')
  end
  from (select 1) d left join sellers s on upper(s.seller_code) = upper(trim(p_code));
$$;
revoke all on function public.seller_ref_check(text, uuid) from public, anon, authenticated;
grant execute on function public.seller_ref_check(text, uuid) to service_role;


-- ---------------------------------------------------------------------
-- 14. Tetapan: kod referral wajib atau pilihan (Admin → Affiliate → Tetapan)
--     ⚠ Andaian: tetapan affiliate disimpan dalam jadual public.affiliate_settings (affiliate.sql).
--     Tukar nama jadual jika berbeza.
-- ---------------------------------------------------------------------
alter table public.affiliate_settings add column if not exists ref_required boolean not null default true;
alter table public.orders drop constraint if exists orders_referral_type_check;
alter table public.orders add constraint orders_referral_type_check
  check (referral_type is null or referral_type in ('affiliate', 'seller', 'store', 'direct')) not valid;


-- ---------------------------------------------------------------------
-- 15. Untuk fungsi Netlify "tugas-harian" (service role): matangkan hak seller setiap hari
-- ---------------------------------------------------------------------
revoke all on function public.seller_mature() from public, anon, authenticated;
grant execute on function public.seller_mature() to service_role;
grant execute on function public.seller_ref_check(text, uuid) to service_role;
