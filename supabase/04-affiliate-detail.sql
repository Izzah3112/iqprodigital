-- =====================================================================
-- IQ Pro Digital — 04 · Admin: butang "Semak" affiliate (detail penuh)
-- Jalankan SELEPAS 01, 02 dan 03.
-- ⚠ Andaian lajur (sama seperti demo). Jika nama lajur anda berbeza, ubah di sini:
--   affiliates(id, user_id, code, status, full_name, email, phone, promo_channel, clicks, bank_name, bank_account_name,
--              bank_account_no, bank_account_last4, bank_verified, suspended_reason, created_at, approved_at,
--              membership_paid_at, membership_expires_at, access_cutoff)
--   commissions(affiliate_id, order_id, order_no, base_sen, rate_pct, amount_sen, status, payout_id, note, items, created_at, mature_at)
--   payouts(affiliate_id, amount_sen, status, ref, created_at)
--   orders(user_id, affiliate_id, status, total_sen, self_referral, order_type, order_no, paid_at, created_at)
-- =====================================================================

create or replace function public.admin_affiliate_detail(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a affiliates; is_active boolean;
begin
  perform iq_need_admin();
  select * into a from affiliates where id = p_id;
  if not found then raise exception 'Affiliate tidak ditemui.'; end if;
  is_active := a.membership_expires_at is not null and a.membership_expires_at > now();

  return jsonb_build_object(
    'affiliate', to_jsonb(a),   -- admin nampak no. akaun penuh
    'stats', (
      select jsonb_build_object(
        'clicks', coalesce(a.clicks, 0),
        'orders', count(*) filter (where o.status = 'paid'),
        'refunds', count(*) filter (where o.status = 'refunded'),
        'sales_sen', coalesce(sum(o.total_sen) filter (where o.status = 'paid'), 0),
        'conversion', case when coalesce(a.clicks, 0) > 0 then round(count(*) filter (where o.status = 'paid') * 100.0 / a.clicks, 1) else 0 end,
        'seller_orders', count(*) filter (where o.status = 'paid' and exists (
            select 1 from order_items oi join products p on p.id = oi.product_id where oi.order_id = o.id and p.seller_id is not null)),
        'self_orders', (select count(*) from orders x where x.user_id = a.user_id and coalesce(x.self_referral, false)),
        'pending_sen', (select coalesce(sum(amount_sen), 0) from commissions where affiliate_id = a.id and status = 'pending'),
        'approved_sen', (select coalesce(sum(amount_sen), 0) from commissions where affiliate_id = a.id and status = 'approved' and payout_id is null),
        'paid_sen', (select coalesce(sum(amount_sen), 0) from commissions where affiliate_id = a.id and status = 'paid'),
        'cancelled_sen', (select coalesce(sum(amount_sen), 0) from commissions where affiliate_id = a.id and status = 'cancelled'))
      from orders o
      where o.affiliate_id = a.id and o.status in ('paid', 'refunded') and not coalesce(o.self_referral, false)),
    'membership', jsonb_build_object(
      'active', is_active,
      'paid_at', a.membership_paid_at, 'expires_at', a.membership_expires_at, 'access_cutoff', a.access_cutoff,
      'days_left', case when is_active then ceil(extract(epoch from (a.membership_expires_at - now())) / 86400)::int else 0 end,
      'access_count', case when is_active then (select count(*) from products p where p.active and p.kind <> 'bundle' and p.seller_id is null and p.created_at <= a.access_cutoff) else 0 end,
      'payments', coalesce((select jsonb_agg(jsonb_build_object('order_no', o.order_no, 'total_sen', o.total_sen, 'status', o.status, 'paid_at', coalesce(o.paid_at, o.created_at)) order by o.created_at desc)
                  from orders o where o.user_id = a.user_id and o.order_type = 'membership'), '[]')),
    'commissions', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at desc)
                  from (select * from commissions where affiliate_id = a.id order by created_at desc limit 20) c), '[]'),
    'payouts', coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc) from payouts p where p.affiliate_id = a.id), '[]'));
end $$;

grant execute on function public.admin_affiliate_detail(uuid) to authenticated;
