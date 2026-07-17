
-- =========== CURRENCIES & SETTINGS ===========
CREATE TABLE public.currencies (
  code text PRIMARY KEY,
  symbol text NOT NULL,
  name text NOT NULL,
  decimals smallint NOT NULL DEFAULT 2,
  rate_to_base numeric(18,8) NOT NULL DEFAULT 1,
  is_base boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX one_base_currency ON public.currencies ((true)) WHERE is_base;
GRANT SELECT ON public.currencies TO anon, authenticated;
GRANT ALL ON public.currencies TO service_role;
ALTER TABLE public.currencies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "currencies public read" ON public.currencies FOR SELECT USING (true);
CREATE POLICY "currencies admin write" ON public.currencies FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

INSERT INTO public.currencies (code, symbol, name, decimals, rate_to_base, is_base) VALUES
  ('PHP','₱','Philippine Peso',2,1,true),
  ('USD','$','US Dollar',2,0.018,false),
  ('EUR','€','Euro',2,0.016,false);

CREATE TABLE public.app_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  base_currency text NOT NULL DEFAULT 'PHP' REFERENCES public.currencies(code),
  business_name text NOT NULL DEFAULT 'Branch POS Hub',
  tax_rate numeric(5,2) NOT NULL DEFAULT 0,
  receipt_footer text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.app_settings TO anon, authenticated;
GRANT ALL ON public.app_settings TO service_role;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "settings public read" ON public.app_settings FOR SELECT USING (true);
CREATE POLICY "settings admin write" ON public.app_settings FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
INSERT INTO public.app_settings (id) VALUES (1);

-- =========== EXTEND BRANCHES ===========
ALTER TABLE public.branches
  ADD COLUMN slug text UNIQUE,
  ADD COLUMN currency_code text NOT NULL DEFAULT 'PHP' REFERENCES public.currencies(code),
  ADD COLUMN hours text,
  ADD COLUMN is_public boolean NOT NULL DEFAULT false,
  ADD COLUMN description text;

-- Backfill slugs
UPDATE public.branches SET slug = lower(regexp_replace(name, '[^a-zA-Z0-9]+', '-', 'g')) WHERE slug IS NULL;
ALTER TABLE public.branches ALTER COLUMN slug SET NOT NULL;

-- Allow anon to read public branches
CREATE POLICY "branches public read" ON public.branches FOR SELECT TO anon
  USING (is_public = true);

-- =========== EXTEND PRODUCTS ===========
ALTER TABLE public.products
  ADD COLUMN image_url text,
  ADD COLUMN is_public boolean NOT NULL DEFAULT true,
  ADD COLUMN description text;

CREATE POLICY "products public read" ON public.products FOR SELECT TO anon USING (is_public = true);
CREATE POLICY "categories public read" ON public.categories FOR SELECT TO anon USING (true);
CREATE POLICY "branch_inventory public read" ON public.branch_inventory FOR SELECT TO anon USING (true);

-- =========== EXTEND ORDERS ===========
ALTER TABLE public.orders
  ADD COLUMN channel text NOT NULL DEFAULT 'pos' CHECK (channel IN ('pos','online')),
  ADD COLUMN customer_id uuid,
  ADD COLUMN currency_code text NOT NULL DEFAULT 'PHP' REFERENCES public.currencies(code),
  ADD COLUMN fx_rate_to_base numeric(18,8) NOT NULL DEFAULT 1,
  ADD COLUMN delivery_method text CHECK (delivery_method IN ('delivery','pickup')),
  ADD COLUMN delivery_address text,
  ADD COLUMN customer_note text,
  ADD COLUMN confirmation_code text UNIQUE,
  ADD COLUMN customer_name text,
  ADD COLUMN customer_phone text;

-- Expand status set; keep existing 'completed'
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_status_check
  CHECK (status IN ('pending','confirmed','fulfilled','completed','cancelled'));

-- Allow online payment methods
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_payment_method_check;

ALTER TABLE public.order_items
  ADD COLUMN unit_cost numeric(12,2) NOT NULL DEFAULT 0;

ALTER TABLE public.expenses
  ADD COLUMN currency_code text NOT NULL DEFAULT 'PHP' REFERENCES public.currencies(code),
  ADD COLUMN fx_rate_to_base numeric(18,8) NOT NULL DEFAULT 1;

ALTER TABLE public.supplier_purchases
  ADD COLUMN currency_code text NOT NULL DEFAULT 'PHP' REFERENCES public.currencies(code),
  ADD COLUMN fx_rate_to_base numeric(18,8) NOT NULL DEFAULT 1;

-- =========== CUSTOMERS ===========
CREATE TABLE public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  phone text,
  email text,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customers_phone_idx ON public.customers (phone);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customers TO authenticated;
GRANT ALL ON public.customers TO service_role;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff read customers" ON public.customers FOR SELECT TO authenticated USING (public.is_staff());
CREATE POLICY "staff write customers" ON public.customers FOR ALL TO authenticated
  USING (public.is_staff()) WITH CHECK (public.is_staff());

ALTER TABLE public.orders ADD CONSTRAINT orders_customer_fk
  FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;

-- =========== CUSTOMER CREDITS ===========
CREATE TABLE public.customer_credits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id),
  type text NOT NULL CHECK (type IN ('tab','store')),
  original_amount numeric(12,2) NOT NULL,
  balance numeric(12,2) NOT NULL,
  currency_code text NOT NULL DEFAULT 'PHP' REFERENCES public.currencies(code),
  due_date date,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','partial','paid','void')),
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  note text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customer_credits_customer_idx ON public.customer_credits (customer_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_credits TO authenticated;
GRANT ALL ON public.customer_credits TO service_role;
ALTER TABLE public.customer_credits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff read customer_credits" ON public.customer_credits FOR SELECT TO authenticated USING (public.is_staff());
CREATE POLICY "staff write customer_credits" ON public.customer_credits FOR ALL TO authenticated
  USING (public.is_staff()) WITH CHECK (public.is_staff());

CREATE TABLE public.customer_credit_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_credit_id uuid NOT NULL REFERENCES public.customer_credits(id) ON DELETE CASCADE,
  amount numeric(12,2) NOT NULL,
  method text NOT NULL DEFAULT 'cash',
  paid_at timestamptz NOT NULL DEFAULT now(),
  recorded_by uuid,
  note text
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_credit_payments TO authenticated;
GRANT ALL ON public.customer_credit_payments TO service_role;
ALTER TABLE public.customer_credit_payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff read credit pmt" ON public.customer_credit_payments FOR SELECT TO authenticated USING (public.is_staff());
CREATE POLICY "staff write credit pmt" ON public.customer_credit_payments FOR ALL TO authenticated
  USING (public.is_staff()) WITH CHECK (public.is_staff());

-- =========== BRANCH PAYMENT METHODS ===========
CREATE TABLE public.branch_payment_methods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  method text NOT NULL CHECK (method IN ('gcash','maya','bank','cod','pickup','cash','card')),
  display_name text NOT NULL,
  account_name text,
  account_number text,
  instructions text,
  enabled boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.branch_payment_methods TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.branch_payment_methods TO authenticated;
GRANT ALL ON public.branch_payment_methods TO service_role;
ALTER TABLE public.branch_payment_methods ENABLE ROW LEVEL SECURITY;
CREATE POLICY "payment methods public read" ON public.branch_payment_methods FOR SELECT
  USING (enabled = true OR (auth.uid() IS NOT NULL AND public.is_staff()));
CREATE POLICY "payment methods admin write" ON public.branch_payment_methods FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager'))
  WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager'));

-- =========== UPDATE checkout_order TO STAMP COST + SUPPORT NEW PAYMENT METHODS ===========
CREATE OR REPLACE FUNCTION public.checkout_order(
  _branch_id uuid,
  _payment_method text,
  _items jsonb,
  _customer_id uuid DEFAULT NULL,
  _store_credit_amount numeric DEFAULT 0
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare
  _order_id uuid;
  _item jsonb;
  _total numeric(12,2) := 0;
  _qty integer;
  _stock integer;
  _unit_price numeric(12,2);
  _unit_cost numeric(12,2);
  _product_name text;
  _branch_currency text;
  _rate numeric(18,8);
  _base text;
  _store_avail numeric(12,2);
  _credit_id uuid;
begin
  if not public.is_staff() then raise exception 'Not authorized'; end if;

  if _branch_id is distinct from public.current_branch()
     and not public.has_role(auth.uid(),'admin')
     and not public.has_role(auth.uid(),'manager') then
    raise exception 'Not authorized for this branch';
  end if;

  select currency_code into _branch_currency from public.branches where id = _branch_id;
  select base_currency into _base from public.app_settings where id = 1;
  select rate_to_base into _rate from public.currencies where code = _branch_currency;

  insert into public.orders (branch_id, cashier_id, total, payment_method, currency_code, fx_rate_to_base, customer_id, status)
  values (_branch_id, auth.uid(), 0, coalesce(_payment_method,'cash'), _branch_currency, coalesce(_rate,1), _customer_id, 'completed')
  returning id into _order_id;

  for _item in select * from jsonb_array_elements(_items) loop
    _qty := (_item->>'quantity')::int;
    if _qty is null or _qty <= 0 then raise exception 'Invalid quantity'; end if;

    select price, cost, name into _unit_price, _unit_cost, _product_name
      from public.products where id = (_item->>'product_id')::uuid;
    if _unit_price is null then raise exception 'Unknown product %', _item->>'product_id'; end if;

    select quantity into _stock from public.branch_inventory
      where branch_id = _branch_id and product_id = (_item->>'product_id')::uuid for update;
    if _stock is null or _stock < _qty then raise exception 'Insufficient stock for %', _product_name; end if;

    insert into public.order_items (order_id, product_id, product_name, quantity, unit_price, unit_cost, line_total)
    values (_order_id, (_item->>'product_id')::uuid, _product_name, _qty, _unit_price, coalesce(_unit_cost,0), _unit_price * _qty);

    update public.branch_inventory
      set quantity = quantity - _qty, updated_at = now()
      where branch_id = _branch_id and product_id = (_item->>'product_id')::uuid;

    _total := _total + _unit_price * _qty;
  end loop;

  update public.orders set total = _total where id = _order_id;

  -- Handle "tab" payment: create a customer credit for the full amount
  if _payment_method = 'tab' then
    if _customer_id is null then raise exception 'Customer required for tab'; end if;
    insert into public.customer_credits (customer_id, branch_id, type, original_amount, balance, currency_code, order_id, status, created_by, note)
    values (_customer_id, _branch_id, 'tab', _total, _total, _branch_currency, _order_id, 'open', auth.uid(), 'POS sale on tab');
  end if;

  -- Handle store-credit redemption: deduct from oldest open store credits up to amount
  if coalesce(_store_credit_amount,0) > 0 then
    if _customer_id is null then raise exception 'Customer required for store credit'; end if;
    select coalesce(sum(balance),0) into _store_avail from public.customer_credits
      where customer_id = _customer_id and type = 'store' and status in ('open','partial');
    if _store_avail < _store_credit_amount then raise exception 'Insufficient store credit'; end if;

    declare _remaining numeric(12,2) := _store_credit_amount; _row record; _take numeric(12,2);
    begin
      for _row in select id, balance from public.customer_credits
        where customer_id = _customer_id and type='store' and status in ('open','partial')
        order by created_at asc for update
      loop
        exit when _remaining <= 0;
        _take := least(_row.balance, _remaining);
        insert into public.customer_credit_payments (customer_credit_id, amount, method, recorded_by, note)
        values (_row.id, _take, 'redeem', auth.uid(), 'Redeemed at POS for order '||_order_id::text);
        update public.customer_credits
          set balance = balance - _take,
              status = case when balance - _take <= 0 then 'paid' else 'partial' end
          where id = _row.id;
        _remaining := _remaining - _take;
      end loop;
    end;
  end if;

  return _order_id;
end;
$function$;

-- =========== NEW RPCs ===========
CREATE OR REPLACE FUNCTION public.record_credit_payment(
  _credit_id uuid, _amount numeric, _method text DEFAULT 'cash', _note text DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
declare _bal numeric(12,2);
begin
  if not public.is_staff() then raise exception 'Not authorized'; end if;
  if _amount is null or _amount <= 0 then raise exception 'Invalid amount'; end if;
  select balance into _bal from public.customer_credits where id = _credit_id for update;
  if _bal is null then raise exception 'Credit not found'; end if;
  if _amount > _bal then raise exception 'Amount exceeds balance'; end if;
  insert into public.customer_credit_payments (customer_credit_id, amount, method, recorded_by, note)
    values (_credit_id, _amount, coalesce(_method,'cash'), auth.uid(), _note);
  update public.customer_credits
    set balance = balance - _amount,
        status = case when balance - _amount <= 0 then 'paid' else 'partial' end
    where id = _credit_id;
end;
$$;

CREATE OR REPLACE FUNCTION public.issue_store_credit(
  _customer_id uuid, _branch_id uuid, _amount numeric, _note text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
declare _id uuid; _cur text;
begin
  if not public.is_staff() then raise exception 'Not authorized'; end if;
  if _amount is null or _amount <= 0 then raise exception 'Invalid amount'; end if;
  select currency_code into _cur from public.branches where id = _branch_id;
  insert into public.customer_credits (customer_id, branch_id, type, original_amount, balance, currency_code, status, created_by, note)
    values (_customer_id, _branch_id, 'store', _amount, _amount, coalesce(_cur,'PHP'), 'open', auth.uid(), _note)
  returning id into _id;
  return _id;
end;
$$;

-- Online order: anon-callable, validates phone, creates customer if missing
CREATE OR REPLACE FUNCTION public.place_online_order(
  _branch_slug text,
  _items jsonb,
  _customer_name text,
  _customer_phone text,
  _customer_email text,
  _payment_method text,
  _delivery_method text,
  _delivery_address text,
  _customer_note text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
declare
  _branch public.branches%rowtype;
  _customer_id uuid;
  _order_id uuid;
  _code text;
  _item jsonb;
  _qty integer;
  _stock integer;
  _unit_price numeric(12,2);
  _unit_cost numeric(12,2);
  _product_name text;
  _total numeric(12,2) := 0;
  _rate numeric(18,8);
begin
  -- Input validation
  if _customer_name is null or btrim(_customer_name) = '' or length(_customer_name) > 120 then
    raise exception 'Invalid name';
  end if;
  if _customer_phone is null or _customer_phone !~ '^(09[0-9]{9}|\+639[0-9]{9})$' then
    raise exception 'Invalid Philippine mobile number';
  end if;
  if _delivery_method not in ('delivery','pickup') then
    raise exception 'Invalid delivery method';
  end if;
  if _delivery_method = 'delivery' and (_delivery_address is null or btrim(_delivery_address) = '') then
    raise exception 'Delivery address required';
  end if;
  if _payment_method not in ('gcash','maya','bank','cod','pickup','cash') then
    raise exception 'Invalid payment method';
  end if;
  if _items is null or jsonb_array_length(_items) = 0 then
    raise exception 'Cart is empty';
  end if;

  select * into _branch from public.branches where slug = _branch_slug and is_public = true;
  if _branch.id is null then raise exception 'Branch not found'; end if;

  -- Find or create customer (by phone)
  select id into _customer_id from public.customers where phone = _customer_phone limit 1;
  if _customer_id is null then
    insert into public.customers (full_name, phone, email, branch_id)
      values (_customer_name, _customer_phone, _customer_email, _branch.id)
    returning id into _customer_id;
  end if;

  _code := upper(substring(replace(gen_random_uuid()::text,'-','') from 1 for 8));
  select rate_to_base into _rate from public.currencies where code = _branch.currency_code;

  insert into public.orders (branch_id, total, payment_method, status, channel, customer_id,
    currency_code, fx_rate_to_base, delivery_method, delivery_address, customer_note,
    confirmation_code, customer_name, customer_phone)
  values (_branch.id, 0, _payment_method, 'pending', 'online', _customer_id,
    _branch.currency_code, coalesce(_rate,1), _delivery_method, _delivery_address, _customer_note,
    _code, _customer_name, _customer_phone)
  returning id into _order_id;

  for _item in select * from jsonb_array_elements(_items) loop
    _qty := (_item->>'quantity')::int;
    if _qty is null or _qty <= 0 then raise exception 'Invalid quantity'; end if;

    select price, cost, name into _unit_price, _unit_cost, _product_name
      from public.products where id = (_item->>'product_id')::uuid and is_public = true;
    if _unit_price is null then raise exception 'Unavailable product'; end if;

    select quantity into _stock from public.branch_inventory
      where branch_id = _branch.id and product_id = (_item->>'product_id')::uuid for update;
    if _stock is null or _stock < _qty then raise exception 'Insufficient stock for %', _product_name; end if;

    insert into public.order_items (order_id, product_id, product_name, quantity, unit_price, unit_cost, line_total)
    values (_order_id, (_item->>'product_id')::uuid, _product_name, _qty, _unit_price, coalesce(_unit_cost,0), _unit_price * _qty);

    update public.branch_inventory set quantity = quantity - _qty, updated_at = now()
      where branch_id = _branch.id and product_id = (_item->>'product_id')::uuid;

    _total := _total + _unit_price * _qty;
  end loop;

  update public.orders set total = _total where id = _order_id;

  return jsonb_build_object('order_id', _order_id, 'confirmation_code', _code, 'total', _total, 'currency', _branch.currency_code);
end;
$$;

GRANT EXECUTE ON FUNCTION public.place_online_order(text,jsonb,text,text,text,text,text,text,text) TO anon, authenticated;

-- Cancel online order — returns stock
CREATE OR REPLACE FUNCTION public.set_order_status(_order_id uuid, _status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
declare _old text; _branch uuid; _row record;
begin
  if not public.is_staff() then raise exception 'Not authorized'; end if;
  if _status not in ('pending','confirmed','fulfilled','completed','cancelled') then
    raise exception 'Invalid status';
  end if;
  select status, branch_id into _old, _branch from public.orders where id = _order_id for update;
  if _old is null then raise exception 'Order not found'; end if;
  if _old = 'cancelled' and _status <> 'cancelled' then raise exception 'Cannot reopen cancelled order'; end if;

  if _status = 'cancelled' and _old <> 'cancelled' then
    for _row in select product_id, quantity from public.order_items where order_id = _order_id loop
      update public.branch_inventory
        set quantity = quantity + _row.quantity, updated_at = now()
        where branch_id = _branch and product_id = _row.product_id;
    end loop;
  end if;

  update public.orders set status = _status where id = _order_id;
end;
$$;

-- Public storefront fetch (anonymous-friendly RPC returning a coherent payload)
CREATE OR REPLACE FUNCTION public.storefront_branch(_slug text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
declare _branch public.branches%rowtype; _products jsonb; _methods jsonb; _currency jsonb;
begin
  select * into _branch from public.branches where slug = _slug and is_public = true;
  if _branch.id is null then return null; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'name', p.name, 'description', p.description, 'price', p.price,
    'image_url', p.image_url, 'category', c.name, 'stock', coalesce(bi.quantity,0)
  ) order by p.name), '[]'::jsonb)
  into _products
  from public.products p
  left join public.categories c on c.id = p.category_id
  left join public.branch_inventory bi on bi.product_id = p.id and bi.branch_id = _branch.id
  where p.is_public = true and coalesce(bi.quantity,0) > 0;

  select coalesce(jsonb_agg(jsonb_build_object(
    'method', m.method, 'display_name', m.display_name, 'account_name', m.account_name,
    'account_number', m.account_number, 'instructions', m.instructions
  ) order by m.sort_order), '[]'::jsonb)
  into _methods
  from public.branch_payment_methods m
  where m.branch_id = _branch.id and m.enabled = true;

  select to_jsonb(c.*) into _currency from public.currencies c where c.code = _branch.currency_code;

  return jsonb_build_object(
    'branch', jsonb_build_object(
      'id', _branch.id, 'name', _branch.name, 'slug', _branch.slug,
      'address', _branch.address, 'phone', _branch.phone, 'hours', _branch.hours,
      'description', _branch.description, 'currency_code', _branch.currency_code
    ),
    'products', _products,
    'payment_methods', _methods,
    'currency', _currency
  );
end;
$$;
GRANT EXECUTE ON FUNCTION public.storefront_branch(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.storefront_branches()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'name', b.name, 'slug', b.slug, 'address', b.address,
    'phone', b.phone, 'hours', b.hours, 'description', b.description
  ) order by b.name), '[]'::jsonb)
  from public.branches b where b.is_public = true;
$$;
GRANT EXECUTE ON FUNCTION public.storefront_branches() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.storefront_order(_code text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
declare _o public.orders%rowtype; _b public.branches%rowtype; _items jsonb;
begin
  select * into _o from public.orders where confirmation_code = _code;
  if _o.id is null then return null; end if;
  select * into _b from public.branches where id = _o.branch_id;
  select coalesce(jsonb_agg(jsonb_build_object(
    'name', oi.product_name, 'quantity', oi.quantity, 'unit_price', oi.unit_price, 'line_total', oi.line_total
  )), '[]'::jsonb) into _items from public.order_items oi where oi.order_id = _o.id;
  return jsonb_build_object(
    'confirmation_code', _o.confirmation_code, 'status', _o.status, 'total', _o.total,
    'currency_code', _o.currency_code, 'payment_method', _o.payment_method,
    'delivery_method', _o.delivery_method, 'delivery_address', _o.delivery_address,
    'customer_name', _o.customer_name, 'customer_phone', _o.customer_phone,
    'customer_note', _o.customer_note, 'created_at', _o.created_at,
    'branch', jsonb_build_object('name', _b.name, 'address', _b.address, 'phone', _b.phone, 'slug', _b.slug),
    'items', _items
  );
end;
$$;
GRANT EXECUTE ON FUNCTION public.storefront_order(text) TO anon, authenticated;

-- P&L summary in base currency
CREATE OR REPLACE FUNCTION public.pnl_summary(_from timestamptz, _to timestamptz, _branch_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
declare
  _revenue numeric(14,2) := 0; _cogs numeric(14,2) := 0; _expenses numeric(14,2) := 0;
  _orders_count int := 0; _outstanding_tabs numeric(14,2) := 0; _outstanding_supplier numeric(14,2) := 0;
  _by_day jsonb; _by_product jsonb; _by_branch jsonb; _by_method jsonb;
begin
  if not public.is_staff() then raise exception 'Not authorized'; end if;

  select coalesce(sum(o.total * o.fx_rate_to_base),0), coalesce(sum(oi.unit_cost * oi.quantity * o.fx_rate_to_base),0), count(distinct o.id)
    into _revenue, _cogs, _orders_count
  from public.orders o
  left join public.order_items oi on oi.order_id = o.id
  where o.created_at >= _from and o.created_at < _to
    and o.status <> 'cancelled'
    and (_branch_id is null or o.branch_id = _branch_id);

  select coalesce(sum(e.amount * e.fx_rate_to_base),0) into _expenses
  from public.expenses e
  where e.date >= _from::date and e.date < _to::date
    and (_branch_id is null or e.branch_id = _branch_id);

  select coalesce(sum(cc.balance),0) into _outstanding_tabs
  from public.customer_credits cc where cc.type='tab' and cc.status in ('open','partial')
    and (_branch_id is null or cc.branch_id = _branch_id);

  select coalesce(sum(c.amount),0) into _outstanding_supplier
  from public.credits c where c.status in ('open','partial');

  select coalesce(jsonb_agg(jsonb_build_object('date', d::date, 'revenue', coalesce(r.rev,0), 'expenses', coalesce(x.exp,0))
    order by d), '[]'::jsonb) into _by_day
  from generate_series(_from::date, (_to - interval '1 day')::date, interval '1 day') d
  left join (
    select date_trunc('day', o.created_at)::date dd, sum(o.total * o.fx_rate_to_base) rev
    from public.orders o where o.created_at >= _from and o.created_at < _to and o.status<>'cancelled'
      and (_branch_id is null or o.branch_id = _branch_id)
    group by 1
  ) r on r.dd = d::date
  left join (
    select e.date dd, sum(e.amount * e.fx_rate_to_base) exp
    from public.expenses e where e.date >= _from::date and e.date < _to::date
      and (_branch_id is null or e.branch_id = _branch_id)
    group by 1
  ) x on x.dd = d::date;

  select coalesce(jsonb_agg(t.* order by t.revenue desc), '[]'::jsonb) into _by_product from (
    select oi.product_name as name, sum(oi.quantity) as qty, sum(oi.line_total * o.fx_rate_to_base) as revenue
    from public.order_items oi join public.orders o on o.id = oi.order_id
    where o.created_at >= _from and o.created_at < _to and o.status<>'cancelled'
      and (_branch_id is null or o.branch_id = _branch_id)
    group by oi.product_name order by revenue desc limit 5
  ) t;

  select coalesce(jsonb_agg(jsonb_build_object('branch', b.name, 'revenue', coalesce(sub.rev,0)) order by sub.rev desc nulls last), '[]'::jsonb)
    into _by_branch
  from public.branches b
  left join (
    select branch_id, sum(total * fx_rate_to_base) rev from public.orders
    where created_at >= _from and created_at < _to and status<>'cancelled'
    group by branch_id
  ) sub on sub.branch_id = b.id;

  select coalesce(jsonb_agg(jsonb_build_object('method', method, 'total', total) order by total desc), '[]'::jsonb)
    into _by_method
  from (
    select payment_method method, sum(total * fx_rate_to_base) total
    from public.orders
    where created_at >= _from and created_at < _to and status<>'cancelled'
      and (_branch_id is null or branch_id = _branch_id)
    group by payment_method
  ) m;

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
$$;

-- Seed default payment methods for existing branches
INSERT INTO public.branch_payment_methods (branch_id, method, display_name, instructions, sort_order)
SELECT id, 'cod', 'Cash on Delivery', 'Pay in cash when your order is delivered.', 10 FROM public.branches
UNION ALL
SELECT id, 'pickup', 'Cash on Pickup', 'Pay in cash when you pick up at the branch.', 20 FROM public.branches
UNION ALL
SELECT id, 'gcash', 'GCash', 'Send payment via GCash and upload the proof at the branch.', 30 FROM public.branches;
