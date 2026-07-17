-- Fix 1: checkout_order — use authoritative price + branch authz
CREATE OR REPLACE FUNCTION public.checkout_order(_branch_id uuid, _payment_method text, _items jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  _order_id uuid;
  _item jsonb;
  _total numeric(12,2) := 0;
  _qty integer;
  _stock integer;
  _unit_price numeric(12,2);
  _product_name text;
begin
  if not public.is_staff() then raise exception 'Not authorized'; end if;

  -- Branch isolation: only admins/managers can write to another branch
  if _branch_id is distinct from public.current_branch()
     and not public.has_role(auth.uid(),'admin')
     and not public.has_role(auth.uid(),'manager') then
    raise exception 'Not authorized for this branch';
  end if;

  insert into public.orders (branch_id, cashier_id, total, payment_method)
  values (_branch_id, auth.uid(), 0, coalesce(_payment_method,'cash'))
  returning id into _order_id;

  for _item in select * from jsonb_array_elements(_items) loop
    _qty := (_item->>'quantity')::int;
    if _qty is null or _qty <= 0 then
      raise exception 'Invalid quantity';
    end if;

    -- Authoritative price + name from products table; ignore client-supplied values
    select price, name into _unit_price, _product_name
      from public.products where id = (_item->>'product_id')::uuid;
    if _unit_price is null then
      raise exception 'Unknown product %', _item->>'product_id';
    end if;

    select quantity into _stock from public.branch_inventory
      where branch_id = _branch_id and product_id = (_item->>'product_id')::uuid for update;
    if _stock is null or _stock < _qty then
      raise exception 'Insufficient stock for product %', _product_name;
    end if;

    insert into public.order_items (order_id, product_id, product_name, quantity, unit_price, line_total)
    values (_order_id, (_item->>'product_id')::uuid, _product_name, _qty, _unit_price, _unit_price * _qty);

    update public.branch_inventory
      set quantity = quantity - _qty, updated_at = now()
      where branch_id = _branch_id and product_id = (_item->>'product_id')::uuid;

    _total := _total + _unit_price * _qty;
  end loop;

  update public.orders set total = _total where id = _order_id;
  return _order_id;
end;
$function$;

-- Fix 2: expenses INSERT must be branch-scoped (admins/managers may override)
DROP POLICY IF EXISTS "staff insert expenses" ON public.expenses;
CREATE POLICY "staff insert expenses" ON public.expenses
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_staff() AND (
      branch_id = public.current_branch()
      OR public.has_role(auth.uid(),'admin')
      OR public.has_role(auth.uid(),'manager')
    )
  );