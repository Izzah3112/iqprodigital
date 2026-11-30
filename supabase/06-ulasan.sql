-- =====================================================================
-- IQ Pro Digital — 06 · ULASAN, TESTIMONI, PRATONTON PRODUK & TEKS ENGLISH
-- Jalankan SELEPAS 01–05. Selamat dijalankan semula.
--   • Hanya pembeli sebenar (pesanan dibayar) boleh mengulas produk yang dibeli.
--   • Ulasan baharu menunggu kelulusan admin sebelum dipaparkan.
--   • Admin boleh pilih ulasan untuk homepage, membalas, atau tambah testimoni
--     luar (cth. WhatsApp) — dengan izin pelanggan — yang dilabel dengan sumbernya.
--   • Seller boleh membaca dan membalas ulasan yang diluluskan untuk produknya.
--   • Pratonton produk: galeri gambar (maks 6), video YouTube dan pautan demo/cuba app.
-- =====================================================================

do $$ begin
  if to_regclass('public.orders') is null then raise exception 'Jalankan 01-kedai.sql dahulu.'; end if;
  if to_regclass('public.sellers') is null then raise exception 'Jalankan 03-seller.sql dahulu.'; end if;
end $$;

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.products(id) on delete cascade,
  product_title text,
  order_id uuid references public.orders(id) on delete set null,
  user_id uuid references auth.users(id) on delete cascade,
  seller_id uuid references public.sellers(id) on delete set null,
  source text not null default 'buyer' check (source in ('buyer', 'manual')),
  source_note text,                       -- testimoni manual: cth. "WhatsApp"
  display_name text not null,             -- nama paparan separa: "Ali A."
  rating int not null check (rating between 1 and 5),
  body text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'hidden')),
  featured boolean not null default false,
  reply text,
  reply_role text check (reply_role in ('admin', 'seller')),
  reply_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists reviews_one_per_buyer on public.reviews (user_id, product_id) where source = 'buyer';
create index if not exists reviews_product_idx on public.reviews (product_id, status);
create index if not exists reviews_status_idx on public.reviews (status, created_at desc);
alter table public.reviews enable row level security;   -- semua akses melalui fungsi di bawah

-- Nama paparan separa: "Nur Aisyah Binti Ali" → "Nur A."
create or replace function public.review_display_name(p_name text) returns text language sql immutable as $$
  select case when coalesce(trim(p_name), '') = '' then 'Pelanggan'
    else initcap(split_part(trim(p_name), ' ', 1)) ||
      case when split_part(trim(p_name), ' ', 2) <> '' then ' ' || upper(left(split_part(trim(p_name), ' ', 2), 1)) || '.' else '' end end;
$$;

create or replace function public.review_public_json(r public.reviews) returns jsonb language sql stable as $$
  select jsonb_build_object('id', r.id, 'product_id', r.product_id, 'product_title', r.product_title, 'name', r.display_name,
    'rating', r.rating, 'body', r.body, 'verified', r.source = 'buyer', 'source_note', r.source_note,
    'reply', r.reply, 'reply_role', r.reply_role, 'reply_at', r.reply_at, 'at', r.created_at);
$$;

-- ---------------------------------------------------------------------
-- Pelanggan
-- ---------------------------------------------------------------------
create or replace function public.review_submit(p_product uuid, p_rating int, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare oid uuid; pr products; nm text; r reviews;
begin
  if auth.uid() is null then raise exception 'Sila log masuk dahulu.'; end if;
  select o.id into oid from orders o join order_items i on i.order_id = o.id
   where o.user_id = auth.uid() and o.status = 'paid' and i.product_id = p_product order by o.created_at desc limit 1;
  if oid is null then raise exception 'Hanya pembeli produk ini boleh memberi ulasan.'; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'Pilih 1 hingga 5 bintang.'; end if;
  if length(trim(coalesce(p_body, ''))) < 10 then raise exception 'Tulis ulasan sekurang-kurangnya 10 aksara.'; end if;
  select * into pr from products where id = p_product;
  select coalesce(full_name, (select full_name from orders where id = oid)) into nm from profiles where id = auth.uid();
  select * into r from reviews where user_id = auth.uid() and product_id = p_product and source = 'buyer';
  if found then
    update reviews set rating = p_rating, body = left(trim(p_body), 1000), status = 'pending', featured = false, updated_at = now() where id = r.id;
    return jsonb_build_object('ok', true, 'message', 'Ulasan dikemas kini. Ia akan dipaparkan semula selepas disemak.');
  end if;
  insert into reviews (product_id, product_title, order_id, user_id, seller_id, display_name, rating, body)
  values (p_product, pr.title, oid, auth.uid(), pr.seller_id, review_display_name(nm), p_rating, left(trim(p_body), 1000));
  return jsonb_build_object('ok', true, 'message', 'Terima kasih! Ulasan anda akan dipaparkan selepas disemak.');
end $$;

create or replace function public.my_reviews() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sila log masuk dahulu.'; end if;
  return coalesce((select jsonb_agg(review_public_json(r) || jsonb_build_object('status', r.status) order by r.updated_at desc)
    from reviews r where r.user_id = auth.uid() and r.source = 'buyer'), '[]');
end $$;

-- ---------------------------------------------------------------------
-- Awam (boleh dibaca tanpa log masuk)
-- ---------------------------------------------------------------------
create or replace function public.review_stats() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(product_id, jsonb_build_object('avg', round(avg_r, 1), 'count', n)), '{}') from (
    select product_id, avg(rating)::numeric avg_r, count(*) n from reviews where status = 'approved' and product_id is not null group by product_id) s;
$$;

create or replace function public.product_reviews(p_product uuid, p_limit int default 20) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(review_public_json(r) order by r.created_at desc), '[]') from (
    select * from reviews where product_id = p_product and status = 'approved' order by created_at desc limit least(greatest(coalesce(p_limit, 20), 1), 50)) r;
$$;

create or replace function public.featured_reviews(p_limit int default 9) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(review_public_json(r) order by r.featured desc, r.rating desc, r.created_at desc), '[]') from (
    select * from reviews where status = 'approved' and featured order by created_at desc limit least(greatest(coalesce(p_limit, 9), 1), 24)) r;
$$;

-- ---------------------------------------------------------------------
-- Seller
-- ---------------------------------------------------------------------
create or replace function public.seller_reviews() returns jsonb language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  select id into sid from sellers where user_id = auth.uid();
  if sid is null then raise exception 'Akaun seller tidak ditemui.'; end if;
  return coalesce((select jsonb_agg(review_public_json(r) order by r.created_at desc) from reviews r where r.seller_id = sid and r.status = 'approved'), '[]');
end $$;

create or replace function public.seller_review_reply(p_id uuid, p_reply text) returns jsonb language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  select id into sid from sellers where user_id = auth.uid();
  if sid is null then raise exception 'Akaun seller tidak ditemui.'; end if;
  update reviews set reply = nullif(left(trim(coalesce(p_reply, '')), 600), ''), reply_role = 'seller', reply_at = now(), updated_at = now()
   where id = p_id and seller_id = sid and status = 'approved';
  if not found then raise exception 'Ulasan tidak dijumpai.'; end if;
  return jsonb_build_object('ok', true, 'message', 'Balasan disimpan.');
end $$;

-- ---------------------------------------------------------------------
-- Admin
-- ---------------------------------------------------------------------
create or replace function public.admin_reviews() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not iq_is_admin() then raise exception 'Akses admin sahaja.'; end if;
  return coalesce((select jsonb_agg(review_public_json(r) || jsonb_build_object('status', r.status, 'featured', r.featured, 'source', r.source,
      'store_name', (select store_name from sellers where id = r.seller_id), 'email', (select email from profiles where id = r.user_id))
    order by (r.status = 'pending') desc, r.created_at desc) from reviews r), '[]');
end $$;

create or replace function public.admin_review_action(p_id uuid, p_action text, p_reply text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not iq_is_admin() then raise exception 'Akses admin sahaja.'; end if;
  if p_action not in ('approve', 'hide', 'feature', 'unfeature', 'reply', 'delete') then raise exception 'Tindakan tidak dikenali.'; end if;
  if p_action = 'delete' then delete from reviews where id = p_id;
  else
    update reviews set updated_at = now(),
      status = case p_action when 'approve' then 'approved' when 'hide' then 'hidden' when 'feature' then 'approved' else status end,
      featured = case p_action when 'feature' then true when 'unfeature' then false when 'hide' then false else featured end,
      reply = case when p_action = 'reply' then nullif(left(trim(coalesce(p_reply, '')), 600), '') else reply end,
      reply_role = case when p_action = 'reply' then 'admin' else reply_role end,
      reply_at = case when p_action = 'reply' then now() else reply_at end
    where id = p_id;
  end if;
  if not found then raise exception 'Ulasan tidak dijumpai.'; end if;
  return jsonb_build_object('ok', true, 'message', case p_action when 'approve' then 'Ulasan diluluskan.' when 'hide' then 'Ulasan disembunyikan.'
    when 'feature' then 'Dipaparkan di homepage.' when 'unfeature' then 'Dibuang dari homepage.' when 'reply' then 'Balasan disimpan.' else 'Ulasan dipadam.' end);
end $$;

-- Testimoni luar (cth. WhatsApp) — admin mesti dapat izin pelanggan dahulu
create or replace function public.admin_testimonial_add(p_name text, p_body text, p_rating int, p_product uuid default null, p_source text default 'WhatsApp')
returns jsonb language plpgsql security definer set search_path = public as $$
declare pr products;
begin
  if not iq_is_admin() then raise exception 'Akses admin sahaja.'; end if;
  if length(trim(coalesce(p_body, ''))) < 10 then raise exception 'Tulis testimoni sekurang-kurangnya 10 aksara.'; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'Pilih 1 hingga 5 bintang.'; end if;
  if p_product is not null then select * into pr from products where id = p_product; end if;
  insert into reviews (product_id, product_title, seller_id, source, source_note, display_name, rating, body, status, featured)
  values (p_product, pr.title, pr.seller_id, 'manual', left(coalesce(nullif(trim(p_source), ''), 'WhatsApp'), 40), review_display_name(p_name), p_rating, left(trim(p_body), 1000), 'approved', true);
  return jsonb_build_object('ok', true, 'message', 'Testimoni ditambah dan dipaparkan di homepage.');
end $$;

-- Loceng admin: admin_activity() dalam 03-seller.sql memanggil fungsi ini jika ia wujud
create or replace function public.admin_activity_reviews(p_days int default 30) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', 'rv:' || r.id || ':' || r.status || ':' || extract(epoch from r.updated_at)::bigint,
    'type', 'review', 'at', r.updated_at, 'title', case when r.status = 'pending' then 'Ulasan baharu menunggu kelulusan' else 'Ulasan dikemas kini' end,
    'detail', repeat('★', r.rating) || ' · ' || coalesce(r.product_title, 'Testimoni') || ' · ' || r.display_name, 'ref', r.id, 'action', r.status = 'pending')), '[]')
  from reviews r where r.source = 'buyer' and r.updated_at >= now() - make_interval(days => p_days);
$$;

revoke all on function public.review_public_json(public.reviews), public.admin_activity_reviews(int) from public, anon, authenticated;
grant execute on function public.review_stats(), public.product_reviews(uuid, int), public.featured_reviews(int) to anon, authenticated;
grant execute on function public.review_submit(uuid, int, text), public.my_reviews(), public.seller_reviews(), public.seller_review_reply(uuid, text),
  public.admin_reviews(), public.admin_review_action(uuid, text, text), public.admin_testimonial_add(text, text, int, uuid, text) to authenticated;

-- =====================================================================
-- PRATONTON PRODUK: galeri gambar, video YouTube, pautan demo
-- =====================================================================
alter table public.products
  add column if not exists gallery text[] not null default '{}',   -- laluan dalam bucket awam product-images (maks 6)
  add column if not exists video_url text,                          -- pautan YouTube
  add column if not exists demo_url text;                           -- pautan cuba / demo (https)

create or replace function public.products_media_guard() returns trigger language plpgsql as $$
begin
  new.gallery := coalesce(new.gallery, '{}');
  new.video_url := nullif(trim(coalesce(new.video_url, '')), '');
  new.demo_url := nullif(trim(coalesce(new.demo_url, '')), '');
  if cardinality(new.gallery) > 6 then raise exception 'Maksimum 6 gambar galeri.'; end if;
  if new.video_url is not null and new.video_url !~* '^https://(www\.|m\.)?(youtube\.com/(watch\?v=|shorts/|embed/)|youtu\.be/)[A-Za-z0-9_-]{6,}' then
    raise exception 'Video mesti pautan YouTube (cth. https://youtu.be/xxxx atau https://www.youtube.com/watch?v=xxxx).'; end if;
  if new.demo_url is not null and (new.demo_url !~* '^https://[^\s<>"]+$' or length(new.demo_url) > 500) then
    raise exception 'Pautan demo mesti bermula dengan https://'; end if;
  return new;
end $$;
drop trigger if exists products_media_guard on public.products;
create trigger products_media_guard before insert or update of gallery, video_url, demo_url on public.products
  for each row execute function public.products_media_guard();

-- Dwibahasa: nama & penerangan produk dalam English (pilihan; jika kosong, BM dipaparkan)
alter table public.products add column if not exists title_en text, add column if not exists description_en text;

-- Seller kemas kini pratonton + teks English produknya sendiri.
-- Pratonton dipaparkan terus; perubahan teks English pada produk live disemak semula oleh admin.
do $$ begin
  if to_regprocedure('public.seller_product_media(uuid,text[],text,text)') is not null then
    drop function public.seller_product_media(uuid, text[], text, text);
  end if;
end $$;

create or replace function public.seller_product_media(p_id uuid, p_gallery text[], p_video text, p_demo text,
  p_title_en text default null, p_desc_en text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s sellers; p products; g text; ten text := nullif(trim(coalesce(p_title_en, '')), ''); den text := nullif(trim(coalesce(p_desc_en, '')), '');
  en_changed boolean;
begin
  select * into s from sellers where user_id = auth.uid() and status = 'active';
  if not found then raise exception 'Akaun seller tidak aktif.'; end if;
  select * into p from products where id = p_id and seller_id = s.id;
  if not found then raise exception 'Produk tidak dijumpai.'; end if;
  foreach g in array coalesce(p_gallery, '{}') loop
    if g not like 'sellers/' || auth.uid() || '/%' and not (g = any(p.gallery)) then raise exception 'Laluan gambar galeri tidak sah.'; end if;
  end loop;
  if ten is not null and length(ten) > 120 then raise exception 'Nama produk (English) terlalu panjang.'; end if;
  if den is not null and length(den) > 5000 then raise exception 'Penerangan (English) terlalu panjang.'; end if;
  en_changed := ten is distinct from p.title_en or den is distinct from p.description_en;
  update products set gallery = coalesce(p_gallery, '{}'), video_url = p_video, demo_url = p_demo, title_en = ten, description_en = den,
    review_status = case when en_changed and review_status = 'approved' then 'pending' else review_status end,
    active = case when en_changed and review_status = 'approved' then false else active end,
    review_note = case when en_changed and review_status = 'approved' then null else review_note end
  where id = p_id;
  return jsonb_build_object('ok', true, 'review', en_changed and p.review_status = 'approved',
    'message', case when en_changed and p.review_status = 'approved' then 'Teks English dihantar untuk semakan. Produk disembunyikan sementara sehingga diluluskan.' else 'Pratonton & teks English disimpan.' end);
end $$;
grant execute on function public.seller_product_media(uuid, text[], text, text, text, text) to authenticated;

