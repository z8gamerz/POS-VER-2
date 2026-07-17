
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid=t.oid
                 WHERE t.typname='app_role' AND e.enumlabel='cashier') THEN
    ALTER TYPE public.app_role ADD VALUE 'cashier';
  END IF;
END $$;
COMMIT;

DROP TABLE IF EXISTS public.user_roles CASCADE;

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role, branch_id)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "users read own roles" ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_staff());

DROP FUNCTION IF EXISTS public.has_role(uuid, text) CASCADE;
DROP FUNCTION IF EXISTS public.has_role(uuid, public.app_role) CASCADE;
CREATE FUNCTION public.has_role(_user_id uuid, _role text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role::app_role);
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid());
$$;

INSERT INTO public.user_roles (user_id, role)
SELECT u.id, 'admin'::app_role FROM auth.users u
WHERE lower(u.email) = 'segarrakim29@gmail.com'
ON CONFLICT (user_id, role, branch_id) DO NOTHING;

INSERT INTO public.user_roles (user_id, role)
SELECT u.id, 'cashier'::app_role FROM auth.users u
WHERE NOT EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = u.id)
ON CONFLICT (user_id, role, branch_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email))
  ON CONFLICT (id) DO NOTHING;
  IF lower(NEW.email) = 'segarrakim29@gmail.com' THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin')
    ON CONFLICT (user_id, role, branch_id) DO NOTHING;
  ELSIF (SELECT count(*) FROM public.user_roles) = 0 THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin');
  ELSE
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'cashier');
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Policies
DROP POLICY IF EXISTS "staff read branches" ON public.branches;
CREATE POLICY "staff read branches" ON public.branches FOR SELECT TO authenticated USING (is_staff());
DROP POLICY IF EXISTS "manager write branches" ON public.branches;
CREATE POLICY "manager write branches" ON public.branches FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager'))
  WITH CHECK (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager'));

DROP POLICY IF EXISTS "manager write categories" ON public.categories;
CREATE POLICY "manager write categories" ON public.categories FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager'))
  WITH CHECK (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager'));

DROP POLICY IF EXISTS "manager write suppliers" ON public.suppliers;
CREATE POLICY "manager write suppliers" ON public.suppliers FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager'))
  WITH CHECK (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager'));

DROP POLICY IF EXISTS "manager write credits" ON public.credits;
CREATE POLICY "manager write credits" ON public.credits FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager'))
  WITH CHECK (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager'));

DROP POLICY IF EXISTS "manager write staff" ON public.staff;
CREATE POLICY "manager write staff" ON public.staff FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager'))
  WITH CHECK (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager'));

DROP POLICY IF EXISTS "manager write branch_payment_methods" ON public.branch_payment_methods;
CREATE POLICY "manager write branch_payment_methods" ON public.branch_payment_methods FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager'))
  WITH CHECK (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager'));

DROP POLICY IF EXISTS "admin write app_settings" ON public.app_settings;
CREATE POLICY "admin write app_settings" ON public.app_settings FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin')) WITH CHECK (has_role(auth.uid(),'admin'));

DROP POLICY IF EXISTS "staff read branch_inventory" ON public.branch_inventory;
CREATE POLICY "staff read branch_inventory" ON public.branch_inventory FOR SELECT TO authenticated USING (is_staff());
DROP POLICY IF EXISTS "manager write branch_inventory" ON public.branch_inventory;
CREATE POLICY "manager write branch_inventory" ON public.branch_inventory FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager'))
  WITH CHECK (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager'));

DROP POLICY IF EXISTS "staff read allocations" ON public.allocations;
CREATE POLICY "staff read allocations" ON public.allocations FOR SELECT TO authenticated USING (is_staff());
DROP POLICY IF EXISTS "manager update allocations" ON public.allocations;
CREATE POLICY "manager update allocations" ON public.allocations FOR UPDATE TO authenticated
  USING (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager'))
  WITH CHECK (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager'));
DROP POLICY IF EXISTS "manager delete allocations" ON public.allocations;
CREATE POLICY "manager delete allocations" ON public.allocations FOR DELETE TO authenticated
  USING (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager'));

DROP POLICY IF EXISTS "staff read orders" ON public.orders;
CREATE POLICY "staff read orders" ON public.orders FOR SELECT TO authenticated USING (is_staff());
DROP POLICY IF EXISTS "staff insert orders" ON public.orders;
CREATE POLICY "staff insert orders" ON public.orders FOR INSERT TO authenticated WITH CHECK (is_staff());
DROP POLICY IF EXISTS "manager update orders" ON public.orders;
CREATE POLICY "manager update orders" ON public.orders FOR UPDATE TO authenticated
  USING (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager'))
  WITH CHECK (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager'));
DROP POLICY IF EXISTS "admin delete orders" ON public.orders;
CREATE POLICY "admin delete orders" ON public.orders FOR DELETE TO authenticated USING (has_role(auth.uid(),'admin'));

DROP POLICY IF EXISTS "staff read order_items" ON public.order_items;
CREATE POLICY "staff read order_items" ON public.order_items FOR SELECT TO authenticated USING (is_staff());
DROP POLICY IF EXISTS "staff insert order_items" ON public.order_items;
CREATE POLICY "staff insert order_items" ON public.order_items FOR INSERT TO authenticated WITH CHECK (is_staff());

DROP POLICY IF EXISTS "staff manage customer_credits" ON public.customer_credits;
CREATE POLICY "staff manage customer_credits" ON public.customer_credits FOR ALL TO authenticated
  USING (is_staff()) WITH CHECK (is_staff());

DROP POLICY IF EXISTS "staff manage expenses" ON public.expenses;
CREATE POLICY "staff manage expenses" ON public.expenses FOR ALL TO authenticated
  USING (is_staff()) WITH CHECK (is_staff());

DROP POLICY IF EXISTS "staff read supplier_purchases" ON public.supplier_purchases;
CREATE POLICY "staff read supplier_purchases" ON public.supplier_purchases FOR SELECT TO authenticated USING (is_staff());
DROP POLICY IF EXISTS "manager write supplier_purchases" ON public.supplier_purchases;
CREATE POLICY "manager write supplier_purchases" ON public.supplier_purchases FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager'))
  WITH CHECK (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager'));

DROP POLICY IF EXISTS "manager write supplier_credit_payments" ON public.supplier_credit_payments;
CREATE POLICY "manager write supplier_credit_payments" ON public.supplier_credit_payments FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager'))
  WITH CHECK (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager'));

DROP POLICY IF EXISTS "staff read profiles" ON public.profiles;
CREATE POLICY "staff read profiles" ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR is_staff());

DROP POLICY IF EXISTS "Admin access" ON public.purchases;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.branches TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.categories TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.suppliers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.credits TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.branch_payment_methods TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.branch_inventory TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.allocations TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.orders TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.order_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_credits TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.expenses TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.supplier_purchases TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.supplier_credit_payments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.db_capacity_summary()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _db_size_bytes bigint; _tables jsonb;
BEGIN
  IF NOT (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'manager')) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  SELECT pg_database_size(current_database()) INTO _db_size_bytes;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'table', relname, 'rows', n_live_tup,
    'size_bytes', pg_total_relation_size(c.oid),
    'size_pretty', pg_size_pretty(pg_total_relation_size(c.oid))
  ) ORDER BY pg_total_relation_size(c.oid) DESC), '[]'::jsonb)
  INTO _tables
  FROM pg_stat_user_tables s JOIN pg_class c ON c.oid = s.relid
  WHERE schemaname = 'public';
  RETURN jsonb_build_object(
    'database_size_bytes', _db_size_bytes,
    'database_size_pretty', pg_size_pretty(_db_size_bytes),
    'tables', _tables);
END;
$$;
REVOKE ALL ON FUNCTION public.db_capacity_summary() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.db_capacity_summary() TO authenticated;
