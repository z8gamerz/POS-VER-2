
-- 1. purchase_items: selling_price
ALTER TABLE public.purchase_items ADD COLUMN IF NOT EXISTS selling_price numeric(12,2) NOT NULL DEFAULT 0;

-- 2. suppliers: richer directory fields
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS address text;
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS contact_person text;

-- 3. order_payments
CREATE TABLE IF NOT EXISTS public.order_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  method text NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_payments_order_id_idx ON public.order_payments(order_id);
GRANT SELECT, INSERT ON public.order_payments TO authenticated;
GRANT ALL ON public.order_payments TO service_role;
ALTER TABLE public.order_payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "staff read order_payments" ON public.order_payments;
CREATE POLICY "staff read order_payments" ON public.order_payments FOR SELECT TO authenticated USING (public.is_staff());
DROP POLICY IF EXISTS "staff insert order_payments" ON public.order_payments;
CREATE POLICY "staff insert order_payments" ON public.order_payments FOR INSERT TO authenticated WITH CHECK (public.is_staff());

-- 4. record_purchase RPC
CREATE OR REPLACE FUNCTION public.record_purchase(
  _supplier_id uuid,
  _branch_id uuid,
  _date date,
  _paid numeric,
  _note text,
  _items jsonb
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  _purchase_id uuid;
  _item jsonb;
  _total numeric(12,2) := 0;
  _qty int;
  _cost numeric(12,2);
  _sell numeric(12,2);
  _pid uuid;
  _branch_cur text;
  _rate numeric(18,8);
BEGIN
  IF NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF _items IS NULL OR jsonb_array_length(_items) = 0 THEN RAISE EXCEPTION 'No items'; END IF;

  SELECT currency_code INTO _branch_cur FROM public.branches WHERE id = _branch_id;
  SELECT rate_to_base INTO _rate FROM public.currencies WHERE code = _branch_cur;

  INSERT INTO public.supplier_purchases (supplier_id, branch_id, date, total, paid, note, created_by, currency_code, fx_rate_to_base)
  VALUES (_supplier_id, _branch_id, COALESCE(_date, CURRENT_DATE), 0, COALESCE(_paid,0), NULLIF(_note,''), auth.uid(), COALESCE(_branch_cur,'PHP'), COALESCE(_rate,1))
  RETURNING id INTO _purchase_id;

  FOR _item IN SELECT * FROM jsonb_array_elements(_items) LOOP
    _pid := (_item->>'product_id')::uuid;
    _qty := (_item->>'quantity')::int;
    _cost := COALESCE((_item->>'unit_cost')::numeric, 0);
    _sell := COALESCE((_item->>'selling_price')::numeric, 0);
    IF _pid IS NULL OR _qty IS NULL OR _qty <= 0 THEN RAISE EXCEPTION 'Invalid line item'; END IF;
    IF _cost < 0 OR _sell < 0 THEN RAISE EXCEPTION 'Invalid amount'; END IF;

    INSERT INTO public.purchase_items (purchase_id, product_id, quantity, unit_cost, selling_price, line_total)
    VALUES (_purchase_id, _pid, _qty, _cost, _sell, _cost * _qty);

    INSERT INTO public.branch_inventory (branch_id, product_id, quantity)
    VALUES (_branch_id, _pid, _qty)
    ON CONFLICT (branch_id, product_id)
    DO UPDATE SET quantity = public.branch_inventory.quantity + EXCLUDED.quantity, updated_at = now();

    UPDATE public.products SET cost = _cost, price = _sell WHERE id = _pid;

    _total := _total + _cost * _qty;
  END LOOP;

  UPDATE public.supplier_purchases SET total = _total WHERE id = _purchase_id;

  IF COALESCE(_paid,0) < _total THEN
    INSERT INTO public.credits (supplier_id, amount, note, status)
    VALUES (_supplier_id, _total - COALESCE(_paid,0), 'Unpaid balance from purchase '||_purchase_id::text, 'open');
  END IF;

  RETURN _purchase_id;
END;
$$;

-- 5. checkout_order with split payment + tab amount
DROP FUNCTION IF EXISTS public.checkout_order(uuid, text, jsonb);
DROP FUNCTION IF EXISTS public.checkout_order(uuid, text, jsonb, uuid, numeric);

CREATE OR REPLACE FUNCTION public.checkout_order(
  _branch_id uuid,
  _payment_method text,
  _items jsonb,
  _customer_id uuid DEFAULT NULL,
  _store_credit_amount numeric DEFAULT 0,
  _payments jsonb DEFAULT NULL,
  _tab_amount numeric DEFAULT 0
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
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
  _store_avail numeric(12,2);
  _pay jsonb;
  _paid_sum numeric(12,2) := 0;
  _final_method text;
BEGIN
  IF NOT public.is_staff() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF _branch_id IS DISTINCT FROM public.current_branch()
     AND NOT public.has_role(auth.uid(),'admin')
     AND NOT public.has_role(auth.uid(),'manager') THEN
    RAISE EXCEPTION 'Not authorized for this branch';
  END IF;

  SELECT currency_code INTO _branch_currency FROM public.branches WHERE id = _branch_id;
  SELECT rate_to_base INTO _rate FROM public.currencies WHERE code = _branch_currency;

  _final_method := COALESCE(_payment_method,'cash');
  IF _payments IS NOT NULL AND jsonb_array_length(_payments) > 1 THEN _final_method := 'split';
  ELSIF COALESCE(_tab_amount,0) > 0 AND (_payments IS NULL OR jsonb_array_length(_payments) = 0) THEN _final_method := 'tab';
  END IF;

  INSERT INTO public.orders (branch_id, cashier_id, total, payment_method, currency_code, fx_rate_to_base, customer_id, status)
  VALUES (_branch_id, auth.uid(), 0, _final_method, _branch_currency, COALESCE(_rate,1), _customer_id, 'completed')
  RETURNING id INTO _order_id;

  FOR _item IN SELECT * FROM jsonb_array_elements(_items) LOOP
    _qty := (_item->>'quantity')::int;
    IF _qty IS NULL OR _qty <= 0 THEN RAISE EXCEPTION 'Invalid quantity'; END IF;
    SELECT price, cost, name INTO _unit_price, _unit_cost, _product_name
      FROM public.products WHERE id = (_item->>'product_id')::uuid;
    IF _unit_price IS NULL THEN RAISE EXCEPTION 'Unknown product %', _item->>'product_id'; END IF;
    SELECT quantity INTO _stock FROM public.branch_inventory
      WHERE branch_id = _branch_id AND product_id = (_item->>'product_id')::uuid FOR UPDATE;
    IF _stock IS NULL OR _stock < _qty THEN RAISE EXCEPTION 'Insufficient stock for %', _product_name; END IF;
    INSERT INTO public.order_items (order_id, product_id, product_name, quantity, unit_price, unit_cost, line_total)
    VALUES (_order_id, (_item->>'product_id')::uuid, _product_name, _qty, _unit_price, COALESCE(_unit_cost,0), _unit_price * _qty);
    UPDATE public.branch_inventory SET quantity = quantity - _qty, updated_at = now()
      WHERE branch_id = _branch_id AND product_id = (_item->>'product_id')::uuid;
    _total := _total + _unit_price * _qty;
  END LOOP;

  UPDATE public.orders SET total = _total WHERE id = _order_id;

  -- Split payments breakdown
  IF _payments IS NOT NULL AND jsonb_array_length(_payments) > 0 THEN
    FOR _pay IN SELECT * FROM jsonb_array_elements(_payments) LOOP
      IF COALESCE((_pay->>'amount')::numeric,0) > 0 THEN
        INSERT INTO public.order_payments (order_id, method, amount)
        VALUES (_order_id, COALESCE(_pay->>'method','cash'), (_pay->>'amount')::numeric);
        _paid_sum := _paid_sum + (_pay->>'amount')::numeric;
      END IF;
    END LOOP;
  END IF;

  -- Store credit redemption (deducted from total)
  IF COALESCE(_store_credit_amount,0) > 0 THEN
    IF _customer_id IS NULL THEN RAISE EXCEPTION 'Customer required for store credit'; END IF;
    SELECT COALESCE(sum(balance),0) INTO _store_avail FROM public.customer_credits
      WHERE customer_id = _customer_id AND type='store' AND status IN ('open','partial');
    IF _store_avail < _store_credit_amount THEN RAISE EXCEPTION 'Insufficient store credit'; END IF;
    DECLARE _remaining numeric(12,2) := _store_credit_amount; _row record; _take numeric(12,2);
    BEGIN
      FOR _row IN SELECT id, balance FROM public.customer_credits
        WHERE customer_id = _customer_id AND type='store' AND status IN ('open','partial')
        ORDER BY created_at ASC FOR UPDATE
      LOOP
        EXIT WHEN _remaining <= 0;
        _take := LEAST(_row.balance, _remaining);
        INSERT INTO public.customer_credit_payments (customer_credit_id, amount, method, recorded_by, note)
        VALUES (_row.id, _take, 'redeem', auth.uid(), 'Redeemed at POS for order '||_order_id::text);
        UPDATE public.customer_credits
          SET balance = balance - _take,
              status = CASE WHEN balance - _take <= 0 THEN 'paid' ELSE 'partial' END
          WHERE id = _row.id;
        _remaining := _remaining - _take;
      END LOOP;
    END;
    _paid_sum := _paid_sum + _store_credit_amount;
  END IF;

  -- Tab for remainder
  IF COALESCE(_tab_amount,0) > 0 THEN
    IF _customer_id IS NULL THEN RAISE EXCEPTION 'Customer required for tab'; END IF;
    INSERT INTO public.customer_credits (customer_id, branch_id, type, original_amount, balance, currency_code, order_id, status, created_by, note)
    VALUES (_customer_id, _branch_id, 'tab', _tab_amount, _tab_amount, _branch_currency, _order_id, 'open', auth.uid(), 'POS sale on tab');
  -- Backward-compat: legacy "tab" single-method payment when no split provided
  ELSIF (_payments IS NULL OR jsonb_array_length(_payments) = 0) AND _payment_method = 'tab' THEN
    IF _customer_id IS NULL THEN RAISE EXCEPTION 'Customer required for tab'; END IF;
    INSERT INTO public.customer_credits (customer_id, branch_id, type, original_amount, balance, currency_code, order_id, status, created_by, note)
    VALUES (_customer_id, _branch_id, 'tab', _total, _total, _branch_currency, _order_id, 'open', auth.uid(), 'POS sale on tab');
  END IF;

  RETURN _order_id;
END;
$$;
