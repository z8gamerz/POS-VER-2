import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/firebase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  SheetFooter,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { friendlyError, formatMoney } from "@/lib/queries";
import {
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  Search,
  MapPin,
  Phone,
  Clock,
  Store,
  ArrowLeft,
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/shop/$branchSlug")({
  ssr: false,
  head: ({ params }) => ({
    meta: [
      { title: `Shop ${params.branchSlug} — Branch POS Hub` },
      { name: "description", content: `Order online from the ${params.branchSlug} branch.` },
    ],
  }),
  component: Storefront,
});

type Product = {
  id: string;
  name: string;
  description?: string;
  price: number;
  image_url?: string;
  category?: string;
  stock: number;
};
type PaymentMethod = {
  method: string;
  display_name: string;
  account_name?: string;
  account_number?: string;
  instructions?: string;
};
type Currency = {
  code: string;
  symbol: string;
  name: string;
  decimals: number;
  rate_to_base: number;
  is_base: boolean;
};
type Storefront = {
  branch: {
    id: string;
    name: string;
    slug: string;
    address?: string;
    phone?: string;
    hours?: string;
    description?: string;
    currency_code: string;
  };
  products: Product[];
  payment_methods: PaymentMethod[];
  currency: Currency;
};

function Storefront() {
  const { branchSlug } = Route.useParams();
  const navigate = useNavigate();
  const [cart, setCart] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [cat, setCat] = useState<string>("");
  const [sheetOpen, setSheetOpen] = useState(false);

  const [form, setForm] = useState({
    name: "",
    phone: "",
    email: "",
    delivery: "pickup" as "pickup" | "delivery",
    address: "",
    note: "",
    payment: "",
  });

  const { data, isLoading } = useQuery({
    queryKey: ["storefront", branchSlug],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("storefront_branch", { _slug: branchSlug });
      if (error) throw error;
      return data as Storefront | null;
    },
  });

  const place = useMutation({
    mutationFn: async () => {
      const items = Object.entries(cart).map(([product_id, quantity]) => ({
        product_id,
        quantity,
      }));
      const { data: result, error } = await supabase.rpc("place_online_order", {
        _branch_slug: branchSlug,
        _items: items,
        _customer_name: form.name.trim(),
        _customer_phone: form.phone.trim(),
        _customer_email: form.email.trim() || "",
        _payment_method: form.payment,
        _delivery_method: form.delivery,
        _delivery_address: form.delivery === "delivery" ? form.address.trim() : "",
        _customer_note: form.note.trim() || "",
      });
      if (error) throw error;
      return result as unknown as { confirmation_code: string };
    },
    onSuccess: (res) => {
      toast.success("Order placed!");
      setCart({});
      setSheetOpen(false);
      navigate({ to: "/shop/confirmation/$code", params: { code: res.confirmation_code } });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });

  const categories = useMemo(() => {
    const set = new Set<string>();
    data?.products.forEach((p) => p.category && set.add(p.category));
    return Array.from(set).sort();
  }, [data]);

  const filtered = (data?.products ?? []).filter((p) => {
    if (search && !p.name.toLowerCase().includes(search.toLowerCase())) return false;
    if (cat && p.category !== cat) return false;
    return true;
  });

  const cartItems = (data?.products ?? []).filter((p) => cart[p.id]);
  const subtotal = cartItems.reduce((s, p) => s + p.price * (cart[p.id] ?? 0), 0);
  const currency = data?.currency;
  const fmt = (n: number) => formatMoney(n, currency ?? null);

  const add = (id: string, max: number) =>
    setCart((c) => ({ ...c, [id]: Math.min((c[id] ?? 0) + 1, max) }));
  const sub = (id: string) =>
    setCart((c) => {
      const v = (c[id] ?? 0) - 1;
      const next = { ...c };
      if (v <= 0) delete next[id];
      else next[id] = v;
      return next;
    });
  const remove = (id: string) =>
    setCart((c) => {
      const n = { ...c };
      delete n[id];
      return n;
    });

  const selectedMethod = data?.payment_methods.find((m) => m.method === form.payment);

  const canPlace =
    form.name.trim().length > 1 &&
    /^(09[0-9]{9}|\+639[0-9]{9})$/.test(form.phone.trim()) &&
    form.payment &&
    (form.delivery === "pickup" || form.address.trim().length > 4) &&
    cartItems.length > 0;

  if (isLoading) {
    return (
      <div className="min-h-screen grid place-items-center text-muted-foreground">Loading…</div>
    );
  }
  if (!data) {
    return (
      <div className="min-h-screen grid place-items-center px-4 text-center">
        <div>
          <h1 className="text-2xl font-semibold">Branch not found</h1>
          <p className="mt-2 text-muted-foreground">This branch isn't open for online orders.</p>
          <Link to="/shop" className="inline-block mt-6">
            <Button>Browse branches</Button>
          </Link>
        </div>
      </div>
    );
  }

  const cartCount = Object.values(cart).reduce((s, n) => s + n, 0);

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between gap-2">
          <Link
            to="/shop"
            className="flex items-center gap-2 text-sm font-medium hover:text-primary"
          >
            <ArrowLeft className="size-4" /> Branches
          </Link>
          <div className="flex items-center gap-2 font-semibold">
            <Store className="size-4 text-primary" /> {data.branch.name}
          </div>
          <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
            <SheetTrigger asChild>
              <Button variant="outline" size="sm" className="relative">
                <ShoppingCart className="size-4 mr-1" /> Cart
                {cartCount > 0 && <Badge className="ml-2 h-5 min-w-5 px-1.5">{cartCount}</Badge>}
              </Button>
            </SheetTrigger>
            <SheetContent className="w-full sm:max-w-md flex flex-col">
              <SheetHeader>
                <SheetTitle>Your cart</SheetTitle>
              </SheetHeader>
              <div className="flex-1 overflow-y-auto py-4 space-y-3">
                {cartItems.length === 0 && (
                  <p className="text-sm text-muted-foreground text-center py-6">Cart is empty.</p>
                )}
                {cartItems.map((p) => (
                  <div key={p.id} className="flex gap-3 items-start">
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{p.name}</div>
                      <div className="text-xs text-muted-foreground num">
                        {fmt(p.price)} × {cart[p.id]}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        onClick={() => sub(p.id)}
                      >
                        <Minus className="size-3" />
                      </Button>
                      <span className="num w-5 text-center text-sm">{cart[p.id]}</span>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        onClick={() => add(p.id, p.stock)}
                      >
                        <Plus className="size-3" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        onClick={() => remove(p.id)}
                      >
                        <Trash2 className="size-3" />
                      </Button>
                    </div>
                  </div>
                ))}

                {cartItems.length > 0 && (
                  <>
                    <div className="border-t pt-3 flex justify-between text-sm">
                      <span>Subtotal</span>
                      <span className="num font-semibold">{fmt(subtotal)}</span>
                    </div>

                    <div className="space-y-3 pt-2">
                      <div className="space-y-1.5">
                        <Label>Full name</Label>
                        <Input
                          value={form.name}
                          onChange={(e) => setForm({ ...form, name: e.target.value })}
                          maxLength={120}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Mobile number</Label>
                        <Input
                          value={form.phone}
                          onChange={(e) => setForm({ ...form, phone: e.target.value })}
                          placeholder="09XX XXX XXXX"
                          maxLength={13}
                        />
                        <p className="text-[11px] text-muted-foreground">
                          PH format: 09xxxxxxxxx or +639xxxxxxxxx
                        </p>
                      </div>
                      <div className="space-y-1.5">
                        <Label>Email (optional)</Label>
                        <Input
                          type="email"
                          value={form.email}
                          onChange={(e) => setForm({ ...form, email: e.target.value })}
                          maxLength={255}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label>Fulfillment</Label>
                        <RadioGroup
                          value={form.delivery}
                          onValueChange={(v) => setForm({ ...form, delivery: v as any })}
                          className="grid grid-cols-2 gap-2"
                        >
                          <label className="flex items-center gap-2 border rounded-md p-2 cursor-pointer has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                            <RadioGroupItem value="pickup" /> Pickup
                          </label>
                          <label className="flex items-center gap-2 border rounded-md p-2 cursor-pointer has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                            <RadioGroupItem value="delivery" /> Delivery
                          </label>
                        </RadioGroup>
                      </div>

                      {form.delivery === "delivery" && (
                        <div className="space-y-1.5">
                          <Label>Delivery address</Label>
                          <Textarea
                            value={form.address}
                            onChange={(e) => setForm({ ...form, address: e.target.value })}
                            rows={2}
                            maxLength={300}
                          />
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <Label>Payment method</Label>
                        <Select
                          value={form.payment}
                          onValueChange={(v) => setForm({ ...form, payment: v })}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select payment method" />
                          </SelectTrigger>
                          <SelectContent>
                            {data.payment_methods.map((m) => (
                              <SelectItem key={m.method} value={m.method}>
                                {m.display_name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {selectedMethod &&
                          (selectedMethod.account_name ||
                            selectedMethod.account_number ||
                            selectedMethod.instructions) && (
                            <div className="text-xs bg-muted rounded-md p-2.5 space-y-0.5 mt-1">
                              {selectedMethod.account_name && (
                                <div>
                                  <span className="text-muted-foreground">Account name: </span>
                                  {selectedMethod.account_name}
                                </div>
                              )}
                              {selectedMethod.account_number && (
                                <div>
                                  <span className="text-muted-foreground">Account #: </span>
                                  <span className="font-mono">{selectedMethod.account_number}</span>
                                </div>
                              )}
                              {selectedMethod.instructions && (
                                <div className="text-muted-foreground mt-1">
                                  {selectedMethod.instructions}
                                </div>
                              )}
                            </div>
                          )}
                      </div>

                      <div className="space-y-1.5">
                        <Label>Note (optional)</Label>
                        <Textarea
                          value={form.note}
                          onChange={(e) => setForm({ ...form, note: e.target.value })}
                          rows={2}
                          maxLength={500}
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>
              <SheetFooter>
                <Button
                  className="w-full"
                  size="lg"
                  disabled={!canPlace || place.isPending}
                  onClick={() => place.mutate()}
                >
                  {place.isPending ? "Placing order…" : `Place order · ${fmt(subtotal)}`}
                </Button>
              </SheetFooter>
            </SheetContent>
          </Sheet>
        </div>
      </header>

      <section className="max-w-6xl mx-auto px-4 py-6">
        <Card className="p-4 mb-6">
          <div className="grid sm:grid-cols-3 gap-3 text-sm">
            {data.branch.address && (
              <div className="flex items-start gap-2 text-muted-foreground">
                <MapPin className="size-4 mt-0.5 shrink-0" />
                {data.branch.address}
              </div>
            )}
            {data.branch.phone && (
              <div className="flex items-center gap-2 text-muted-foreground">
                <Phone className="size-4 shrink-0" />
                {data.branch.phone}
              </div>
            )}
            {data.branch.hours && (
              <div className="flex items-center gap-2 text-muted-foreground">
                <Clock className="size-4 shrink-0" />
                {data.branch.hours}
              </div>
            )}
          </div>
        </Card>

        <div className="flex flex-col sm:flex-row gap-2 mb-5">
          <div className="relative flex-1">
            <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products…"
              className="pl-9"
            />
          </div>
          {categories.length > 0 && (
            <Select value={cat || "_all"} onValueChange={(v) => setCat(v === "_all" ? "" : v)}>
              <SelectTrigger className="sm:w-48">
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="_all">All categories</SelectItem>
                {categories.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        {filtered.length === 0 ? (
          <Card className="p-10 text-center text-muted-foreground">No products available.</Card>
        ) : (
          <div className="grid gap-4 grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {filtered.map((p) => (
              <Card key={p.id} className="overflow-hidden flex flex-col">
                <div className="aspect-square bg-muted grid place-items-center text-muted-foreground">
                  {p.image_url ? (
                    <img
                      src={p.image_url}
                      alt={p.name}
                      className="size-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <Store className="size-10 opacity-30" />
                  )}
                </div>
                <div className="p-3 flex flex-col flex-1">
                  <div className="text-sm font-medium line-clamp-2 min-h-10">{p.name}</div>
                  {p.category && (
                    <div className="text-[11px] text-muted-foreground mt-0.5">{p.category}</div>
                  )}
                  <div className="flex items-end justify-between mt-2">
                    <div>
                      <div className="num font-semibold">{fmt(p.price)}</div>
                      <div className="text-[11px] text-muted-foreground">{p.stock} in stock</div>
                    </div>
                    {cart[p.id] ? (
                      <div className="flex items-center gap-1">
                        <Button
                          size="icon"
                          variant="outline"
                          className="size-7"
                          onClick={() => sub(p.id)}
                        >
                          <Minus className="size-3" />
                        </Button>
                        <span className="num w-5 text-center text-sm">{cart[p.id]}</span>
                        <Button
                          size="icon"
                          variant="outline"
                          className="size-7"
                          onClick={() => add(p.id, p.stock)}
                        >
                          <Plus className="size-3" />
                        </Button>
                      </div>
                    ) : (
                      <Button size="sm" onClick={() => add(p.id, p.stock)}>
                        Add
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {cartCount > 0 && (
        <div className="fixed bottom-4 right-4 sm:hidden">
          <Button size="lg" className="shadow-lg" onClick={() => setSheetOpen(true)}>
            <ShoppingCart className="size-4 mr-2" /> {cartCount} item{cartCount > 1 ? "s" : ""} ·{" "}
            {fmt(subtotal)}
          </Button>
        </div>
      )}
    </div>
  );
}
