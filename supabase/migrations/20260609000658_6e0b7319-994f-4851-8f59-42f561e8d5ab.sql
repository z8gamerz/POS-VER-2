
REVOKE SELECT ON public.products FROM anon;
GRANT SELECT (id, name, description, sku, price, image_url, category_id, is_public, created_at) ON public.products TO anon;

DROP POLICY IF EXISTS "staff insert order_items" ON public.order_items;

DROP POLICY IF EXISTS "staff read order_items" ON public.order_items;
CREATE POLICY "staff read order_items" ON public.order_items FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(),'admin')
  OR EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id = order_items.order_id
      AND (o.branch_id = public.current_branch() OR public.has_role(auth.uid(),'manager'))
  )
);

DROP POLICY IF EXISTS "staff insert orders" ON public.orders;
CREATE POLICY "staff insert orders" ON public.orders FOR INSERT TO authenticated
WITH CHECK (
  public.is_staff() AND (
    branch_id = public.current_branch()
    OR public.has_role(auth.uid(),'admin')
    OR public.has_role(auth.uid(),'manager')
  )
);

DROP POLICY IF EXISTS "branch_inventory public read" ON public.branch_inventory;
CREATE POLICY "branch_inventory public read" ON public.branch_inventory FOR SELECT TO anon
USING (
  EXISTS (SELECT 1 FROM public.branches b WHERE b.id = branch_id AND b.is_public = true)
  AND EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.is_public = true)
);

CREATE OR REPLACE FUNCTION public.pnl_summary(_from timestamp with time zone, _to timestamp with time zone, _branch_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare
  _revenue numeric(14,2) := 0; _cogs numeric(14,2) := 0; _expenses numeric(14,2) := 0;
  _orders_count int := 0; _outstanding_tabs numeric(14,2) := 0; _outstanding_supplier numeric(14,2) := 0;
  _by_day jsonb; _by_product jsonb; _by_branch jsonb; _by_method jsonb;
  _is_priv boolean;
begin
  if not public.is_staff() then raise exception 'Not authorized'; end if;
  _is_priv := public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager');
  if not _is_priv then
    if _branch_id is null then _branch_id := public.current_branch();
    elsif _branch_id is distinct from public.current_branch() then raise exception 'Not authorized for this branch'; end if;
  end if;

  select coalesce(sum(o.total * o.fx_rate_to_base),0), coalesce(sum(oi.unit_cost * oi.quantity * o.fx_rate_to_base),0), count(distinct o.id)
    into _revenue, _cogs, _orders_count
  from public.orders o left join public.order_items oi on oi.order_id = o.id
  where o.created_at >= _from and o.created_at < _to and o.status <> 'cancelled'
    and (_branch_id is null or o.branch_id = _branch_id);

  select coalesce(sum(e.amount * e.fx_rate_to_base),0) into _expenses
  from public.expenses e where e.date >= _from::date and e.date < _to::date
    and (_branch_id is null or e.branch_id = _branch_id);

  select coalesce(sum(cc.balance),0) into _outstanding_tabs
  from public.customer_credits cc where cc.type='tab' and cc.status in ('open','partial')
    and (_branch_id is null or cc.branch_id = _branch_id);

  select coalesce(sum(c.amount),0) into _outstanding_supplier
  from public.credits c where c.status in ('open','partial');

  select coalesce(jsonb_agg(jsonb_build_object('date', d::date, 'revenue', coalesce(r.rev,0), 'expenses', coalesce(x.exp,0)) order by d), '[]'::jsonb) into _by_day
  from generate_series(_from::date, (_to - interval '1 day')::date, interval '1 day') d
  left join (select date_trunc('day', o.created_at)::date dd, sum(o.total * o.fx_rate_to_base) rev from public.orders o where o.created_at >= _from and o.created_at < _to and o.status<>'cancelled' and (_branch_id is null or o.branch_id = _branch_id) group by 1) r on r.dd = d::date
  left join (select e.date dd, sum(e.amount * e.fx_rate_to_base) exp from public.expenses e where e.date >= _from::date and e.date < _to::date and (_branch_id is null or e.branch_id = _branch_id) group by 1) x on x.dd = d::date;

  select coalesce(jsonb_agg(t.* order by t.revenue desc), '[]'::jsonb) into _by_product from (
    select oi.product_name as name, sum(oi.quantity) as qty, sum(oi.line_total * o.fx_rate_to_base) as revenue
    from public.order_items oi join public.orders o on o.id = oi.order_id
    where o.created_at >= _from and o.created_at < _to and o.status<>'cancelled'
      and (_branch_id is null or o.branch_id = _branch_id)
    group by oi.product_name order by revenue desc limit 5
  ) t;

  select coalesce(jsonb_agg(jsonb_build_object('branch', b.name, 'revenue', coalesce(sub.rev,0)) order by sub.rev desc nulls last), '[]'::jsonb) into _by_branch
  from public.branches b
  left join (select branch_id, sum(total * fx_rate_to_base) rev from public.orders where created_at >= _from and created_at < _to and status<>'cancelled' group by branch_id) sub on sub.branch_id = b.id
  where (_branch_id is null or b.id = _branch_id);

  select coalesce(jsonb_agg(jsonb_build_object('method', method, 'total', total) order by total desc), '[]'::jsonb) into _by_method
  from (select payment_method method, sum(total * fx_rate_to_base) total from public.orders where created_at >= _from and created_at < _to and status<>'cancelled' and (_branch_id is null or branch_id = _branch_id) group by payment_method) m;

  return jsonb_build_object(
    'revenue', _revenue, 'cogs', _cogs, 'gross_profit', _revenue - _cogs,
    'gross_margin', case when _revenue > 0 then round((_revenue - _cogs) / _revenue * 100, 2) else 0 end,
    'expenses', _expenses, 'net_profit', _revenue - _cogs - _expenses,
    'orders_count', _orders_count,
    'avg_ticket', case when _orders_count > 0 then round(_revenue / _orders_count, 2) else 0 end,
    'outstanding_tabs', _outstanding_tabs, 'outstanding_supplier', _outstanding_supplier,
    'by_day', _by_day, 'by_product', _by_product, 'by_branch', _by_branch, 'by_method', _by_method
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_order_status(_order_id uuid, _status text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare _old text; _branch uuid; _row record;
begin
  if not public.is_staff() then raise exception 'Not authorized'; end if;
  if _status not in ('pending','confirmed','fulfilled','completed','cancelled') then raise exception 'Invalid status'; end if;
  select status, branch_id into _old, _branch from public.orders where id = _order_id for update;
  if _old is null then raise exception 'Order not found'; end if;
  if not (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager')) then
    if _branch is distinct from public.current_branch() then raise exception 'Not authorized for this order'; end if;
  end if;
  if _old = 'cancelled' and _status <> 'cancelled' then raise exception 'Cannot reopen cancelled order'; end if;
  if _status = 'cancelled' and _old <> 'cancelled' then
    for _row in select product_id, quantity from public.order_items where order_id = _order_id loop
      update public.branch_inventory set quantity = quantity + _row.quantity, updated_at = now()
        where branch_id = _branch and product_id = _row.product_id;
    end loop;
  end if;
  update public.orders set status = _status where id = _order_id;
end;
$function$;

-- Lock down EXECUTE
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_staff() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.current_branch() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.record_credit_payment(uuid, numeric, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.issue_store_credit(uuid, uuid, numeric, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.approve_allocation(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.set_order_status(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.pnl_summary(timestamptz, timestamptz, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.record_purchase(uuid, uuid, date, numeric, text, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.checkout_order(uuid, text, jsonb, uuid, numeric, jsonb, numeric) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.storefront_branches() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_branch(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_order(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_online_order(text, jsonb, text, text, text, text, text, text, text) TO anon, authenticated;
