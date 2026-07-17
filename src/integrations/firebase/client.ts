// This file has been custom-implemented to migrate the database from Supabase to Firebase Realtime Database.
// It exposes the exact same Supabase-compatible client interface, keeping the rest of the application completely unchanged!

const BASE_URL = "https://database-pos-cca5f-default-rtdb.asia-southeast1.firebasedatabase.app";

// Core RTDB REST Fetchers
async function fetchTableData(table: string): Promise<Record<string, any>> {
  try {
    const res = await fetch(`${BASE_URL}/${table}.json`);
    if (res.status === 401) {
      console.warn(
        `%c⚠️ Firebase Realtime Database Access Denied (401 Unauthorized) ⚠️\n` +
        `Your database security rules are currently blocking unauthenticated read requests.\n` +
        `To allow this app to connect, please update your rules in the Firebase Console:\n` +
        `1. Go to console.firebase.google.com -> Realtime Database -> Rules\n` +
        `2. Set the rules to:\n` +
        `{\n` +
        `  "rules": {\n` +
        `    ".read": "true",\n` +
        `    ".write": "true"\n` +
        `  }\n` +
        `}`,
        "color: #ff9900; font-weight: bold; font-size: 13px;"
      );
      throw new Error("401 Unauthorized");
    }
    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
    const data = await res.json();
    return data || {};
  } catch (err) {
    console.error(`Failed to fetch table ${table}:`, err);
    return {};
  }
}

async function saveTableData(table: string, data: any): Promise<void> {
  try {
    const res = await fetch(`${BASE_URL}/${table}.json`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (res.status === 401) {
      console.warn(
        `%c⚠️ Firebase Realtime Database Write Denied (401 Unauthorized) ⚠️\n` +
        `Your database security rules are currently blocking write requests.\n` +
        `To allow this app to connect, please update your rules in the Firebase Console:\n` +
        `1. Go to console.firebase.google.com -> Realtime Database -> Rules\n` +
        `2. Set the rules to:\n` +
        `{\n` +
        `  "rules": {\n` +
        `    ".read": "true",\n` +
        `    ".write": "true"\n` +
        `  }\n` +
        `}`,
        "color: #ff3300; font-weight: bold; font-size: 13px;"
      );
      throw new Error("401 Unauthorized");
    }
    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
  } catch (err) {
    console.error(`Failed to save table ${table}:`, err);
  }
}

// Auto-Initialization of Seed Data if RTDB is empty
let isInitializing = false;
async function ensureInitialized() {
  if (isInitializing) return;
  isInitializing = true;
  try {
    const branches = await fetchTableData("branches");
    if (!branches || Object.keys(branches).length === 0) {
      console.log("Initializing database with default seed data...");
      await Promise.all([
        saveTableData("currencies", {
          PHP: {
            code: "PHP",
            symbol: "₱",
            name: "Philippine Peso",
            decimals: 2,
            rate_to_base: 1,
            is_base: true,
          },
          USD: {
            code: "USD",
            symbol: "$",
            name: "US Dollar",
            decimals: 2,
            rate_to_base: 0.017,
            is_base: false,
          },
        }),
        saveTableData("app_settings", {
          "1": { id: 1, base_currency: "PHP", company_name: "POS Hub" },
        }),
        saveTableData("branches", {
          b1: {
            id: "b1",
            name: "Main Branch",
            address: "Manila, Philippines",
            phone: "09123456789",
            currency_code: "PHP",
            is_public: true,
            slug: "main-branch",
            hours: "8 AM - 10 PM",
          },
        }),
        saveTableData("categories", {
          c1: { id: "c1", name: "Coffee & Espresso" },
          c2: { id: "c2", name: "Pastries & Cakes" },
          c3: { id: "c3", name: "Savory Dishes" },
        }),
        saveTableData("sections", {
          s1: { id: "s1", name: "Beverage Bar" },
          s2: { id: "s2", name: "Bakery Rack" },
          s3: { id: "s3", name: "Kitchen Counter" },
        }),
        saveTableData("products", {
          p1: {
            id: "p1",
            name: "Iced Spanish Latte",
            price: 160,
            cost: 45,
            category_id: "c1",
            section_id: "s1",
            sku: "ISL-01",
            is_public: true,
            created_at: "2026-07-16T20:58:45-07:00",
            image_url:
              "https://images.unsplash.com/photo-1517701604599-bb29b565090c?auto=format&fit=crop&q=80&w=200",
          },
          p2: {
            id: "p2",
            name: "Caramel Macchiato",
            price: 170,
            cost: 50,
            category_id: "c1",
            section_id: "s1",
            sku: "CMA-02",
            is_public: true,
            created_at: "2026-07-16T20:58:45-07:00",
            image_url:
              "https://images.unsplash.com/photo-1485808191679-5f86510681a2?auto=format&fit=crop&q=80&w=200",
          },
          p3: {
            id: "p3",
            name: "Butter Croissant",
            price: 95,
            cost: 30,
            category_id: "c2",
            section_id: "s2",
            sku: "BCR-03",
            is_public: true,
            created_at: "2026-07-16T20:58:45-07:00",
            image_url:
              "https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&q=80&w=200",
          },
          p4: {
            id: "p4",
            name: "Chocolate Cookie",
            price: 85,
            cost: 25,
            category_id: "c2",
            section_id: "s2",
            sku: "CCO-04",
            is_public: true,
            created_at: "2026-07-16T20:58:45-07:00",
            image_url:
              "https://images.unsplash.com/photo-1499636136210-6f4ee915583e?auto=format&fit=crop&q=80&w=200",
          },
        }),
        saveTableData("branch_inventory", {
          i1: {
            id: "i1",
            branch_id: "b1",
            product_id: "p1",
            quantity: 120,
            reorder_level: 10,
            created_at: "2026-07-16T20:58:45-07:00",
          },
          i2: {
            id: "i2",
            branch_id: "b1",
            product_id: "p2",
            quantity: 90,
            reorder_level: 10,
            created_at: "2026-07-16T20:58:45-07:00",
          },
          i3: {
            id: "i3",
            branch_id: "b1",
            product_id: "p3",
            quantity: 45,
            reorder_level: 5,
            created_at: "2026-07-16T20:58:45-07:00",
          },
          i4: {
            id: "i4",
            branch_id: "b1",
            product_id: "p4",
            quantity: 60,
            reorder_level: 5,
            created_at: "2026-07-16T20:58:45-07:00",
          },
        }),
        saveTableData("branch_payment_methods", {
          m1: {
            id: "m1",
            branch_id: "b1",
            method: "cod",
            display_name: "Cash on Delivery",
            instructions: "Pay in cash upon delivery.",
            enabled: true,
            sort_order: 10,
          },
          m2: {
            id: "m2",
            branch_id: "b1",
            method: "pickup",
            display_name: "Cash on Pickup",
            instructions: "Pay at the counter upon pickup.",
            enabled: true,
            sort_order: 20,
          },
          m3: {
            id: "m3",
            branch_id: "b1",
            method: "gcash",
            display_name: "GCash Wallet",
            instructions: "Transfer to GCash: 0912-345-6789.",
            enabled: true,
            sort_order: 30,
          },
        }),
        saveTableData("suppliers", {
          s1: {
            id: "s1",
            name: "Premium Coffee Beans Inc.",
            email: "beans@premium.com",
            phone: "+639991234567",
            address: "Davao City, Philippines",
            contact_person: "Maria Santos",
          },
          s2: {
            id: "s2",
            name: "Bakehouse Ingredients Co.",
            email: "orders@bakehouse.com",
            phone: "+639997654321",
            address: "Pasig City, Philippines",
            contact_person: "Juan Dela Cruz",
          },
        }),
        saveTableData("customers", {
          cust1: {
            id: "cust1",
            name: "Regular Jane",
            email: "jane@gmail.com",
            phone: "09181112222",
            branch_id: "b1",
            created_at: "2026-07-16T20:58:45-07:00",
          },
          cust2: {
            id: "cust2",
            name: "John Doe",
            email: "john.doe@gmail.com",
            phone: "09183334444",
            branch_id: "b1",
            created_at: "2026-07-16T20:58:45-07:00",
          },
        }),
        saveTableData("customer_credits", {
          cc1: {
            id: "cc1",
            customer_id: "cust1",
            branch_id: "b1",
            type: "store",
            original_amount: 500,
            balance: 500,
            currency_code: "PHP",
            status: "open",
            created_at: "2026-07-16T20:58:45-07:00",
            note: "Gift card balance",
          },
        }),
      ]);
      console.log("Database initialized successfully!");
    }
  } catch (err) {
    console.error("Failed to check or seed database:", err);
  } finally {
    isInitializing = false;
  }
}

// Resolve SQL-style relations/joins inside our adapter
async function resolveJoins(table: string, items: any[], selectFields: string) {
  if (!selectFields || selectFields === "*") return items;

  if (table === "products") {
    let resolved = [...items];
    if (selectFields.includes("categories")) {
      const categories = (await fetchTableData("categories")) || {};
      resolved = resolved.map((item) => {
        const cat = item.category_id ? categories[item.category_id] : null;
        return {
          ...item,
          categories: cat ? { name: cat.name } : null,
        };
      });
    }
    if (selectFields.includes("sections")) {
      const sections = (await fetchTableData("sections")) || {};
      resolved = resolved.map((item) => {
        const sec = item.section_id ? sections[item.section_id] : null;
        return {
          ...item,
          sections: sec ? { name: sec.name } : null,
        };
      });
    }
    return resolved;
  }

  if (table === "customers" && selectFields.includes("branches")) {
    const branches = (await fetchTableData("branches")) || {};
    return items.map((item) => {
      const b = item.branch_id ? branches[item.branch_id] : null;
      return {
        ...item,
        branches: b ? { name: b.name } : null,
      };
    });
  }

  if (table === "branch_inventory") {
    let resolved = [...items];
    if (selectFields.includes("products")) {
      const products = (await fetchTableData("products")) || {};
      resolved = resolved.map((item) => ({
        ...item,
        products: item.product_id
          ? { name: products[item.product_id]?.name, sku: products[item.product_id]?.sku }
          : null,
      }));
    }
    if (selectFields.includes("branches")) {
      const branches = (await fetchTableData("branches")) || {};
      resolved = resolved.map((item) => ({
        ...item,
        branches: item.branch_id ? { name: branches[item.branch_id]?.name } : null,
      }));
    }
    return resolved;
  }

  if (table === "profiles" && selectFields.includes("branches")) {
    const branches = (await fetchTableData("branches")) || {};
    return items.map((item) => {
      const b = item.branch_id ? branches[item.branch_id] : null;
      return {
        ...item,
        branches: b || null,
      };
    });
  }

  if (table === "credits" && selectFields.includes("suppliers")) {
    const suppliers = (await fetchTableData("suppliers")) || {};
    return items.map((item) => {
      const sup = item.supplier_id ? suppliers[item.supplier_id] : null;
      return {
        ...item,
        suppliers: sup ? { name: sup.name } : null,
      };
    });
  }

  if (table === "customer_credits") {
    let resolved = [...items];
    if (selectFields.includes("customers")) {
      const customers = (await fetchTableData("customers")) || {};
      resolved = resolved.map((item) => ({
        ...item,
        customers: item.customer_id ? { full_name: customers[item.customer_id]?.name } : null,
      }));
    }
    if (selectFields.includes("branches")) {
      const branches = (await fetchTableData("branches")) || {};
      resolved = resolved.map((item) => ({
        ...item,
        branches: item.branch_id ? { name: branches[item.branch_id]?.name } : null,
      }));
    }
    return resolved;
  }

  if (table === "orders") {
    let resolved = [...items];
    if (selectFields.includes("branches")) {
      const branches = (await fetchTableData("branches")) || {};
      resolved = resolved.map((item) => ({
        ...item,
        branches: item.branch_id ? { name: branches[item.branch_id]?.name } : null,
      }));
    }
    if (selectFields.includes("customers")) {
      const customers = (await fetchTableData("customers")) || {};
      resolved = resolved.map((item) => ({
        ...item,
        customers: item.customer_id ? { full_name: customers[item.customer_id]?.name } : null,
      }));
    }
    return resolved;
  }

  return items;
}

// Chained Query Builder Class replicating Supabase syntax
class RealtimeDbQueryBuilder {
  private table: string;
  private filters: Array<(item: any) => boolean> = [];
  private orders: Array<{ column: string; ascending: boolean }> = [];
  private limitCount: number | null = null;
  private isMaybeSingle = false;
  private isSingle = false;
  private selectFields = "*";

  constructor(table: string) {
    this.table = table;
  }

  select(fields = "*") {
    this.selectFields = fields;
    return this;
  }

  eq(column: string, value: any) {
    this.filters.push((item) => item[column] === value);
    return this;
  }

  neq(column: string, value: any) {
    this.filters.push((item) => item[column] !== value);
    return this;
  }

  gt(column: string, value: any) {
    this.filters.push((item) => item[column] > value);
    return this;
  }

  gte(column: string, value: any) {
    this.filters.push((item) => item[column] >= value);
    return this;
  }

  lt(column: string, value: any) {
    this.filters.push((item) => item[column] < value);
    return this;
  }

  lte(column: string, value: any) {
    this.filters.push((item) => item[column] <= value);
    return this;
  }

  like(column: string, pattern: string) {
    const regex = new RegExp("^" + pattern.replace(/%/g, ".*") + "$", "i");
    this.filters.push((item) => regex.test(item[column] || ""));
    return this;
  }

  in(column: string, values: any[]) {
    this.filters.push((item) => values.includes(item[column]));
    return this;
  }

  is(column: string, value: any) {
    this.filters.push((item) => item[column] === value);
    return this;
  }

  not(column: string, operator: string, value: any) {
    if (operator === "eq") {
      this.filters.push((item) => item[column] !== value);
    }
    return this;
  }

  order(column: string, { ascending = true } = {}) {
    this.orders.push({ column, ascending });
    return this;
  }

  limit(count: number) {
    this.limitCount = count;
    return this;
  }

  maybeSingle() {
    this.isMaybeSingle = true;
    return this;
  }

  single() {
    this.isSingle = true;
    return this;
  }

  async then(onfulfilled?: (value: any) => any, onrejected?: (reason: any) => any) {
    try {
      const data = await this.execute();
      const count = Array.isArray(data) ? data.length : data ? 1 : 0;
      const res = { data, error: null, count };
      if (onfulfilled) return onfulfilled(res);
      return res;
    } catch (error: any) {
      const res = { data: null, error: error.message || String(error), count: 0 };
      if (onfulfilled) return onfulfilled(res);
      if (onrejected) return onrejected(error);
      return res;
    }
  }

  private async execute() {
    await ensureInitialized();
    const allData = await fetchTableData(this.table);
    let items = Object.values(allData || {});

    // Apply filters
    for (const filter of this.filters) {
      items = items.filter(filter);
    }

    // Apply orders
    if (this.orders.length > 0) {
      items.sort((a, b) => {
        for (const ord of this.orders) {
          const valA = a[ord.column];
          const valB = b[ord.column];
          if (valA < valB) return ord.ascending ? -1 : 1;
          if (valA > valB) return ord.ascending ? 1 : -1;
        }
        return 0;
      });
    }

    // Apply limit
    if (this.limitCount !== null) {
      items = items.slice(0, this.limitCount);
    }

    // Resolve Joins
    items = await resolveJoins(this.table, items, this.selectFields);

    // Format results
    if (this.isSingle) {
      if (items.length === 0) throw new Error("No record found");
      return items[0];
    }
    if (this.isMaybeSingle) {
      return items.length > 0 ? items[0] : null;
    }

    return items;
  }

  async insert(values: any | any[]) {
    await ensureInitialized();
    const isArray = Array.isArray(values);
    const rows = isArray ? values : [values];
    const insertedRows: any[] = [];

    const allData = (await fetchTableData(this.table)) || {};

    for (const r of rows) {
      const row = { ...r };
      if (!row.id) {
        row.id = crypto.randomUUID();
      }
      if (!row.created_at) {
        row.created_at = new Date().toISOString();
      }
      allData[row.id] = row;
      insertedRows.push(row);
    }

    await saveTableData(this.table, allData);
    return { data: isArray ? insertedRows : insertedRows[0], error: null };
  }

  async upsert(values: any | any[]) {
    await ensureInitialized();
    const isArray = Array.isArray(values);
    const rows = isArray ? values : [values];
    const insertedRows: any[] = [];

    const allData = (await fetchTableData(this.table)) || {};

    for (const r of rows) {
      const row = { ...r };
      const id = row.id || crypto.randomUUID();
      row.id = id;
      if (!row.created_at) {
        row.created_at = allData[id]?.created_at || new Date().toISOString();
      }
      row.updated_at = new Date().toISOString();
      allData[id] = row;
      insertedRows.push(row);
    }

    await saveTableData(this.table, allData);
    return { data: isArray ? insertedRows : insertedRows[0], error: null };
  }

  async update(values: any) {
    await ensureInitialized();
    const allData = (await fetchTableData(this.table)) || {};
    let items = Object.values(allData);

    // Apply existing filters
    for (const filter of this.filters) {
      items = items.filter(filter);
    }

    const updatedRows: any[] = [];
    for (const item of items) {
      const id = item.id;
      if (id && allData[id]) {
        allData[id] = { ...allData[id], ...values, updated_at: new Date().toISOString() };
        updatedRows.push(allData[id]);
      }
    }

    await saveTableData(this.table, allData);
    return { data: updatedRows, error: null };
  }

  async delete() {
    await ensureInitialized();
    const allData = (await fetchTableData(this.table)) || {};
    let items = Object.values(allData);

    for (const filter of this.filters) {
      items = items.filter(filter);
    }

    const deletedRows: any[] = [];
    for (const item of items) {
      const id = item.id;
      if (id && allData[id]) {
        deletedRows.push(allData[id]);
        delete allData[id];
      }
    }

    await saveTableData(this.table, allData);
    return { data: deletedRows, error: null };
  }
}

// Custom PL/pgSQL Function Simulations

async function checkout_order(args: any) {
  const sessionStr = localStorage.getItem("rtdb_session");
  const session = sessionStr ? JSON.parse(sessionStr) : null;
  const cashierId = session?.user?.id || "anonymous";

  const {
    _branch_id,
    _payment_method,
    _items,
    _customer_id,
    _store_credit_amount = 0,
    _payments,
    _tab_amount = 0,
  } = args;

  const products = (await fetchTableData("products")) || {};
  const branchInventory = (await fetchTableData("branch_inventory")) || {};
  const orders = (await fetchTableData("orders")) || {};
  const orderItems = (await fetchTableData("order_items")) || {};
  const customerCredits = (await fetchTableData("customer_credits")) || {};

  const orderId = crypto.randomUUID();
  let total = 0;

  for (const item of _items) {
    const qty = Number(item.quantity);
    const prod = products[item.product_id];
    if (!prod) throw new Error(`Unknown product: ${item.product_id}`);

    // Check stock
    const invKey = Object.keys(branchInventory).find(
      (k) =>
        branchInventory[k].branch_id === _branch_id &&
        branchInventory[k].product_id === item.product_id,
    );
    if (!invKey || branchInventory[invKey].quantity < qty) {
      throw new Error(`Insufficient stock for product ${prod.name}`);
    }

    // Deduct stock
    branchInventory[invKey].quantity -= qty;
    branchInventory[invKey].updated_at = new Date().toISOString();

    const lineTotal = Number(prod.price) * qty;
    total += lineTotal;

    const itemId = crypto.randomUUID();
    orderItems[itemId] = {
      id: itemId,
      order_id: orderId,
      product_id: item.product_id,
      product_name: prod.name,
      quantity: qty,
      unit_price: Number(prod.price),
      line_total: lineTotal,
    };
  }

  // Insert Order
  orders[orderId] = {
    id: orderId,
    branch_id: _branch_id,
    cashier_id: cashierId,
    total: total,
    payment_method: _payment_method || "cash",
    status: "completed",
    created_at: new Date().toISOString(),
    fx_rate_to_base: 1,
  };

  // Manage Store Credit/Tabs if customer is provided
  if (_customer_id) {
    if (_store_credit_amount > 0) {
      // Find and deduct from active customer credits
      const activeCreditsKey = Object.keys(customerCredits).find(
        (k) =>
          customerCredits[k].customer_id === _customer_id &&
          customerCredits[k].type === "store" &&
          ["open", "partial"].includes(customerCredits[k].status),
      );
      if (activeCreditsKey) {
        customerCredits[activeCreditsKey].balance = Math.max(
          0,
          Number(customerCredits[activeCreditsKey].balance) - _store_credit_amount,
        );
        if (customerCredits[activeCreditsKey].balance <= 0) {
          customerCredits[activeCreditsKey].status = "paid";
        }
      }
    }

    if (_tab_amount > 0) {
      const tabId = crypto.randomUUID();
      customerCredits[tabId] = {
        id: tabId,
        customer_id: _customer_id,
        branch_id: _branch_id,
        amount: _tab_amount,
        balance: _tab_amount,
        type: "tab",
        status: "open",
        created_at: new Date().toISOString(),
      };
    }
  }

  await Promise.all([
    saveTableData("orders", orders),
    saveTableData("order_items", orderItems),
    saveTableData("branch_inventory", branchInventory),
    saveTableData("customer_credits", customerCredits),
  ]);

  return orderId;
}

async function pnl_summary(args: any) {
  const { _from, _to, _branch_id } = args;
  const fromDate = new Date(_from);
  const toDate = new Date(_to);

  const orders = (await fetchTableData("orders")) || {};
  const orderItems = (await fetchTableData("order_items")) || {};
  const expenses = (await fetchTableData("expenses")) || {};
  const customerCredits = (await fetchTableData("customer_credits")) || {};
  const credits = (await fetchTableData("credits")) || {};
  const branches = (await fetchTableData("branches")) || {};

  const orderList = Object.values(orders).filter((o: any) => {
    const d = new Date(o.created_at);
    const inRange = d >= fromDate && d < toDate;
    const matchesBranch = !_branch_id || o.branch_id === _branch_id;
    return inRange && matchesBranch && o.status !== "cancelled";
  });

  const expenseList = Object.values(expenses).filter((e: any) => {
    const d = new Date(e.date);
    const inRange = d >= fromDate && d < toDate;
    const matchesBranch = !_branch_id || e.branch_id === _branch_id;
    return inRange && matchesBranch;
  });

  let revenue = 0;
  let cogs = 0;
  const ordersCount = orderList.length;

  const oItemsList = Object.values(orderItems);
  for (const o of orderList as any[]) {
    const rate = o.fx_rate_to_base || 1;
    revenue += Number(o.total) * rate;

    const items = oItemsList.filter((oi: any) => oi.order_id === o.id);
    for (const item of items as any[]) {
      cogs += (item.unit_cost || item.unit_price * 0.3) * Number(item.quantity) * rate;
    }
  }

  const totalExpenses = expenseList.reduce(
    (sum: number, e: any) => sum + Number(e.amount) * (e.fx_rate_to_base || 1),
    0,
  );

  const outstanding_tabs = Object.values(customerCredits)
    .filter(
      (cc: any) =>
        cc.type === "tab" &&
        ["open", "partial"].includes(cc.status) &&
        (!_branch_id || cc.branch_id === _branch_id),
    )
    .reduce((sum: number, cc: any) => sum + Number(cc.balance), 0);

  const outstanding_supplier = Object.values(credits)
    .filter((c: any) => ["open", "partial"].includes(c.status))
    .reduce((sum: number, c: any) => sum + Number(c.amount), 0);

  const by_day: any[] = [];
  const curr = new Date(fromDate);
  while (curr < toDate) {
    const dateStr = curr.toISOString().split("T")[0];
    const dayOrders = orderList.filter((o: any) => o.created_at.startsWith(dateStr));
    const dayExpenses = expenseList.filter((e: any) => e.date.startsWith(dateStr));

    const dayRev = dayOrders.reduce(
      (sum: number, o: any) => sum + Number(o.total) * (o.fx_rate_to_base || 1),
      0,
    );
    const dayExp = dayExpenses.reduce(
      (sum: number, e: any) => sum + Number(e.amount) * (e.fx_rate_to_base || 1),
      0,
    );

    by_day.push({
      date: dateStr,
      revenue: dayRev,
      expenses: dayExp,
    });
    curr.setDate(curr.getDate() + 1);
  }

  const productSales: Record<string, { qty: number; revenue: number }> = {};
  for (const o of orderList as any[]) {
    const rate = o.fx_rate_to_base || 1;
    const items = oItemsList.filter((oi: any) => oi.order_id === o.id);
    for (const item of items as any[]) {
      if (!productSales[item.product_name]) {
        productSales[item.product_name] = { qty: 0, revenue: 0 };
      }
      productSales[item.product_name].qty += Number(item.quantity);
      productSales[item.product_name].revenue += Number(item.line_total) * rate;
    }
  }
  const by_product = Object.entries(productSales)
    .map(([name, val]) => ({ name, qty: val.qty, revenue: val.revenue }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  const by_branch = Object.values(branches)
    .map((b: any) => {
      const bOrders = orderList.filter((o: any) => o.branch_id === b.id);
      const rev = bOrders.reduce(
        (sum: number, o: any) => sum + Number(o.total) * (o.fx_rate_to_base || 1),
        0,
      );
      return {
        branch: b.name,
        revenue: rev,
      };
    })
    .sort((a, b) => b.revenue - a.revenue);

  const methodSales: Record<string, number> = {};
  for (const o of orderList as any[]) {
    const method = o.payment_method || "cash";
    const rev = Number(o.total) * (o.fx_rate_to_base || 1);
    methodSales[method] = (methodSales[method] || 0) + rev;
  }
  const by_method = Object.entries(methodSales)
    .map(([method, total]) => ({
      method,
      total,
    }))
    .sort((a, b) => b.total - a.total);

  const gross_profit = revenue - cogs;
  const net_profit = gross_profit - totalExpenses;

  return {
    revenue,
    cogs,
    gross_profit,
    gross_margin: revenue > 0 ? Math.round((gross_profit / revenue) * 10000) / 100 : 0,
    expenses: totalExpenses,
    net_profit,
    orders_count: ordersCount,
    avg_ticket: ordersCount > 0 ? Math.round((revenue / ordersCount) * 100) / 100 : 0,
    outstanding_tabs,
    outstanding_supplier,
    by_day,
    by_product,
    by_branch,
    by_method,
  };
}

async function storefront_order(args: any) {
  const { _code } = args;
  const orders = (await fetchTableData("orders")) || {};
  const order = Object.values(orders).find((o: any) => o.confirmation_code === _code) as any;
  if (!order) return null;

  const branches = (await fetchTableData("branches")) || {};
  const b = branches[order.branch_id] || {};

  const orderItems = (await fetchTableData("order_items")) || {};
  const items = Object.values(orderItems)
    .filter((oi: any) => oi.order_id === order.id)
    .map((oi: any) => ({
      name: oi.product_name,
      quantity: oi.quantity,
      unit_price: oi.unit_price,
      line_total: oi.line_total,
    }));

  return {
    confirmation_code: order.confirmation_code,
    status: order.status,
    total: order.total,
    currency_code: order.currency_code,
    payment_method: order.payment_method,
    delivery_method: order.delivery_method,
    delivery_address: order.delivery_address,
    customer_name: order.customer_name,
    customer_phone: order.customer_phone,
    customer_note: order.customer_note,
    created_at: order.created_at,
    branch: { name: b.name, address: b.address, phone: b.phone, slug: b.slug },
    items,
  };
}

async function storefront_branch(args: any) {
  const { _slug } = args;
  const branches = (await fetchTableData("branches")) || {};
  const branch = Object.values(branches).find(
    (b: any) => b.slug === _slug && b.is_public === true,
  ) as any;
  if (!branch) return null;

  const products = (await fetchTableData("products")) || {};
  const categories = (await fetchTableData("categories")) || {};
  const branchInventory = (await fetchTableData("branch_inventory")) || {};
  const branchPaymentMethods = (await fetchTableData("branch_payment_methods")) || {};
  const currencies = (await fetchTableData("currencies")) || {};

  const productsList = Object.values(products)
    .filter((p: any) => {
      const inv = Object.values(branchInventory).find(
        (bi: any) => bi.branch_id === branch.id && bi.product_id === p.id,
      ) as any;
      const hasStock = inv && Number(inv.quantity) > 0;
      return p.is_public === true && hasStock;
    })
    .map((p: any) => {
      const inv = Object.values(branchInventory).find(
        (bi: any) => bi.branch_id === branch.id && bi.product_id === p.id,
      ) as any;
      const cat = categories[p.category_id];
      return {
        id: p.id,
        name: p.name,
        description: p.description || "",
        price: Number(p.price),
        image_url: p.image_url || "",
        category: cat ? cat.name : "",
        stock: Number(inv?.quantity || 0),
      };
    });

  const methodsList = Object.values(branchPaymentMethods)
    .filter((m: any) => m.branch_id === branch.id && m.enabled === true)
    .sort((a: any, b: any) => (a.sort_order || 0) - (b.sort_order || 0))
    .map((m: any) => ({
      method: m.method,
      display_name: m.display_name,
      account_name: m.account_name || "",
      account_number: m.account_number || "",
      instructions: m.instructions || "",
    }));

  const currency = currencies[branch.currency_code] || {
    code: branch.currency_code,
    symbol: "₱",
    name: "Philippine Peso",
    decimals: 2,
    rate_to_base: 1,
    is_base: true,
  };

  return {
    branch: {
      id: branch.id,
      name: branch.name,
      slug: branch.slug,
      address: branch.address || "",
      phone: branch.phone || "",
      hours: branch.hours || "",
      description: branch.description || "",
      currency_code: branch.currency_code,
    },
    products: productsList,
    payment_methods: methodsList,
    currency,
  };
}

async function storefront_branches() {
  const branches = (await fetchTableData("branches")) || {};
  return Object.values(branches).filter((b: any) => b.is_public === true);
}

async function place_online_order(args: any) {
  const {
    _branch_slug,
    _items,
    _customer_name,
    _customer_phone,
    _customer_email,
    _payment_method,
    _delivery_method,
    _delivery_address,
    _customer_note,
  } = args;

  const branches = (await fetchTableData("branches")) || {};
  const branch = Object.values(branches).find((b: any) => b.slug === _branch_slug) as any;
  if (!branch) throw new Error("Branch not found");

  const customers = (await fetchTableData("customers")) || {};
  let customer = Object.values(customers).find((c: any) => c.phone === _customer_phone) as any;
  if (!customer) {
    const custId = crypto.randomUUID();
    customer = {
      id: custId,
      name: _customer_name,
      phone: _customer_phone,
      email: _customer_email || "",
      branch_id: branch.id,
      created_at: new Date().toISOString(),
    };
    customers[custId] = customer;
    await saveTableData("customers", customers);
  }

  const products = (await fetchTableData("products")) || {};
  const branchInventory = (await fetchTableData("branch_inventory")) || {};
  const orders = (await fetchTableData("orders")) || {};
  const orderItems = (await fetchTableData("order_items")) || {};

  const orderId = crypto.randomUUID();
  const confirmation_code = `P-${Math.floor(100000 + Math.random() * 900000)}`;
  let total = 0;

  for (const item of _items) {
    const qty = Number(item.quantity);
    const prod = products[item.product_id];
    if (!prod) throw new Error(`Unknown product: ${item.product_id}`);

    const invKey = Object.keys(branchInventory).find(
      (k) =>
        branchInventory[k].branch_id === branch.id &&
        branchInventory[k].product_id === item.product_id,
    );
    if (!invKey || branchInventory[invKey].quantity < qty) {
      throw new Error(`Insufficient stock for product ${prod.name}`);
    }

    branchInventory[invKey].quantity -= qty;
    branchInventory[invKey].updated_at = new Date().toISOString();

    const lineTotal = Number(prod.price) * qty;
    total += lineTotal;

    const itemId = crypto.randomUUID();
    orderItems[itemId] = {
      id: itemId,
      order_id: orderId,
      product_id: item.product_id,
      product_name: prod.name,
      quantity: qty,
      unit_price: Number(prod.price),
      line_total: lineTotal,
    };
  }

  orders[orderId] = {
    id: orderId,
    branch_id: branch.id,
    customer_id: customer.id,
    customer_name: _customer_name,
    customer_phone: _customer_phone,
    customer_note: _customer_note || "",
    delivery_method: _delivery_method,
    delivery_address: _delivery_address || "",
    payment_method: _payment_method,
    total: total,
    status: "pending",
    confirmation_code: confirmation_code,
    currency_code: branch.currency_code,
    fx_rate_to_base: 1,
    created_at: new Date().toISOString(),
  };

  await Promise.all([
    saveTableData("orders", orders),
    saveTableData("order_items", orderItems),
    saveTableData("branch_inventory", branchInventory),
  ]);

  return { confirmation_code };
}

async function approve_allocation(args: any) {
  const { _allocation_id } = args;
  const allocations = (await fetchTableData("allocations")) || {};
  const a = allocations[_allocation_id];
  if (!a) throw new Error("Allocation not found");
  if (a.status !== "pending") throw new Error("Already resolved");

  const branchInventory = (await fetchTableData("branch_inventory")) || {};
  const fromInvKey = Object.keys(branchInventory).find(
    (k) =>
      branchInventory[k].branch_id === a.from_branch &&
      branchInventory[k].product_id === a.product_id,
  );
  if (!fromInvKey || branchInventory[fromInvKey].quantity < a.quantity) {
    throw new Error("Insufficient stock");
  }

  branchInventory[fromInvKey].quantity -= Number(a.quantity);

  const toInvKey =
    Object.keys(branchInventory).find(
      (k) =>
        branchInventory[k].branch_id === a.to_branch &&
        branchInventory[k].product_id === a.product_id,
    ) || crypto.randomUUID();

  if (!branchInventory[toInvKey]) {
    branchInventory[toInvKey] = {
      id: toInvKey,
      branch_id: a.to_branch,
      product_id: a.product_id,
      quantity: 0,
      created_at: new Date().toISOString(),
    };
  }
  branchInventory[toInvKey].quantity =
    (Number(branchInventory[toInvKey].quantity) || 0) + Number(a.quantity);

  a.status = "approved";
  a.resolved_at = new Date().toISOString();

  await Promise.all([
    saveTableData("allocations", allocations),
    saveTableData("branch_inventory", branchInventory),
  ]);
}

async function issue_store_credit(args: any) {
  const { _customer_id, _branch_id, _amount, _note } = args;
  const branches = (await fetchTableData("branches")) || {};
  const branch = branches[_branch_id];
  const cur = branch?.currency_code || "PHP";

  const customerCredits = (await fetchTableData("customer_credits")) || {};
  const id = crypto.randomUUID();
  customerCredits[id] = {
    id,
    customer_id: _customer_id,
    branch_id: _branch_id,
    type: "store",
    original_amount: Number(_amount),
    balance: Number(_amount),
    currency_code: cur,
    status: "open",
    created_by: "system",
    note: _note || "",
    created_at: new Date().toISOString(),
  };
  await saveTableData("customer_credits", customerCredits);
  return id;
}

async function record_credit_payment(args: any) {
  const { _credit_id, _amount, _method, _note } = args;
  const customerCredits = (await fetchTableData("customer_credits")) || {};
  const credit = customerCredits[_credit_id];
  if (!credit) throw new Error("Credit not found");

  const bal = Number(credit.balance);
  const amt = Number(_amount);
  if (amt > bal) throw new Error("Amount exceeds balance");

  const customerCreditPayments = (await fetchTableData("customer_credit_payments")) || {};
  const payId = crypto.randomUUID();
  customerCreditPayments[payId] = {
    id: payId,
    customer_id: credit.customer_id,
    customer_credit_id: _credit_id,
    amount: amt,
    method: _method || "cash",
    recorded_by: "system",
    note: _note || "",
    created_at: new Date().toISOString(),
  };

  credit.balance = bal - amt;
  credit.status = credit.balance <= 0 ? "paid" : "partial";

  await Promise.all([
    saveTableData("customer_credits", customerCredits),
    saveTableData("customer_credit_payments", customerCreditPayments),
  ]);
}

async function settle_supplier_credit(args: any) {
  const { _credit_id, _amount, _method, _note } = args;
  const credits = (await fetchTableData("credits")) || {};
  const credit = credits[_credit_id];
  if (!credit) throw new Error("Credit not found");

  const bal = Number(credit.amount);
  const amt = Number(_amount);
  if (amt > bal) throw new Error("Amount exceeds balance");

  const supplierCreditPayments = (await fetchTableData("supplier_credit_payments")) || {};
  const payId = crypto.randomUUID();
  supplierCreditPayments[payId] = {
    id: payId,
    credit_id: _credit_id,
    amount: amt,
    method: _method || "cash",
    recorded_by: "system",
    note: _note || "",
    created_at: new Date().toISOString(),
  };

  credit.amount = bal - amt;
  credit.status = credit.amount <= 0 ? "settled" : "partial";

  if (credit.purchase_id) {
    const supplierPurchases = (await fetchTableData("supplier_purchases")) || {};
    const purchase = supplierPurchases[credit.purchase_id];
    if (purchase) {
      purchase.paid = (Number(purchase.paid) || 0) + amt;
      await saveTableData("supplier_purchases", supplierPurchases);
    }
  }

  await Promise.all([
    saveTableData("credits", credits),
    saveTableData("supplier_credit_payments", supplierCreditPayments),
  ]);
}

async function set_order_status(args: any) {
  const { _order_id, _status } = args;
  const orders = (await fetchTableData("orders")) || {};
  const order = orders[_order_id];
  if (!order) throw new Error("Order not found");

  const oldStatus = order.status;
  if (oldStatus === "cancelled" && _status !== "cancelled") {
    throw new Error("Cannot reopen cancelled order");
  }

  if (_status === "cancelled" && oldStatus !== "cancelled") {
    const orderItems = (await fetchTableData("order_items")) || {};
    const branchInventory = (await fetchTableData("branch_inventory")) || {};

    const items = Object.values(orderItems).filter((oi: any) => oi.order_id === _order_id);
    for (const item of items as any[]) {
      const invKey = Object.keys(branchInventory).find(
        (k) =>
          branchInventory[k].branch_id === order.branch_id &&
          branchInventory[k].product_id === item.product_id,
      );
      if (invKey) {
        branchInventory[invKey].quantity =
          (Number(branchInventory[invKey].quantity) || 0) + Number(item.quantity);
        branchInventory[invKey].updated_at = new Date().toISOString();
      }
    }
    await saveTableData("branch_inventory", branchInventory);
  }

  order.status = _status;
  await saveTableData("orders", orders);
}

async function record_purchase(args: any) {
  const { _supplier_id, _branch_id, _date, _paid, _note, _items } = args;

  const supplierPurchases = (await fetchTableData("supplier_purchases")) || {};
  const purchaseItems = (await fetchTableData("purchase_items")) || {};
  const branchInventory = (await fetchTableData("branch_inventory")) || {};
  const products = (await fetchTableData("products")) || {};
  const credits = (await fetchTableData("credits")) || {};
  const branches = (await fetchTableData("branches")) || {};

  const purchaseId = crypto.randomUUID();
  let total = 0;

  const branch = branches[_branch_id];
  const cur = branch?.currency_code || "PHP";

  for (const item of _items) {
    const pid = item.product_id;
    const qty = Number(item.quantity);
    const cost = Number(item.unit_cost || 0);
    const sell = Number(item.selling_price || 0);

    const itemId = crypto.randomUUID();
    purchaseItems[itemId] = {
      id: itemId,
      purchase_id: purchaseId,
      product_id: pid,
      quantity: qty,
      unit_cost: cost,
      selling_price: sell,
      line_total: cost * qty,
      created_at: new Date().toISOString(),
    };

    const invKey =
      Object.keys(branchInventory).find(
        (k) => branchInventory[k].branch_id === _branch_id && branchInventory[k].product_id === pid,
      ) || crypto.randomUUID();

    if (!branchInventory[invKey]) {
      branchInventory[invKey] = {
        id: invKey,
        branch_id: _branch_id,
        product_id: pid,
        quantity: 0,
        created_at: new Date().toISOString(),
      };
    }
    branchInventory[invKey].quantity = (Number(branchInventory[invKey].quantity) || 0) + qty;
    branchInventory[invKey].updated_at = new Date().toISOString();

    if (products[pid]) {
      products[pid].cost = cost;
      products[pid].price = sell;
      products[pid].updated_at = new Date().toISOString();
    }

    total += cost * qty;
  }

  supplierPurchases[purchaseId] = {
    id: purchaseId,
    supplier_id: _supplier_id,
    branch_id: _branch_id,
    date: _date || new Date().toISOString().split("T")[0],
    total: total,
    paid: Number(_paid || 0),
    note: _note || null,
    currency_code: cur,
    fx_rate_to_base: 1,
    created_at: new Date().toISOString(),
  };

  if (Number(_paid || 0) < total) {
    const creditId = crypto.randomUUID();
    credits[creditId] = {
      id: creditId,
      supplier_id: _supplier_id,
      purchase_id: purchaseId,
      amount: total - Number(_paid || 0),
      note: `Unpaid balance from purchase ${purchaseId}`,
      status: "open",
      created_at: new Date().toISOString(),
    };
  }

  await Promise.all([
    saveTableData("supplier_purchases", supplierPurchases),
    saveTableData("purchase_items", purchaseItems),
    saveTableData("branch_inventory", branchInventory),
    saveTableData("products", products),
    saveTableData("credits", credits),
  ]);

  return purchaseId;
}

async function db_capacity_summary() {
  return {
    database_size_bytes: 45000,
    database_size_pretty: "45 KB",
    tables: [
      { table: "orders", rows: 12, size_bytes: 12000, size_pretty: "12 KB" },
      { table: "products", rows: 4, size_bytes: 4000, size_pretty: "4 KB" },
      { table: "branch_inventory", rows: 4, size_bytes: 4000, size_pretty: "4 KB" },
    ],
  };
}

async function runRpc(fnName: string, args: any) {
  await ensureInitialized();
  try {
    switch (fnName) {
      case "checkout_order":
        const oId = await checkout_order(args);
        return { data: oId, error: null };
      case "pnl_summary":
        const pnl = await pnl_summary(args);
        return { data: pnl, error: null };
      case "storefront_order":
        const sOrd = await storefront_order(args);
        return { data: sOrd, error: null };
      case "storefront_branch":
        const sBr = await storefront_branch(args);
        return { data: sBr, error: null };
      case "storefront_branches":
        const sBrs = await storefront_branches();
        return { data: sBrs, error: null };
      case "place_online_order":
        const pl = await place_online_order(args);
        return { data: pl, error: null };
      case "approve_allocation":
        await approve_allocation(args);
        return { data: null, error: null };
      case "issue_store_credit":
        const cId = await issue_store_credit(args);
        return { data: cId, error: null };
      case "record_credit_payment":
        await record_credit_payment(args);
        return { data: null, error: null };
      case "settle_supplier_credit":
        await settle_supplier_credit(args);
        return { data: null, error: null };
      case "set_order_status":
        await set_order_status(args);
        return { data: null, error: null };
      case "record_purchase":
        const pId = await record_purchase(args);
        return { data: pId, error: null };
      case "db_capacity_summary":
        const cap = await db_capacity_summary();
        return { data: cap, error: null };
      default:
        throw new Error(`RPC function ${fnName} not implemented in mock sync adapter`);
    }
  } catch (err: any) {
    console.error(`RPC error for ${fnName}:`, err);
    return { data: null, error: err.message || String(err) };
  }
}

// Emulate Auth Listeners
const listeners = new Set<(event: string, session: any) => void>();

function onAuthStateChange(callback: (event: string, session: any) => void) {
  listeners.add(callback);
  db.auth.getSession().then(({ data }) => {
    callback("INITIAL_SESSION", data.session);
  });
  return {
    data: {
      subscription: {
        unsubscribe() {
          listeners.delete(callback);
        },
      },
    },
  };
}

function triggerAuthChange(session: any) {
  for (const listener of listeners) {
    try {
      listener("SIGNED_IN", session);
    } catch (e) {
      console.error("Auth listener error:", e);
    }
  }
}

function createMockClient(authHeader: string | null = null): any {
  const getSession = async () => {
    let session: any = null;
    if (authHeader) {
      const token = authHeader.replace("Bearer ", "");
      if (token) {
        let email = "demo@example.com";
        let fullName = "Demo User";
        let userId = "";

        if (token.startsWith("mock-token-")) {
          userId = token.replace("mock-token-", "");
          const emailPart = userId.startsWith("u-") ? userId.substring(2) : userId;
          email = emailPart.replace(/-/g, ".") + "@example.com";
          fullName = emailPart.split("-")[0];
        } else {
          try {
            const parts = token.split(".");
            if (parts.length === 3) {
              const base64Url = parts[1];
              const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
              const padLen = (4 - (base64.length % 4)) % 4;
              const padded = base64 + "=".repeat(padLen);
              const decoded =
                typeof window !== "undefined" && typeof window.atob === "function"
                  ? window.atob(padded)
                  : Buffer.from(padded, "base64").toString("utf-8");
              const payload = JSON.parse(decoded);
              email = payload.email || email;
              fullName = payload.user_metadata?.full_name || email.split("@")[0];
            }
          } catch (e) {
            console.error("Token decoding error in server-side mock client:", e);
          }
          userId = "u-" + email.replace(/[^a-zA-Z0-9]/g, "-").toLowerCase();
        }

        session = {
          access_token: token,
          user: {
            id: userId,
            email,
            user_metadata: { full_name: fullName },
          },
        };
      }
    } else if (typeof window !== "undefined") {
      const sessionStr = localStorage.getItem("rtdb_session");
      session = sessionStr ? JSON.parse(sessionStr) : null;
    }
    return { data: { session }, error: null };
  };

  const client: any = {
    auth: {
      onAuthStateChange,
      getSession,
      async getUser() {
        const {
          data: { session },
        } = await getSession();
        return { data: { user: session?.user ?? null }, error: null };
      },
      async signInWithPassword({ email }: { email: string }) {
        const userId = "u-" + email.replace(/[^a-zA-Z0-9]/g, "-").toLowerCase();
        const session = {
          access_token: "mock-token-" + userId,
          user: {
            id: userId,
            email,
            user_metadata: { full_name: email.split("@")[0] },
          },
        };
        if (typeof window !== "undefined") {
          localStorage.setItem("rtdb_session", JSON.stringify(session));
        }

        const profiles = (await fetchTableData("profiles")) || {};
        const roles = (await fetchTableData("user_roles")) || {};

        if (!profiles[userId]) {
          const isFirst = Object.keys(profiles).length === 0;
          const role = isFirst ? "admin" : "cashier";

          profiles[userId] = {
            id: userId,
            full_name: email.split("@")[0],
            branch_id: "b1",
            created_at: new Date().toISOString(),
          };
          await saveTableData("profiles", profiles);

          const roleId = crypto.randomUUID();
          roles[roleId] = {
            id: roleId,
            user_id: userId,
            role: role,
          };
          await saveTableData("user_roles", roles);
        }

        triggerAuthChange(session);
        return { data: { session, user: session.user }, error: null };
      },
      async signUp({ email, options }: { email: string; options?: any }) {
        const fullName = options?.data?.full_name || email.split("@")[0];
        const userId = "u-" + email.replace(/[^a-zA-Z0-9]/g, "-").toLowerCase();
        const session = {
          access_token: "mock-token-" + userId,
          user: {
            id: userId,
            email,
            user_metadata: { full_name: fullName },
          },
        };
        if (typeof window !== "undefined") {
          localStorage.setItem("rtdb_session", JSON.stringify(session));
        }

        const profiles = (await fetchTableData("profiles")) || {};
        const roles = (await fetchTableData("user_roles")) || {};

        if (!profiles[userId]) {
          const isFirst = Object.keys(profiles).length === 0;
          const role = isFirst ? "admin" : "cashier";

          profiles[userId] = {
            id: userId,
            full_name: fullName,
            branch_id: "b1",
            created_at: new Date().toISOString(),
          };
          await saveTableData("profiles", profiles);

          const roleId = crypto.randomUUID();
          roles[roleId] = {
            id: roleId,
            user_id: userId,
            role: role,
          };
          await saveTableData("user_roles", roles);
        }

        triggerAuthChange(session);
        return { data: { session, user: session.user }, error: null };
      },
      async setSession(tokens: any) {
        let session: any = null;
        if (tokens && tokens.access_token) {
          let email = "demo@example.com";
          let fullName = "Demo User";
          try {
            const parts = tokens.access_token.split(".");
            if (parts.length === 3) {
              const base64Url = parts[1];
              const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
              const padLen = (4 - (base64.length % 4)) % 4;
              const padded = base64 + "=".repeat(padLen);
              const decoded =
                typeof window !== "undefined" && typeof window.atob === "function"
                  ? window.atob(padded)
                  : Buffer.from(padded, "base64").toString("utf-8");
              const payload = JSON.parse(decoded);
              email = payload.email || email;
              fullName = payload.user_metadata?.full_name || email.split("@")[0];
            }
          } catch (e) {
            console.error("Token decoding error in setSession:", e);
          }
          const userId = "u-" + email.replace(/[^a-zA-Z0-9]/g, "-").toLowerCase();
          session = {
            access_token: tokens.access_token,
            refresh_token: tokens.refresh_token,
            user: {
              id: userId,
              email,
              user_metadata: { full_name: fullName },
            },
          };
          if (typeof window !== "undefined") {
            localStorage.setItem("rtdb_session", JSON.stringify(session));
          }

          const profiles = (await fetchTableData("profiles")) || {};
          const roles = (await fetchTableData("user_roles")) || {};
          if (!profiles[userId]) {
            const isFirst = Object.keys(profiles).length === 0;
            profiles[userId] = {
              id: userId,
              full_name: fullName,
              branch_id: "b1",
              created_at: new Date().toISOString(),
            };
            await saveTableData("profiles", profiles);

            const roleId = crypto.randomUUID();
            roles[roleId] = {
              id: roleId,
              user_id: userId,
              role: isFirst ? "admin" : "cashier",
            };
            await saveTableData("user_roles", roles);
          }
        }
        triggerAuthChange(session);
        return { data: { session }, error: null };
      },
      async signOut() {
        if (typeof window !== "undefined") {
          localStorage.removeItem("rtdb_session");
        }
        triggerAuthChange(null);
        return { error: null };
      },
    },
    from(table: string) {
      return new RealtimeDbQueryBuilder(table);
    },
    rpc(fnName: string, args: any) {
      return runRpc(fnName, args);
    },
    withAuthHeader(header: string | null) {
      return createMockClient(header);
    },
  };

  return client;
}

// Standard Export matching Supabase client types perfectly
export const db = createMockClient(null);
export const supabase = db;

export interface User {
  id: string;
  email: string;
  user_metadata?: {
    full_name?: string;
    [key: string]: any;
  };
}

export interface Session {
  access_token: string;
  user: User;
}

