
-- Enum for roles
create type public.app_role as enum ('admin','manager','cashier');

-- Branches
create table public.branches (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text,
  phone text,
  created_at timestamptz not null default now()
);

-- Profiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  branch_id uuid references public.branches(id) on delete set null,
  created_at timestamptz not null default now()
);

-- User roles
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  unique(user_id, role)
);

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.user_roles where user_id = _user_id and role = _role);
$$;

create or replace function public.current_branch()
returns uuid language sql stable security definer set search_path = public as $$
  select branch_id from public.profiles where id = auth.uid();
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.user_roles where user_id = auth.uid());
$$;

-- Categories
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

-- Products
create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sku text unique,
  category_id uuid references public.categories(id) on delete set null,
  price numeric(12,2) not null default 0,
  cost numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);

-- Branch inventory
create table public.branch_inventory (
  branch_id uuid not null references public.branches(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  quantity integer not null default 0,
  reorder_level integer not null default 5,
  updated_at timestamptz not null default now(),
  primary key (branch_id, product_id)
);

-- Orders
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  cashier_id uuid references auth.users(id),
  total numeric(12,2) not null default 0,
  payment_method text not null default 'cash',
  status text not null default 'completed',
  created_at timestamptz not null default now()
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id),
  product_name text not null,
  quantity integer not null,
  unit_price numeric(12,2) not null,
  line_total numeric(12,2) not null
);

-- Suppliers
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  email text,
  notes text,
  created_at timestamptz not null default now()
);

create table public.supplier_purchases (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  date date not null default current_date,
  total numeric(12,2) not null default 0,
  paid numeric(12,2) not null default 0,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.supplier_purchases(id) on delete cascade,
  product_id uuid not null references public.products(id),
  quantity integer not null,
  unit_cost numeric(12,2) not null,
  line_total numeric(12,2) not null
);

create table public.credits (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  amount numeric(12,2) not null,
  due_date date,
  status text not null default 'open',
  note text,
  created_at timestamptz not null default now()
);

-- Allocations (branch transfers)
create table public.allocations (
  id uuid primary key default gen_random_uuid(),
  from_branch uuid not null references public.branches(id),
  to_branch uuid not null references public.branches(id),
  product_id uuid not null references public.products(id),
  quantity integer not null check (quantity > 0),
  status text not null default 'pending',
  requested_by uuid references auth.users(id),
  note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

-- Staff (HR records, may or may not have auth user)
create table public.staff (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  role text,
  branch_id uuid references public.branches(id) on delete set null,
  phone text,
  email text,
  hire_date date,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  category text not null,
  amount numeric(12,2) not null,
  note text,
  date date not null default current_date,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  type text not null,
  title text not null,
  body text,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

-- GRANTS
grant select, insert, update, delete on
  public.branches, public.profiles, public.user_roles, public.categories,
  public.products, public.branch_inventory, public.orders, public.order_items,
  public.suppliers, public.supplier_purchases, public.purchase_items,
  public.credits, public.allocations, public.staff, public.expenses,
  public.notifications
to authenticated;
grant all on
  public.branches, public.profiles, public.user_roles, public.categories,
  public.products, public.branch_inventory, public.orders, public.order_items,
  public.suppliers, public.supplier_purchases, public.purchase_items,
  public.credits, public.allocations, public.staff, public.expenses,
  public.notifications
to service_role;

-- RLS
alter table public.branches enable row level security;
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.branch_inventory enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.suppliers enable row level security;
alter table public.supplier_purchases enable row level security;
alter table public.purchase_items enable row level security;
alter table public.credits enable row level security;
alter table public.allocations enable row level security;
alter table public.staff enable row level security;
alter table public.expenses enable row level security;
alter table public.notifications enable row level security;

-- Policies: profiles
create policy "users read own profile" on public.profiles for select to authenticated
  using (id = auth.uid() or public.has_role(auth.uid(),'admin'));
create policy "users update own profile" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy "admin manage profiles" on public.profiles for all to authenticated
  using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
create policy "users insert own profile" on public.profiles for insert to authenticated
  with check (id = auth.uid());

-- Policies: user_roles (admin-only writes; everyone can read their own)
create policy "read own roles" on public.user_roles for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(),'admin'));
create policy "admin manage roles" on public.user_roles for all to authenticated
  using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));

-- Generic helper: any staff member can read; admin/manager can write
-- Branches
create policy "staff read branches" on public.branches for select to authenticated using (public.is_staff());
create policy "admin write branches" on public.branches for all to authenticated
  using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));

-- Categories, Products: staff read, admin/manager write
create policy "staff read categories" on public.categories for select to authenticated using (public.is_staff());
create policy "mgr write categories" on public.categories for all to authenticated
  using (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager'))
  with check (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager'));

create policy "staff read products" on public.products for select to authenticated using (public.is_staff());
create policy "mgr write products" on public.products for all to authenticated
  using (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager'))
  with check (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager'));

-- Inventory: staff read, admin/manager write
create policy "staff read inventory" on public.branch_inventory for select to authenticated using (public.is_staff());
create policy "mgr write inventory" on public.branch_inventory for all to authenticated
  using (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager'))
  with check (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager'));

-- Orders: staff read scoped to branch (admin all), insert by any staff
create policy "staff read orders" on public.orders for select to authenticated
  using (public.has_role(auth.uid(),'admin') or branch_id = public.current_branch());
create policy "staff insert orders" on public.orders for insert to authenticated
  with check (public.is_staff());
create policy "admin update orders" on public.orders for update to authenticated
  using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));

create policy "staff read order_items" on public.order_items for select to authenticated using (public.is_staff());
create policy "staff insert order_items" on public.order_items for insert to authenticated with check (public.is_staff());

-- Suppliers / purchases / credits: staff read, admin/manager write
create policy "staff read suppliers" on public.suppliers for select to authenticated using (public.is_staff());
create policy "mgr write suppliers" on public.suppliers for all to authenticated
  using (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager'))
  with check (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager'));

create policy "staff read purchases" on public.supplier_purchases for select to authenticated using (public.is_staff());
create policy "mgr write purchases" on public.supplier_purchases for all to authenticated
  using (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager'))
  with check (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager'));

create policy "staff read purchase_items" on public.purchase_items for select to authenticated using (public.is_staff());
create policy "mgr write purchase_items" on public.purchase_items for all to authenticated
  using (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager'))
  with check (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager'));

create policy "staff read credits" on public.credits for select to authenticated using (public.is_staff());
create policy "mgr write credits" on public.credits for all to authenticated
  using (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager'))
  with check (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager'));

-- Allocations: staff read, staff request, admin/manager approve
create policy "staff read allocations" on public.allocations for select to authenticated using (public.is_staff());
create policy "staff insert allocations" on public.allocations for insert to authenticated with check (public.is_staff());
create policy "mgr update allocations" on public.allocations for update to authenticated
  using (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager'))
  with check (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager'));

-- Staff & expenses
create policy "staff read staff" on public.staff for select to authenticated using (public.is_staff());
create policy "mgr write staff" on public.staff for all to authenticated
  using (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager'))
  with check (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager'));

create policy "staff read expenses" on public.expenses for select to authenticated using (public.is_staff());
create policy "staff insert expenses" on public.expenses for insert to authenticated with check (public.is_staff());
create policy "mgr update expenses" on public.expenses for all to authenticated
  using (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager'))
  with check (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager'));

-- Notifications: user reads/writes own
create policy "user read own notifs" on public.notifications for select to authenticated using (user_id = auth.uid());
create policy "user update own notifs" on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "admin write notifs" on public.notifications for all to authenticated
  using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));

-- Trigger: auto-create profile + default cashier role on signup
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name) values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.email));
  -- First user becomes admin; otherwise cashier
  if (select count(*) from public.user_roles) = 0 then
    insert into public.user_roles (user_id, role) values (new.id, 'admin');
  else
    insert into public.user_roles (user_id, role) values (new.id, 'cashier');
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- Checkout function: atomic order + items + stock deduction
create or replace function public.checkout_order(
  _branch_id uuid,
  _payment_method text,
  _items jsonb
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  _order_id uuid;
  _item jsonb;
  _total numeric(12,2) := 0;
  _qty integer;
  _stock integer;
begin
  if not public.is_staff() then raise exception 'Not authorized'; end if;

  insert into public.orders (branch_id, cashier_id, total, payment_method)
  values (_branch_id, auth.uid(), 0, coalesce(_payment_method,'cash'))
  returning id into _order_id;

  for _item in select * from jsonb_array_elements(_items) loop
    _qty := (_item->>'quantity')::int;
    select quantity into _stock from public.branch_inventory
      where branch_id = _branch_id and product_id = (_item->>'product_id')::uuid for update;
    if _stock is null or _stock < _qty then
      raise exception 'Insufficient stock for product %', _item->>'product_id';
    end if;

    insert into public.order_items (order_id, product_id, product_name, quantity, unit_price, line_total)
    values (
      _order_id,
      (_item->>'product_id')::uuid,
      _item->>'product_name',
      _qty,
      (_item->>'unit_price')::numeric,
      (_item->>'unit_price')::numeric * _qty
    );

    update public.branch_inventory
      set quantity = quantity - _qty, updated_at = now()
      where branch_id = _branch_id and product_id = (_item->>'product_id')::uuid;

    _total := _total + (_item->>'unit_price')::numeric * _qty;
  end loop;

  update public.orders set total = _total where id = _order_id;
  return _order_id;
end;
$$;

-- Approve allocation: transfer stock between branches atomically
create or replace function public.approve_allocation(_allocation_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  _a public.allocations%rowtype;
  _stock integer;
begin
  if not (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager')) then
    raise exception 'Not authorized';
  end if;
  select * into _a from public.allocations where id = _allocation_id for update;
  if _a.status <> 'pending' then raise exception 'Already resolved'; end if;

  select quantity into _stock from public.branch_inventory
    where branch_id = _a.from_branch and product_id = _a.product_id for update;
  if _stock is null or _stock < _a.quantity then raise exception 'Insufficient stock'; end if;

  update public.branch_inventory
    set quantity = quantity - _a.quantity, updated_at = now()
    where branch_id = _a.from_branch and product_id = _a.product_id;

  insert into public.branch_inventory (branch_id, product_id, quantity)
  values (_a.to_branch, _a.product_id, _a.quantity)
  on conflict (branch_id, product_id)
  do update set quantity = public.branch_inventory.quantity + excluded.quantity, updated_at = now();

  update public.allocations set status = 'approved', resolved_at = now() where id = _allocation_id;
end;
$$;

-- Seed data
insert into public.branches (name, address) values
  ('Downtown', '123 Main St'),
  ('Westside', '456 West Ave');

insert into public.categories (name) values
  ('Beverages'), ('Snacks'), ('Bakery'), ('Dairy'), ('Household');
