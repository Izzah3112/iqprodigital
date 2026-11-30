-- =====================================================================
-- IQ Pro Digital — 02 · SISTEM AFFILIATE
-- Jalankan SELEPAS 01-kedai.sql.
-- Peraturan:
--   • Daftar → admin luluskan → kod "IQ" + 4 digit akhir telefon dijana → bayar yuran tahunan untuk aktifkan kod.
--   • Akses keahlian = produk kedai (bukan seller, bukan bundle) yang wujud semasa bayaran terakhir.
--   • Satu kadar komisen untuk produk kedai; produk seller ikut kadar seller (03-seller.sql).
--   • Komisen pending → approved selepas tempoh holding → payout bulanan (pindahan bank manual).
-- Selamat dijalankan semula.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tetapan (satu baris)
-- ---------------------------------------------------------------------
create table if not exists public.affiliate_settings (
  id int primary key default 1 check (id = 1),
  rate_pct int not null default 20 check (rate_pct between 1 and 90),
  store_code text not null default 'STORE2026' check (store_code ~ '^[A-Z0-9]{4,20}$'),
  hold_days int not null default 14 check (hold_days between 0 and 90),
  min_payout_sen int not null default 5000 check (min_payout_sen > 0),
  payout_day int not null default 5 check (payout_day between 1 and 28),
  auto_payout boolean not null default true,
  membership_fee_sen int not null default 7990 check (membership_fee_sen >= 0),
  membership_days int not null default 365 check (membership_days between 1 and 1095),
  member_discount_pct int not null default 10 check (member_discount_pct between 0 and 50),
  ref_required boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.affiliate_settings (id) values (1) on conflict (id) do nothing;
alter table public.affiliate_settings enable row level security;   -- dibaca melalui fungsi sahaja

-- ---------------------------------------------------------------------
-- 2. Affiliate
-- ---------------------------------------------------------------------
create table if not exists public.affiliates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  code text unique,
  status text not null default 'pending' check (status in ('pending', 'active', 'suspended', 'rejected')),
  full_name text not null,
  email text,
  phone text,
  promo_channel text,
  clicks int not null default 0,
  bank_name text,
  bank_account_name text,
  bank_account_no text,
  bank_account_last4 text,
  bank_verified boolean not null default false,
  suspended_reason text,
  membership_paid_at timestamptz,
  membership_expires_at timestamptz,
  access_cutoff timestamptz,
  created_at timestamptz not null default now(),
  approved_at timestamptz
);
alter table public.affiliates enable row level security;
drop policy if exists aff_admin on public.affiliates;
create policy aff_admin on public.affiliates for select using (public.iq_is_admin());

do $$ begin
  alter table public.orders add constraint orders_affiliate_fk foreign key (affiliate_id) references public.affiliates(id) on delete set null;
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- 3. Komisen & payout
-- ---------------------------------------------------------------------
create table if not exists public.affiliate_payouts (
  id uuid primary key default gen_random_uuid(),
  affiliate_id uuid not null references public.affiliates(id),
  amount_sen int not null,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  method text not null default 'Bank transfer',
  ref text,
  period text,
  bank_name text, bank_account_name text, bank_last4 text,
  commission_count int not null default 0,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
-- nama "payouts" digunakan oleh skrip lain (04-affiliate-detail.sql)
create or replace view public.payouts with (security_invoker = true) as select * from public.affiliate_payouts;

create table if not exists public.commissions (
  id uuid primary key default gen_random_uuid(),
  affiliate_id uuid not null references public.affiliates(id),
  order_id uuid not null references public.orders(id) on delete cascade,
  order_no text,
  base_sen int not null default 0,
  rate_pct int not null default 0,
  amount_sen int not null,
  items jsonb,
  status text not null default 'pending' check (status in ('pending', 'approved', 'paid', 'cancelled')),
  is_adjustment boolean not null default false,
  payout_id uuid references public.affiliate_payouts(id),
  note text,
  mature_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create unique index if not exists commissions_one_per_order on public.commissions (order_id) where not is_adjustment;
create index if not exists commissions_aff_idx on public.commissions (affiliate_id, status);
alter table public.commissions enable row level security;
alter table public.affiliate_payouts enable row level security;

-- ---------------------------------------------------------------------
-- 4. Fungsi bantu
-- ---------------------------------------------------------------------
create or replace function public.aff_settings() returns public.affiliate_settings language sql stable security definer set search_path = public as $$
  select * from affiliate_settings where id = 1;
$$;

create or replace function public.aff_member_active(a public.affiliates) returns boolean language sql stable as $$
  select a.membership_expires_at is not null and a.membership_expires_at > now();
$$;

-- Produk dalam akses keahlian (produk kedai sahaja; produk seller dikecualikan bila 03-seller.sql dipasang)
create or replace function public.aff_access_ids(p_aff uuid) returns setof uuid language plpgsql stable security definer set search_path = public as $$
declare a affiliates; has_seller boolean;
begin
  select * into a from affiliates where id = p_aff;
  if not found or a.status <> 'active' or not aff_member_active(a) then return; end if;
  has_seller := exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'products' and column_name = 'seller_id');
  if has_seller then
    return query execute 'select id from products where active and kind <> ''bundle'' and seller_id is null and created_at <= $1' using a.access_cutoff;
  else
    return query select id from products where active and kind <> 'bundle' and created_at <= a.access_cutoff;
  end if;
end $$;

create or replace function public.aff_membership(p_aff uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare a affiliates; st affiliate_settings; act boolean; days_left int; ids uuid[];
begin
  select * into a from affiliates where id = p_aff; st := aff_settings();
  act := aff_member_active(a);
  days_left := case when act then ceil(extract(epoch from a.membership_expires_at - now()) / 86400)::int else 0 end;
  select coalesce(array_agg(x), '{}') into ids from aff_access_ids(a.id) x;
  return jsonb_build_object('fee_sen', st.membership_fee_sen, 'days', st.membership_days, 'active', act,
    'paid_at', a.membership_paid_at, 'expires_at', a.membership_expires_at, 'access_cutoff', a.access_cutoff, 'days_left', days_left,
    'can_pay', a.status = 'active' and (not act or days_left <= 30),
    'state', case when act then case when days_left <= 30 then 'expiring' else 'active' end when a.membership_expires_at is not null then 'expired' else 'unpaid' end,
    'access_count', coalesce(array_length(ids, 1), 0), 'access_ids', to_jsonb(ids));
end $$;

create or replace function public.aff_stats(p_aff uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'clicks', a.clicks,
    'orders', (select count(*) from orders o where o.affiliate_id = a.id and o.status = 'paid' and not o.self_referral),
    'sales_sen', (select coalesce(sum(total_sen), 0) from orders o where o.affiliate_id = a.id and o.status = 'paid' and not o.self_referral),
    'refunds', (select count(*) from orders o where o.affiliate_id = a.id and o.status = 'refunded' and not o.self_referral),
    'pending_sen', (select coalesce(sum(amount_sen), 0) from commissions where affiliate_id = a.id and status = 'pending'),
    'approved_sen', (select coalesce(sum(amount_sen), 0) from commissions where affiliate_id = a.id and status = 'approved' and payout_id is null),
    'paid_sen', (select coalesce(sum(amount_sen), 0) from commissions where affiliate_id = a.id and status = 'paid'),
    'conversion', case when a.clicks > 0 then round((select count(*) from orders o where o.affiliate_id = a.id and o.status = 'paid' and not o.self_referral) * 100.0 / a.clicks, 1) else 0 end)
  from affiliates a where a.id = p_aff;
$$;

create or replace function public.aff_next_payout() returns timestamptz language sql stable security definer set search_path = public as $$
  select case when extract(day from now() at time zone 'Asia/Kuala_Lumpur') >= st.payout_day
    then (date_trunc('month', now() at time zone 'Asia/Kuala_Lumpur') + interval '1 month' + make_interval(days => st.payout_day - 1) + interval '9 hours') at time zone 'Asia/Kuala_Lumpur'
    else (date_trunc('month', now() at time zone 'Asia/Kuala_Lumpur') + make_interval(days => st.payout_day - 1) + interval '9 hours') at time zone 'Asia/Kuala_Lumpur' end
  from affiliate_settings st where id = 1;
$$;

create or replace function public.aff_new_code(p_phone text) returns text language plpgsql stable security definer set search_path = public as $$
declare raw text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'); d text; c text; n int; s text;
begin
  d := case when length(raw) < 6 then lpad(raw, 6, '0') else raw end;
  foreach n in array array[4, 5, 6] loop
    c := 'IQ' || right(d, n);
    if not exists (select 1 from affiliates where code = c) and c <> (select store_code from affiliate_settings where id = 1) then return c; end if;
  end loop;
  foreach s in array string_to_array('B,C,D,E,F,G,H,J,K,L,M,N,P,Q,R,S,T,U,V,W,X,Y,Z', ',') loop
    c := 'IQ' || right(d, 4) || s;
    if not exists (select 1 from affiliates where code = c) then return c; end if;
  end loop;
  return 'IQ' || right(d, 4) || upper(substr(encode(public.iq_random_bytes(3), 'hex'), 1, 3));
end $$;

-- Jumlah & pecahan komisen: ikut item & kadar seller bila 03-seller.sql dipasang, jika tidak kadar kedai × jumlah
create or replace function public.affiliate_commission_amount(p_order uuid) returns int language plpgsql stable security definer set search_path = public as $$
declare n int;
begin
  if to_regprocedure('public.order_split(uuid)') is not null then
    execute 'select coalesce(sum(aff_sen), 0)::int from public.order_split($1)' into n using p_order; return n;
  end if;
  select round(o.total_sen * st.rate_pct / 100.0)::int into n from orders o, affiliate_settings st where o.id = p_order and st.id = 1;
  return n;
end $$;
create or replace function public.affiliate_commission_items(p_order uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare j jsonb;
begin
  if to_regprocedure('public.order_split(uuid)') is not null then
    execute $q$select coalesce(jsonb_agg(jsonb_build_object('title', x.title, 'seller_name', s.store_name, 'net_sen', x.net_sen, 'rate_pct', x.aff_rate,
      'amount_sen', x.aff_sen, 'closed', x.seller_id is not null and x.aff_rate = 0)), '[]') from public.order_split($1) x left join public.sellers s on s.id = x.seller_id$q$
      into j using p_order;
    return j;
  end if;
  return '[]'::jsonb;
end $$;

-- ---------------------------------------------------------------------
-- 5. Trigger pesanan: komisen, refund, keahlian
-- ---------------------------------------------------------------------
create or replace function public.aff_on_order_status() returns trigger language plpgsql security definer set search_path = public as $$
declare st affiliate_settings; a affiliates; start_at timestamptz;
begin
  st := aff_settings();
  if new.status = 'paid' and old.status is distinct from 'paid' then
    -- (a) Bayaran keahlian → aktifkan / renew + license key untuk app dalam akses
    if new.order_type = 'membership' then
      select * into a from affiliates where user_id = new.user_id;
      if found then
        start_at := greatest(now(), coalesce(case when aff_member_active(a) then a.membership_expires_at end, now()));
        update affiliates set membership_paid_at = now(), membership_expires_at = start_at + make_interval(days => st.membership_days), access_cutoff = now()
        where id = a.id;
        insert into licenses (license_key, product_id, order_id, user_id, source)
        select iq_license_key(), p.id, new.id, new.user_id, 'membership'
        from products p where p.id in (select aff_access_ids(a.id)) and p.kind = 'license'
          and not exists (select 1 from licenses l where l.user_id = new.user_id and l.product_id = p.id and l.status = 'active');
      end if;
    -- (b) Jualan melalui kod affiliate → komisen pending
    elsif new.referral_type = 'affiliate' and new.affiliate_id is not null and not new.self_referral then
      select * into a from affiliates where id = new.affiliate_id;
      if found and a.status = 'active' then
        insert into commissions (affiliate_id, order_id, order_no, base_sen, rate_pct, amount_sen, items, status, mature_at)
        values (a.id, new.id, new.order_no, new.total_sen, st.rate_pct, affiliate_commission_amount(new.id), affiliate_commission_items(new.id),
                'pending', coalesce(new.paid_at, now()) + make_interval(days => st.hold_days))
        on conflict do nothing;
      end if;
    end if;
  elsif new.status = 'refunded' and old.status = 'paid' then
    update commissions set status = 'cancelled', note = 'Refund' where order_id = new.id and not is_adjustment and status in ('pending', 'approved') and payout_id is null;
    insert into commissions (affiliate_id, order_id, order_no, base_sen, rate_pct, amount_sen, status, is_adjustment, note, mature_at)
    select c.affiliate_id, c.order_id, c.order_no, -c.base_sen, c.rate_pct, -c.amount_sen, 'approved', true, 'Pelarasan refund ' || c.order_no, now()
    from commissions c where c.order_id = new.id and not c.is_adjustment and (c.status = 'paid' or c.payout_id is not null) and c.amount_sen > 0
      and not exists (select 1 from commissions x where x.order_id = c.order_id and x.is_adjustment);
  end if;
  return new;
end $$;
drop trigger if exists aff_on_order_status on public.orders;
create trigger aff_on_order_status after update of status on public.orders for each row execute function public.aff_on_order_status();

create or replace function public.aff_mature() returns int language sql security definer set search_path = public as $$
  with u as (update commissions set status = 'approved' where status = 'pending' and mature_at <= now() returning 1) select count(*)::int from u;
$$;

-- ---------------------------------------------------------------------
-- 6. Semakan kod referral (dipanggil oleh fungsi Netlify — service role)
-- ---------------------------------------------------------------------
create or replace function public.affiliate_ref_check(p_code text, p_user uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c text := upper(trim(coalesce(p_code, ''))); a affiliates;
begin
  if c = '' then return jsonb_build_object('valid', false); end if;
  select * into a from affiliates where code = c;
  if not found or a.status in ('pending', 'rejected') then
    return jsonb_build_object('valid', false, 'message', 'Kod referral tidak sah. Semak semula kod anda.');
  end if;
  if a.status = 'suspended' or not aff_member_active(a) then
    return jsonb_build_object('valid', false, 'message', 'Kod referral ini tidak aktif buat masa ini.');
  end if;
  if p_user is not null and a.user_id = p_user then
    return jsonb_build_object('valid', true, 'type', 'affiliate', 'code', c, 'affiliate_id', a.id, 'self', true,
      'message', 'Ini kod anda sendiri — pembelian dibenarkan, tetapi tidak layak komisen.');
  end if;
  return jsonb_build_object('valid', true, 'type', 'affiliate', 'code', c, 'affiliate_id', a.id, 'message', 'Kod ' || c || ' disahkan.');
end $$;

-- Diskaun ahli affiliate (keahlian aktif) — 03-seller.sql juga mentakrifkan fungsi yang sama
create or replace function public.member_discount_sen(p_user uuid, p_subtotal_sen int) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select round(p_subtotal_sen * st.member_discount_pct / 100.0)::int
                   from affiliates a, affiliate_settings st
                   where a.user_id = p_user and a.status = 'active' and a.membership_expires_at > now() and st.id = 1), 0);
$$;

-- ---------------------------------------------------------------------
-- 7. RPC untuk pelanggan / affiliate
-- ---------------------------------------------------------------------
create or replace function public.track_click(p_code text) returns jsonb language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update affiliates set clicks = clicks + 1
  where code = upper(trim(coalesce(p_code, ''))) and status = 'active' and membership_expires_at > now();
  get diagnostics n = row_count;
  return jsonb_build_object('ok', n > 0);
end $$;

create or replace function public.affiliate_dashboard() returns jsonb language plpgsql security definer set search_path = public as $$
declare a affiliates; st affiliate_settings; base jsonb; prof profiles;
begin
  if auth.uid() is null then raise exception 'Sila log masuk dahulu.'; end if;
  perform aff_mature();
  st := aff_settings();
  base := jsonb_build_object('settings', jsonb_build_object('rate_pct', st.rate_pct, 'hold_days', st.hold_days, 'min_payout_sen', st.min_payout_sen,
    'payout_day', st.payout_day, 'next_payout', aff_next_payout(), 'membership_fee_sen', st.membership_fee_sen, 'membership_days', st.membership_days,
    'member_discount_pct', st.member_discount_pct));
  select * into a from affiliates where user_id = auth.uid();
  if not found then
    select * into prof from profiles where id = auth.uid();
    return base || jsonb_build_object('affiliate', null, 'profile', jsonb_build_object('full_name', prof.full_name, 'phone', prof.phone));
  end if;
  return base || jsonb_build_object(
    'affiliate', to_jsonb(a) - 'bank_account_no',
    'stats', aff_stats(a.id),
    'membership', aff_membership(a.id),
    'commissions', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at desc) from commissions c where c.affiliate_id = a.id), '[]'),
    'payouts', coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc) from affiliate_payouts p where p.affiliate_id = a.id), '[]'));
end $$;

create or replace function public.affiliate_apply(full_name text, phone text, promo_channel text, bank_name text, bank_account_name text, bank_account_no text, agree boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
#variable_conflict use_variable
declare acct text := regexp_replace(coalesce(bank_account_no, ''), '\D', '', 'g'); em text;
begin
  if auth.uid() is null then raise exception 'Sila log masuk dahulu.'; end if;
  if exists (select 1 from affiliates where user_id = auth.uid()) then raise exception 'Anda sudah mempunyai permohonan affiliate.'; end if;
  if not coalesce(agree, false) then raise exception 'Sila bersetuju dengan terma program affiliate.'; end if;
  if coalesce(trim(full_name), '') = '' then raise exception 'Nama penuh diperlukan.'; end if;
  if length(regexp_replace(coalesce(phone, ''), '\D', '', 'g')) < 9 then raise exception 'Nombor telefon tidak lengkap.'; end if;
  if length(acct) < 8 then raise exception 'Nombor akaun bank tidak lengkap.'; end if;
  select email into em from profiles where id = auth.uid();
  insert into affiliates (user_id, full_name, email, phone, promo_channel, bank_name, bank_account_name, bank_account_no, bank_account_last4)
  values (auth.uid(), trim(full_name), em, trim(phone), left(trim(coalesce(promo_channel, '')), 300), bank_name, trim(bank_account_name), acct, right(acct, 4));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.affiliate_update_bank(bank_name text, bank_account_name text, bank_account_no text)
returns jsonb language plpgsql security definer set search_path = public as $$
#variable_conflict use_variable
declare acct text := regexp_replace(coalesce(bank_account_no, ''), '\D', '', 'g');
begin
  if length(acct) < 8 then raise exception 'Nombor akaun bank tidak lengkap.'; end if;
  update affiliates set bank_name = bank_name, bank_account_name = trim(bank_account_name), bank_account_no = acct, bank_account_last4 = right(acct, 4), bank_verified = false
  where user_id = auth.uid();
  if not found then raise exception 'Akaun affiliate tidak ditemui.'; end if;
  return jsonb_build_object('ok', true);
end $$;

-- Pustaka pelanggan + akses keahlian affiliate
create or replace function public.my_library() returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare a affiliates;
begin
  if auth.uid() is null then raise exception 'Sila log masuk dahulu.'; end if;
  select * into a from affiliates where user_id = auth.uid();
  return query
    with own as (select owned_product_ids(auth.uid()) as id),
         mem as (select x as id from aff_access_ids(a.id) x where a.id is not null)
    select to_jsonb(p) || jsonb_build_object(
             'via_membership', p.id not in (select id from own),
             'membership_expires_at', case when p.id not in (select id from own) then a.membership_expires_at end)
    from products p
    where p.id in (select id from own) or p.id in (select id from mem)
    order by p.title;
end $$;

-- Disemak oleh fungsi Netlify affiliate-membership (service role)
create or replace function public.affiliate_membership_quote(p_user uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare a affiliates; m jsonb;
begin
  select * into a from affiliates where user_id = p_user;
  if not found or a.status <> 'active' then return jsonb_build_object('ok', false, 'error', 'Hanya affiliate yang telah diluluskan boleh membayar yuran keahlian.'); end if;
  m := aff_membership(a.id);
  if not (m->>'can_pay')::boolean then return jsonb_build_object('ok', false, 'error', 'Keahlian anda masih aktif. Renew dibuka 30 hari sebelum tamat.'); end if;
  return jsonb_build_object('ok', true, 'fee_sen', m->'fee_sen', 'days', m->'days', 'full_name', a.full_name, 'phone', a.phone, 'email', a.email);
end $$;

-- ---------------------------------------------------------------------
-- 8. RPC admin
-- ---------------------------------------------------------------------
create or replace function public.admin_affiliates() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not iq_is_admin() then raise exception 'Akses admin sahaja.'; end if;
  perform aff_mature();
  return coalesce((select jsonb_agg(x order by (x->>'status') = 'pending' desc, (x->>'sales_sen')::bigint desc)
    from (select (to_jsonb(a) - 'bank_account_no') || aff_stats(a.id) || jsonb_build_object('membership_state', aff_membership(a.id)->>'state') as x from affiliates a) q), '[]');
end $$;

create or replace function public.admin_affiliate_action(p_id uuid, p_action text, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a affiliates; msg text;
begin
  if not iq_is_admin() then raise exception 'Akses admin sahaja.'; end if;
  select * into a from affiliates where id = p_id for update;
  if not found then raise exception 'Affiliate tidak ditemui.'; end if;
  if p_action = 'approve' then
    if a.status <> 'pending' then raise exception 'Hanya permohonan pending boleh diluluskan.'; end if;
    update affiliates set status = 'active', code = coalesce(a.code, aff_new_code(a.phone)), approved_at = now() where id = a.id returning code into msg;
    msg := 'Diluluskan. Kod ' || msg || ' dijana — aktif selepas yuran keahlian dibayar.';
  elsif p_action = 'reject' then
    update affiliates set status = 'rejected' where id = a.id; msg := 'Permohonan ditolak.';
  elsif p_action = 'suspend' then
    update affiliates set status = 'suspended', suspended_reason = p_reason where id = a.id;
    msg := 'Affiliate digantung. Kod ' || coalesce(a.code, '') || ' tidak boleh digunakan lagi.';
  elsif p_action = 'reactivate' then
    update affiliates set status = 'active', suspended_reason = null where id = a.id; msg := 'Affiliate diaktifkan semula.';
  elsif p_action = 'verify_bank' then
    update affiliates set bank_verified = true where id = a.id; msg := 'Akaun bank disahkan.';
  else raise exception 'Tindakan tidak dikenali.';
  end if;
  return jsonb_build_object('ok', true, 'message', msg);
end $$;

create or replace function public.admin_commissions() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not iq_is_admin() then raise exception 'Akses admin sahaja.'; end if;
  perform aff_mature();
  return coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object('code', a.code, 'name', a.full_name) order by c.created_at desc)
    from commissions c join affiliates a on a.id = c.affiliate_id), '[]');
end $$;

create or replace function public.admin_mature() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not iq_is_admin() then raise exception 'Akses admin sahaja.'; end if;
  return jsonb_build_object('approved', aff_mature());
end $$;

create or replace function public.admin_payouts() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not iq_is_admin() then raise exception 'Akses admin sahaja.'; end if;
  return coalesce((select jsonb_agg(to_jsonb(p) || jsonb_build_object('code', a.code, 'name', a.full_name, 'email', a.email,
      'bank_name', coalesce(p.bank_name, a.bank_name), 'bank_account_name', coalesce(p.bank_account_name, a.bank_account_name),
      'bank_account_no', case when p.status = 'pending' then a.bank_account_no end) order by p.created_at desc)
    from affiliate_payouts p join affiliates a on a.id = p.affiliate_id), '[]');
end $$;

create or replace function public.admin_payout_preview() returns jsonb language plpgsql security definer set search_path = public as $$
declare st affiliate_settings;
begin
  if not iq_is_admin() then raise exception 'Akses admin sahaja.'; end if;
  perform aff_mature(); st := aff_settings();
  return jsonb_build_object('next_payout', aff_next_payout(), 'min_payout_sen', st.min_payout_sen, 'rows', coalesce((
    select jsonb_agg(jsonb_build_object('code', code, 'name', full_name, 'amount_sen', total, 'ready', why is null, 'reason', why))
    from (select a.code, a.full_name, t.total,
            case when a.status <> 'active' then 'Akaun ' || case when a.status = 'suspended' then 'digantung' else a.status end
                 when not a.bank_verified then 'Bank belum disahkan'
                 when t.total < st.min_payout_sen then 'Di bawah minimum' end as why
          from affiliates a join lateral (select coalesce(sum(amount_sen), 0)::int as total from commissions c
            where c.affiliate_id = a.id and c.status = 'approved' and c.payout_id is null) t on true
          where t.total > 0) q), '[]'));
end $$;

create or replace function public.admin_run_payout() returns jsonb language plpgsql security definer set search_path = public as $$
declare st affiliate_settings; r record; pid uuid; paid jsonb := '[]'; skipped jsonb := '[]'; why text;
begin
  if not iq_is_admin() then raise exception 'Akses admin sahaja.'; end if;
  perform aff_mature(); st := aff_settings();
  for r in select a.*, t.total, t.n from affiliates a join lateral (select coalesce(sum(amount_sen), 0)::int as total, count(*)::int as n from commissions c
           where c.affiliate_id = a.id and c.status = 'approved' and c.payout_id is null) t on true where t.total > 0 loop
    why := case when r.status <> 'active' then 'Akaun ' || case when r.status = 'suspended' then 'digantung' else r.status end
                when not r.bank_verified then 'Akaun bank belum disahkan'
                when r.total < st.min_payout_sen then 'Baki di bawah minimum' end;
    if why is not null then
      skipped := skipped || jsonb_build_object('code', r.code, 'name', r.full_name, 'amount_sen', r.total, 'reason', why);
      continue;
    end if;
    insert into affiliate_payouts (affiliate_id, amount_sen, ref, period, bank_name, bank_account_name, bank_last4, commission_count)
    values (r.id, r.total, 'PO-' || to_char(now() at time zone 'Asia/Kuala_Lumpur', 'YYMMDD') || '-' || upper(substr(encode(public.iq_random_bytes(4), 'hex'), 1, 5)),
            to_char(now() at time zone 'Asia/Kuala_Lumpur', 'YYYY-MM'), r.bank_name, r.bank_account_name, r.bank_account_last4, r.n)
    returning id into pid;
    update commissions set payout_id = pid where affiliate_id = r.id and status = 'approved' and payout_id is null;
    paid := paid || jsonb_build_object('code', r.code, 'name', r.full_name, 'amount_sen', r.total);
  end loop;
  return jsonb_build_object('paid', paid, 'skipped', skipped);
end $$;

create or replace function public.admin_payout_mark(p_id uuid, p_status text, p_ref text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p affiliate_payouts;
begin
  if not iq_is_admin() then raise exception 'Akses admin sahaja.'; end if;
  select * into p from affiliate_payouts where id = p_id for update;
  if not found then raise exception 'Payout tidak ditemui.'; end if;
  if p.status <> 'pending' then raise exception 'Payout ini sudah diproses.'; end if;
  if p_status = 'paid' then
    update affiliate_payouts set status = 'paid', paid_at = now(), ref = coalesce(nullif(trim(p_ref), ''), ref) where id = p.id;
    update commissions set status = 'paid' where payout_id = p.id;
    return jsonb_build_object('ok', true, 'message', 'Payout ditanda dibayar.');
  elsif p_status = 'failed' then
    update affiliate_payouts set status = 'failed' where id = p.id;
    update commissions set payout_id = null where payout_id = p.id;
    return jsonb_build_object('ok', true, 'message', 'Payout ditanda gagal. Baki kembali untuk payout seterusnya.');
  end if;
  raise exception 'Status tidak sah.';
end $$;

create or replace function public.admin_aff_settings(p_settings jsonb default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb := p_settings; st affiliate_settings;
begin
  if not iq_is_admin() then raise exception 'Akses admin sahaja.'; end if;
  if v is not null then
    if not ((v->>'rate_pct')::int between 1 and 90) then raise exception 'Kadar komisen mesti antara 1%% hingga 90%%.'; end if;
    if coalesce(v->>'store_code', '') !~ '^[A-Z0-9]{4,20}$' then raise exception 'Kod kedai: 4–20 huruf besar/nombor.'; end if;
    if exists (select 1 from affiliates where code = v->>'store_code') then raise exception 'Kod ini sudah digunakan oleh affiliate.'; end if;
    if (v->>'store_code') ~ '^(IQ|SL)' then raise exception 'Kod rasmi kedai tidak boleh bermula dengan IQ atau SL (dikhaskan untuk kod affiliate dan seller).'; end if;
    if not ((v->>'payout_day')::int between 1 and 28) then raise exception 'Tarikh payout mesti 1 hingga 28.'; end if;
    if (v->>'membership_fee_sen')::int < 0 then raise exception 'Yuran keahlian tidak sah.'; end if;
    if v ? 'member_discount_pct' and not ((v->>'member_discount_pct')::int between 0 and 50) then raise exception 'Diskaun ahli mesti antara 0%% hingga 50%%.'; end if;
    update affiliate_settings set
      rate_pct = (v->>'rate_pct')::int, store_code = v->>'store_code', hold_days = (v->>'hold_days')::int,
      min_payout_sen = (v->>'min_payout_sen')::int, payout_day = (v->>'payout_day')::int, auto_payout = coalesce((v->>'auto_payout')::boolean, auto_payout),
      membership_fee_sen = (v->>'membership_fee_sen')::int,
      member_discount_pct = coalesce((v->>'member_discount_pct')::int, member_discount_pct),
      ref_required = coalesce((v->>'ref_required')::boolean, ref_required),
      updated_at = now()
    where id = 1;
  end if;
  st := aff_settings();
  return to_jsonb(st) || jsonb_build_object('next_payout', aff_next_payout());
end $$;

-- ---------------------------------------------------------------------
-- 9. Kebenaran
-- ---------------------------------------------------------------------
revoke all on function public.affiliate_ref_check(text, uuid), public.affiliate_membership_quote(uuid), public.member_discount_sen(uuid, int),
  public.aff_access_ids(uuid), public.aff_membership(uuid), public.aff_stats(uuid), public.aff_new_code(text), public.aff_settings()
  from public, anon, authenticated;
grant execute on function public.affiliate_ref_check(text, uuid), public.affiliate_membership_quote(uuid), public.member_discount_sen(uuid, int) to service_role;
grant execute on function public.track_click(text) to anon, authenticated;
grant execute on function public.affiliate_dashboard(), public.affiliate_apply(text, text, text, text, text, text, boolean),
  public.affiliate_update_bank(text, text, text), public.my_library(), public.admin_affiliates(), public.admin_affiliate_action(uuid, text, text),
  public.admin_commissions(), public.admin_mature(), public.admin_payouts(), public.admin_payout_preview(), public.admin_run_payout(),
  public.admin_payout_mark(uuid, text, text), public.admin_aff_settings(jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 10. Untuk fungsi Netlify (service role): muat turun & tugas harian
-- ---------------------------------------------------------------------
-- Pelanggan boleh muat turun produk jika membelinya (termasuk dalam bundle) atau ia dalam akses keahlian affiliate
create or replace function public.user_can_download(p_user uuid, p_product uuid) returns boolean language sql stable security definer set search_path = public as $$
  select p_product in (select owned_product_ids(p_user))
      or p_product in (select aff_access_ids(a.id) from affiliates a where a.user_id = p_user);
$$;

-- Dipanggil setiap hari oleh fungsi Netlify "tugas-harian": matangkan komisen & sediakan payout pada tarikh payout
create or replace function public.aff_daily() returns jsonb language plpgsql security definer set search_path = public as $$
declare st affiliate_settings; n int; made int := 0; r record; pid uuid;
begin
  n := aff_mature(); st := aff_settings();
  if st.auto_payout and extract(day from now() at time zone 'Asia/Kuala_Lumpur') = st.payout_day
     and not exists (select 1 from affiliate_payouts where period = to_char(now() at time zone 'Asia/Kuala_Lumpur', 'YYYY-MM')) then
    for r in select a.*, t.total, t.cnt from affiliates a join lateral (select coalesce(sum(amount_sen), 0)::int as total, count(*)::int as cnt from commissions c
             where c.affiliate_id = a.id and c.status = 'approved' and c.payout_id is null) t on true
             where t.total >= st.min_payout_sen and a.status = 'active' and a.bank_verified loop
      insert into affiliate_payouts (affiliate_id, amount_sen, ref, period, bank_name, bank_account_name, bank_last4, commission_count)
      values (r.id, r.total, 'PO-' || to_char(now() at time zone 'Asia/Kuala_Lumpur', 'YYMMDD') || '-' || upper(substr(encode(public.iq_random_bytes(4), 'hex'), 1, 5)),
              to_char(now() at time zone 'Asia/Kuala_Lumpur', 'YYYY-MM'), r.bank_name, r.bank_account_name, r.bank_account_last4, r.cnt)
      returning id into pid;
      update commissions set payout_id = pid where affiliate_id = r.id and status = 'approved' and payout_id is null;
      made := made + 1;
    end loop;
  end if;
  return jsonb_build_object('matured', n, 'payouts_created', made);
end $$;
revoke all on function public.user_can_download(uuid, uuid), public.aff_daily(), public.aff_mature() from public, anon, authenticated;
grant execute on function public.user_can_download(uuid, uuid), public.aff_daily(), public.aff_mature() to service_role;
-- =====================================================================
