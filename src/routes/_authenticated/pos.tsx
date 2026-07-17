import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/firebase/client";
import { PageHeader } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  useBranches,
  useProducts,
  friendlyError,
  useCurrencies,
  useCustomers,
  formatMoney,
} from "@/lib/queries";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useProfile } from "@/hooks/use-session";
import { Plus, Minus, Trash2, X, ShoppingBag } from "lucide-react";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/pos")({
  head: () => ({ meta: [{ title: "POS Register — Branch POS Hub" }] }),
  component: POS,
});

type CartItem = { product_id: string; product_name: string; unit_price: number; quantity: number };
type PayLine = { method: string; amount: string };

const METHODS = [
  { v: "cash", l: "Cash" },
  { v: "card", l: "Card" },
  { v: "gcash", l: "GCash" },
  { v: "maya", l: "Maya" },
  { v: "bank", l: "Bank transfer" },
];

function POS() {
  const qc = useQueryClient();
  const { data: profile } = useProfile();
  const { data: branches } = useBranches();
  const { data: products } = useProducts();
  const { data: currencies } = useCurrencies();
  const { data: customers } = useCustomers();
  const [branchId, setBranchId] = useState<string>("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [search, setSearch] = useState("");
  const [payments, setPayments] = useState<PayLine[]>([{ method: "cash", amount: "" }]);
  const [customerId, setCustomerId] = useState<string>("");
  const [storeCreditAmt, setStoreCreditAmt] = useState<string>("");
  const [cartOpen, setCartOpen] = useState(false);

  const isPrivileged = (profile?.roles ?? []).some((r) => r === "admin" || r === "manager");
  const lockedBranchId = !isPrivileged ? (profile?.profile?.branch_id ?? "") : "";
  const activeBranch =
    lockedBranchId || branchId || profile?.profile?.branch_id || branches?.[0]?.id || "";
  const branchObj = (branches as any[])?.find((b) => b.id === activeBranch);
  const currency = currencies?.find((c) => c.code === (branchObj?.currency_code ?? "PHP"));
  const fmt = (n: number) => formatMoney(n, currency ?? null);

  const { data: stock } = useQuery({
    queryKey: ["branch-stock", activeBranch],
    enabled: !!activeBranch,
    queryFn: async () => {
      const { data } = await supabase
        .from("branch_inventory")
        .select("product_id, quantity")
        .eq("branch_id", activeBranch);
      return Object.fromEntries((data ?? []).map((r) => [r.product_id, r.quantity]));
    },
  });

  const { data: customerStoreCredit } = useQuery({
    queryKey: ["customer-store-credit", customerId],
    enabled: !!customerId,
    queryFn: async () => {
      const { data } = await supabase
        .from("customer_credits")
        .select("balance")
        .eq("customer_id", customerId)
        .eq("type", "store")
        .in("status", ["open", "partial"]);
      return (data ?? []).reduce((s, r) => s + Number(r.balance), 0);
    },
  });

  const filtered = (products ?? []).filter(
    (p: any) =>
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.sku ?? "").toLowerCase().includes(search.toLowerCase()),
  );

  const add = (p: any) =>
    setCart((c) => {
      const ex = c.find((i) => i.product_id === p.id);
      if (ex) return c.map((i) => (i.product_id === p.id ? { ...i, quantity: i.quantity + 1 } : i));
      return [
        ...c,
        { product_id: p.id, product_name: p.name, unit_price: Number(p.price), quantity: 1 },
      ];
    });
  const adjust = (id: string, d: number) =>
    setCart((c) =>
      c.flatMap((i) =>
        i.product_id === id
          ? i.quantity + d <= 0
            ? []
            : [{ ...i, quantity: i.quantity + d }]
          : [i],
      ),
    );
  const remove = (id: string) => setCart((c) => c.filter((i) => i.product_id !== id));

  const total = cart.reduce((s, i) => s + i.unit_price * i.quantity, 0);
  const storeCredit = Math.min(Number(storeCreditAmt) || 0, customerStoreCredit ?? 0, total);
  const paidSum = payments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const balance = Math.max(0, total - storeCredit - paidSum);
  const needsCustomer = balance > 0 || storeCredit > 0;

  const addPay = () => setPayments((p) => [...p, { method: "cash", amount: "" }]);
  const removePay = (i: number) => setPayments((p) => p.filter((_, idx) => idx !== i));
  const setPay = (i: number, patch: Partial<PayLine>) =>
    setPayments((p) => p.map((x, idx) => (idx === i ? { ...x, ...patch } : x)));
  const fillRemainder = (i: number) =>
    setPay(i, {
      amount: String(
        Math.max(0, total - storeCredit - (paidSum - (Number(payments[i].amount) || 0))),
      ),
    });

  const checkout = useMutation({
    mutationFn: async () => {
      if (!activeBranch) throw new Error("Pick a branch");
      if (!cart.length) throw new Error("Cart is empty");
      if (needsCustomer && !customerId) throw new Error("Pick a customer");
      const cleanPayments = payments
        .filter((p) => Number(p.amount) > 0)
        .map((p) => ({ method: p.method, amount: Number(p.amount) }));
      const primaryMethod = cleanPayments[0]?.method ?? (balance > 0 ? "tab" : "cash");
      const { data, error } = await supabase.rpc("checkout_order", {
        _branch_id: activeBranch,
        _payment_method: primaryMethod,
        _items: cart as any,
        _customer_id: customerId || (undefined as any),
        _store_credit_amount: storeCredit,
        _payments: cleanPayments.length ? (cleanPayments as any) : (undefined as any),
        _tab_amount: balance,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      toast.success(balance > 0 ? `Sale saved — ${fmt(balance)} on tab` : "Sale completed");
      setCart([]);
      setCustomerId("");
      setStoreCreditAmt("");
      setPayments([{ method: "cash", amount: "" }]);
      qc.invalidateQueries({ queryKey: ["branch-stock"] });
      qc.invalidateQueries({ queryKey: ["dashboard-pnl"] });
      qc.invalidateQueries({ queryKey: ["recent-orders"] });
      qc.invalidateQueries({ queryKey: ["customer-credits"] });
      qc.invalidateQueries({ queryKey: ["customer-store-credit"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });

  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);

  const CartPanel = (
    <Card className="p-4 flex flex-col">
      <h3 className="font-semibold mb-3">
        Cart{" "}
        {cartCount > 0 && <span className="text-muted-foreground font-normal">({cartCount})</span>}
      </h3>
      <div className="flex-1 overflow-y-auto space-y-2 mb-4 min-h-32 lg:max-h-[28vh]">
        {cart.map((i) => (
          <div key={i.product_id} className="flex items-center gap-2 text-sm">
            <div className="flex-1 min-w-0">
              <div className="font-medium truncate">{i.product_name}</div>
              <div className="num text-xs text-muted-foreground">
                {fmt(i.unit_price)} × {i.quantity}
              </div>
            </div>
            <Button size="icon" variant="ghost" onClick={() => adjust(i.product_id, -1)}>
              <Minus className="size-3" />
            </Button>
            <span className="num w-6 text-center text-sm">{i.quantity}</span>
            <Button size="icon" variant="ghost" onClick={() => adjust(i.product_id, 1)}>
              <Plus className="size-3" />
            </Button>
            <Button size="icon" variant="ghost" onClick={() => remove(i.product_id)}>
              <Trash2 className="size-3" />
            </Button>
          </div>
        ))}
        {!cart.length && (
          <p className="text-sm text-muted-foreground py-6 text-center">Cart is empty.</p>
        )}
      </div>

      <div className="border-t pt-3 space-y-3">
        {(needsCustomer || customerId) && (
          <div className="space-y-1.5">
            <Label className="text-xs">
              Customer {needsCustomer && <span className="text-destructive">*</span>}
            </Label>
            <Select
              value={customerId || "_none"}
              onValueChange={(v) => setCustomerId(v === "_none" ? "" : v)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Pick customer" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="_none">— No customer —</SelectItem>
                {customers?.map((c: any) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.full_name} {c.phone ? `· ${c.phone}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {customerId && (customerStoreCredit ?? 0) > 0 && (
          <div className="space-y-1.5">
            <Label className="text-xs">
              Redeem store credit (available {fmt(customerStoreCredit ?? 0)})
            </Label>
            <Input
              type="number"
              step="0.01"
              placeholder="0.00"
              value={storeCreditAmt}
              onChange={(e) => setStoreCreditAmt(e.target.value)}
            />
          </div>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label className="text-xs">Payment methods</Label>
            <Button size="sm" variant="ghost" onClick={addPay}>
              <Plus className="size-3 mr-1" />
              Add
            </Button>
          </div>
          {payments.map((p, i) => (
            <div key={i} className="flex gap-2 items-center">
              <Select value={p.method} onValueChange={(v) => setPay(i, { method: v })}>
                <SelectTrigger className="w-28 sm:w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {METHODS.map((m) => (
                    <SelectItem key={m.v} value={m.v}>
                      {m.l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="number"
                step="0.01"
                placeholder="0.00"
                value={p.amount}
                onChange={(e) => setPay(i, { amount: e.target.value })}
              />
              <Button
                size="icon"
                variant="ghost"
                onClick={() => fillRemainder(i)}
                title="Fill remaining"
              >
                <span className="text-xs">=</span>
              </Button>
              {payments.length > 1 && (
                <Button size="icon" variant="ghost" onClick={() => removePay(i)}>
                  <X className="size-3" />
                </Button>
              )}
            </div>
          ))}
        </div>

        <div className="space-y-1 pt-2 border-t">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Subtotal</span>
            <span className="num">{fmt(total)}</span>
          </div>
          {storeCredit > 0 && (
            <div className="flex justify-between text-sm text-primary">
              <span>Store credit</span>
              <span className="num">−{fmt(storeCredit)}</span>
            </div>
          )}
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Paid</span>
            <span className="num">{fmt(paidSum)}</span>
          </div>
          <div className="flex justify-between items-baseline pt-1">
            <span className="text-sm text-muted-foreground">
              {balance > 0 ? "On tab" : "Change due"}
            </span>
            <span className={`text-2xl font-semibold num ${balance > 0 ? "text-warning" : ""}`}>
              {fmt(balance > 0 ? balance : Math.max(0, paidSum + storeCredit - total))}
            </span>
          </div>
        </div>

        <Button
          className="w-full"
          size="lg"
          disabled={!cart.length || checkout.isPending || (needsCustomer && !customerId)}
          onClick={() => {
            checkout.mutate();
            setCartOpen(false);
          }}
        >
          {checkout.isPending
            ? "Processing..."
            : balance > 0
              ? "Complete & charge balance to tab"
              : "Complete sale"}
        </Button>
      </div>
    </Card>
  );

  return (
    <div>
      <PageHeader
        title="POS Register"
        description="Ring up sales — supports split payment and customer tab for any balance."
        actions={
          isPrivileged ? (
            <Select value={activeBranch} onValueChange={setBranchId}>
              <SelectTrigger className="w-40 md:w-48">
                <SelectValue placeholder="Branch" />
              </SelectTrigger>
              <SelectContent>
                {branches?.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <div className="text-xs px-3 py-1.5 rounded-md bg-muted text-muted-foreground">
              Branch: {branchObj?.name ?? "—"}
            </div>
          )
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_420px]">
        <Card className="p-4">
          <Input
            placeholder="Search products or SKU..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="mb-4"
          />
          <div className="grid gap-2 grid-cols-2 lg:grid-cols-3 max-h-[55vh] lg:max-h-[60vh] overflow-y-auto">
            {filtered.map((p: any) => {
              const s = stock?.[p.id] ?? 0;
              return (
                <button
                  key={p.id}
                  disabled={s <= 0}
                  onClick={() => add(p)}
                  className="text-left rounded-md border p-3 hover:border-primary hover:bg-primary/5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <div className="text-sm font-medium truncate">{p.name}</div>
                  <div className="text-xs text-muted-foreground font-mono mt-0.5">
                    {p.sku ?? "—"}
                  </div>
                  <div className="flex justify-between items-end mt-2">
                    <span className="num text-sm">{fmt(p.price)}</span>
                    <span
                      className={`text-xs ${s <= 0 ? "text-destructive" : s < 5 ? "text-warning" : "text-muted-foreground"}`}
                    >
                      {s} left
                    </span>
                  </div>
                </button>
              );
            })}
            {!filtered.length && (
              <p className="text-sm text-muted-foreground col-span-full p-8 text-center">
                No products. Add some from Inventory.
              </p>
            )}
          </div>
        </Card>

        <div className="hidden lg:block">{CartPanel}</div>
      </div>

      <Button
        className="lg:hidden fixed bottom-4 right-4 z-40 shadow-lg h-12 px-5 rounded-full"
        onClick={() => setCartOpen(true)}
      >
        <ShoppingBag className="size-4 mr-2" />
        Cart {cartCount > 0 && `(${cartCount})`} · {fmt(total)}
      </Button>
      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        <SheetContent side="right" className="w-[95vw] sm:max-w-md p-4 overflow-y-auto">
          {CartPanel}
        </SheetContent>
      </Sheet>
    </div>
  );
}
