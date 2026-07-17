
-- 1) Link credits → supplier_purchases
ALTER TABLE public.credits ADD COLUMN IF NOT EXISTS purchase_id uuid REFERENCES public.supplier_purchases(id) ON DELETE SET NULL;

-- Backfill purchase_id by parsing the note "Unpaid balance from purchase <uuid>"
UPDATE public.credits c
SET purchase_id = sp.id
FROM public.supplier_purchases sp
WHERE c.purchase_id IS NULL
  AND c.note ~ 'Unpaid balance from purchase '
  AND substring(c.note FROM 'Unpaid balance from purchase ([0-9a-fA-F-]{36})')::uuid = sp.id;

-- 2) Payment history table
CREATE TABLE IF NOT EXISTS public.supplier_credit_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  credit_id uuid NOT NULL REFERENCES public.credits(id) ON DELETE CASCADE,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  method text NOT NULL DEFAULT 'cash',
  recorded_by uuid REFERENCES auth.users(id),
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.supplier_credit_payments TO authenticated;
GRANT ALL ON public.supplier_credit_payments TO service_role;
ALTER TABLE public.supplier_credit_payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff read supplier_credit_payments" ON public.supplier_credit_payments FOR SELECT TO authenticated USING (public.is_staff());
CREATE POLICY "mgr write supplier_credit_payments" ON public.supplier_credit_payments FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager'))
  WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager'));

-- 3) Update record_purchase to set purchase_id on opened credit
CREATE OR REPLACE FUNCTION public.record_purchase(_supplier_id uuid, _branch_id uuid, _date date, _paid numeric, _note text, _items jsonb)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _purchase_id uuid; _item jsonb; _total numeric(12,2) := 0;
  _qty int; _cost numeric(12,2); _sell numeric(12,2); _pid uuid;
  _branch_cur text; _rate numeric(18,8);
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
    INSERT INTO public.branch_inventory (branch_id, product_id, quantity) VALUES (_branch_id, _pid, _qty)
    ON CONFLICT (branch_id, product_id) DO UPDATE SET quantity = public.branch_inventory.quantity + EXCLUDED.quantity, updated_at = now();
    UPDATE public.products SET cost = _cost, price = _sell WHERE id = _pid;
    _total := _total + _cost * _qty;
  END LOOP;

  UPDATE public.supplier_purchases SET total = _total WHERE id = _purchase_id;

  IF COALESCE(_paid,0) < _total THEN
    INSERT INTO public.credits (supplier_id, purchase_id, amount, note, status)
    VALUES (_supplier_id, _purchase_id, _total - COALESCE(_paid,0), 'Unpaid balance from purchase '||_purchase_id::text, 'open');
  END IF;

  RETURN _purchase_id;
END;
$function$;

-- 4) Settle supplier credit RPC
CREATE OR REPLACE FUNCTION public.settle_supplier_credit(_credit_id uuid, _amount numeric, _method text DEFAULT 'cash', _note text DEFAULT NULL)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _bal numeric(12,2); _pid uuid;
BEGIN
  IF NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF _amount IS NULL OR _amount <= 0 THEN RAISE EXCEPTION 'Invalid amount'; END IF;
  SELECT amount, purchase_id INTO _bal, _pid FROM public.credits WHERE id = _credit_id FOR UPDATE;
  IF _bal IS NULL THEN RAISE EXCEPTION 'Credit not found'; END IF;
  IF _amount > _bal THEN RAISE EXCEPTION 'Amount exceeds balance'; END IF;

  INSERT INTO public.supplier_credit_payments (credit_id, amount, method, recorded_by, note)
  VALUES (_credit_id, _amount, COALESCE(_method,'cash'), auth.uid(), _note);

  UPDATE public.credits
    SET amount = amount - _amount,
        status = CASE WHEN amount - _amount <= 0 THEN 'settled' ELSE 'partial' END
    WHERE id = _credit_id;

  IF _pid IS NOT NULL THEN
    UPDATE public.supplier_purchases SET paid = paid + _amount WHERE id = _pid;
  END IF;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.settle_supplier_credit(uuid, numeric, text, text) FROM PUBLIC, anon;

-- 5) Branch-scoped RLS for cashiers
-- Helper inline expression: privileged = admin or manager

-- branch_inventory: staff read
DROP POLICY IF EXISTS "staff read inventory" ON public.branch_inventory;
CREATE POLICY "staff read inventory" ON public.branch_inventory FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')
  OR branch_id = public.current_branch()
);

-- expenses: read
DROP POLICY IF EXISTS "staff read expenses" ON public.expenses;
CREATE POLICY "staff read expenses" ON public.expenses FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')
  OR branch_id = public.current_branch()
);

-- supplier_purchases: read
DROP POLICY IF EXISTS "staff read purchases" ON public.supplier_purchases;
CREATE POLICY "staff read purchases" ON public.supplier_purchases FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')
  OR branch_id = public.current_branch()
);

-- purchase_items: read (joined via parent branch)
DROP POLICY IF EXISTS "staff read purchase_items" ON public.purchase_items;
CREATE POLICY "staff read purchase_items" ON public.purchase_items FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')
  OR EXISTS (SELECT 1 FROM public.supplier_purchases sp WHERE sp.id = purchase_items.purchase_id AND sp.branch_id = public.current_branch())
);

-- allocations: read (from or to current branch)
DROP POLICY IF EXISTS "staff read allocations" ON public.allocations;
CREATE POLICY "staff read allocations" ON public.allocations FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')
  OR from_branch = public.current_branch() OR to_branch = public.current_branch()
);

-- customers: read
DROP POLICY IF EXISTS "staff read customers" ON public.customers;
CREATE POLICY "staff read customers" ON public.customers FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')
  OR branch_id IS NULL OR branch_id = public.current_branch()
);

-- customer_credits: read + write
DROP POLICY IF EXISTS "staff read customer_credits" ON public.customer_credits;
CREATE POLICY "staff read customer_credits" ON public.customer_credits FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')
  OR branch_id = public.current_branch()
);
DROP POLICY IF EXISTS "staff write customer_credits" ON public.customer_credits;
CREATE POLICY "staff write customer_credits" ON public.customer_credits FOR ALL TO authenticated
USING (
  public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')
  OR branch_id = public.current_branch()
)
WITH CHECK (
  public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')
  OR branch_id = public.current_branch()
);
