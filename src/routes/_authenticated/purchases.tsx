import { Fragment } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/firebase/client";
import { PageHeader } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useBranches, useProducts, fmtDate, friendlyError, useFormatMoney } from "@/lib/queries";
import { Plus, Trash2, History, Boxes } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/purchases")({
  head: () => ({ meta: [{ title: "Purchases — Branch POS Hub" }] }),
  component: Purchases,
});

type Line = { product_id: string; quantity: number; unit_cost: number; selling_price: number };

function Purchases() {
  return (
    <div>
      <PageHeader
        title="Purchases"
        description="Record supplier purchases and track every product's purchase history."
      />
      <Tabs defaultValue="recent">
        <TabsList>
          <TabsTrigger value="recent">
            <History className="size-4 mr-1.5" />
            Purchase history
          </TabsTrigger>
          <TabsTrigger value="master">
            <Boxes className="size-4 mr-1.5" />
            Master list
          </TabsTrigger>
        </TabsList>
        <TabsContent value="recent" className="mt-4">
          <RecentTab />
        </TabsContent>
        <TabsContent value="master" className="mt-4">
          <MasterTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function RecentTab() {
  const qc = useQueryClient();
  const fmt = useFormatMoney();
  const { data: branches } = useBranches();
  const { data: products } = useProducts();
  const { data: suppliers } = useQuery({
    queryKey: ["suppliers"],
    queryFn: async () => (await supabase.from("suppliers").select("id, name").order("name")).data,
  });
  const { data: purchases } = useQuery({
    queryKey: ["purchases"],
    queryFn: async () =>
      (
        await supabase
          .from("supplier_purchases")
          .select("*, suppliers(name), branches(name), purchase_items(*, products(name, sku))")
          .order("date", { ascending: false })
          .limit(100)
      ).data,
  });

  const [open, setOpen] = useState(false);
  const [head, setHead] = useState({
    supplier_id: "",
    branch_id: "",
    date: new Date().toISOString().slice(0, 10),
    paid: "",
    note: "",
  });
  const [lines, setLines] = useState<Line[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);

  const total = lines.reduce((s, l) => s + Number(l.unit_cost || 0) * Number(l.quantity || 0), 0);

  const reset = () => {
    setHead({
      supplier_id: "",
      branch_id: "",
      date: new Date().toISOString().slice(0, 10),
      paid: "",
      note: "",
    });
    setLines([]);
  };
  const addLine = () =>
    setLines((ls) => [...ls, { product_id: "", quantity: 1, unit_cost: 0, selling_price: 0 }]);
  const setLine = (i: number, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  const removeLine = (i: number) => setLines((ls) => ls.filter((_, idx) => idx !== i));
  const onPickProduct = (i: number, pid: string) => {
    const p = (products as any[])?.find((x) => x.id === pid);
    setLine(i, {
      product_id: pid,
      unit_cost: Number(p?.cost ?? 0),
      selling_price: Number(p?.price ?? 0),
    });
  };

  const create = useMutation({
    mutationFn: async () => {
      if (!head.supplier_id || !head.branch_id) throw new Error("Pick supplier and branch");
      if (!lines.length || lines.some((l) => !l.product_id || l.quantity <= 0))
        throw new Error("Add at least one valid line");
      const { error } = await supabase.rpc("record_purchase", {
        _supplier_id: head.supplier_id,
        _branch_id: head.branch_id,
        _date: head.date,
        _paid: Number(head.paid || 0),
        _note: head.note || "",
        _items: lines as any,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Purchase recorded");
      setOpen(false);
      reset();
      qc.invalidateQueries({ queryKey: ["purchases"] });
      qc.invalidateQueries({ queryKey: ["products"] });
      qc.invalidateQueries({ queryKey: ["branch-stock"] });
      qc.invalidateQueries({ queryKey: ["purchase-master"] });
      qc.invalidateQueries({ queryKey: ["supplier-credits"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });

  return (
    <>
      <div className="flex justify-end mb-4">
        <Dialog
          open={open}
          onOpenChange={(o) => {
            setOpen(o);
            if (!o) reset();
          }}
        >
          <DialogTrigger asChild>
            <Button>
              <Plus className="size-4 mr-1" />
              New purchase
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle>Record purchase</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <Sel
                  label="Supplier"
                  value={head.supplier_id}
                  on={(v) => setHead({ ...head, supplier_id: v })}
                  opts={suppliers?.map((s: any) => ({ v: s.id, l: s.name })) ?? []}
                />
                <Sel
                  label="Branch"
                  value={head.branch_id}
                  on={(v) => setHead({ ...head, branch_id: v })}
                  opts={branches?.map((b) => ({ v: b.id, l: b.name })) ?? []}
                />
                <div className="space-y-1.5">
                  <Label>Date</Label>
                  <Input
                    type="date"
                    value={head.date}
                    onChange={(e) => setHead({ ...head, date: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Paid now</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={head.paid}
                    onChange={(e) => setHead({ ...head, paid: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5 col-span-2">
                  <Label>Note</Label>
                  <Input
                    value={head.note}
                    onChange={(e) => setHead({ ...head, note: e.target.value })}
                  />
                </div>
              </div>

              <div className="border rounded-md">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Product</TableHead>
                      <TableHead className="w-20">Qty</TableHead>
                      <TableHead className="w-28">Unit cost</TableHead>
                      <TableHead className="w-28">Selling price</TableHead>
                      <TableHead className="w-24 text-right">Line</TableHead>
                      <TableHead className="w-10"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lines.map((l, i) => (
                      <TableRow key={i}>
                        <TableCell>
                          <Select value={l.product_id} onValueChange={(v) => onPickProduct(i, v)}>
                            <SelectTrigger>
                              <SelectValue placeholder="Pick product" />
                            </SelectTrigger>
                            <SelectContent>
                              {products?.map((p: any) => (
                                <SelectItem key={p.id} value={p.id}>
                                  {p.name}
                                  {p.sku ? ` · ${p.sku}` : ""}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            min="1"
                            value={l.quantity}
                            onChange={(e) => setLine(i, { quantity: Number(e.target.value) })}
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            step="0.01"
                            value={l.unit_cost}
                            onChange={(e) => setLine(i, { unit_cost: Number(e.target.value) })}
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            step="0.01"
                            value={l.selling_price}
                            onChange={(e) => setLine(i, { selling_price: Number(e.target.value) })}
                          />
                        </TableCell>
                        <TableCell className="text-right num">
                          {fmt(l.unit_cost * l.quantity)}
                        </TableCell>
                        <TableCell>
                          <Button size="icon" variant="ghost" onClick={() => removeLine(i)}>
                            <Trash2 className="size-3" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                    {!lines.length && (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center text-muted-foreground py-6">
                          No items yet.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
                <div className="p-3 flex justify-between items-center border-t">
                  <Button size="sm" variant="outline" onClick={addLine}>
                    <Plus className="size-3 mr-1" />
                    Add line
                  </Button>
                  <div className="flex gap-6 text-sm">
                    <span className="text-muted-foreground">
                      Total: <span className="num font-semibold text-foreground">{fmt(total)}</span>
                    </span>
                    <span className="text-muted-foreground">
                      Balance:{" "}
                      <span className="num font-semibold text-warning">
                        {fmt(Math.max(0, total - Number(head.paid || 0)))}
                      </span>
                    </span>
                  </div>
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button onClick={() => create.mutate()} disabled={create.isPending}>
                {create.isPending ? "Saving..." : "Save purchase"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Supplier</TableHead>
              <TableHead>Branch</TableHead>
              <TableHead className="text-right">Items</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Paid</TableHead>
              <TableHead className="text-right">Balance</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {purchases?.map((p: any) => (
              <Fragment key={p.id}>
                <TableRow
                  className="cursor-pointer"
                  onClick={() => setExpanded(expanded === p.id ? null : p.id)}
                >
                  <TableCell>{fmtDate(p.date)}</TableCell>
                  <TableCell className="font-medium">{p.suppliers?.name}</TableCell>
                  <TableCell>{p.branches?.name}</TableCell>
                  <TableCell className="text-right num">{p.purchase_items?.length ?? 0}</TableCell>
                  <TableCell className="text-right num">{fmt(p.total, p.currency_code)}</TableCell>
                  <TableCell className="text-right num">{fmt(p.paid, p.currency_code)}</TableCell>
                  <TableCell className="text-right num text-warning">
                    {fmt(Number(p.total) - Number(p.paid), p.currency_code)}
                  </TableCell>
                </TableRow>
                {expanded === p.id && (
                  <TableRow>
                    <TableCell colSpan={7} className="bg-muted/30 p-4">
                      <div className="text-xs text-muted-foreground mb-2">
                        {p.note || "No note"}
                      </div>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Product</TableHead>
                            <TableHead className="text-right">Qty</TableHead>
                            <TableHead className="text-right">Unit cost</TableHead>
                            <TableHead className="text-right">Selling price</TableHead>
                            <TableHead className="text-right">Line total</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {p.purchase_items?.map((it: any) => (
                            <TableRow key={it.id}>
                              <TableCell>
                                {it.products?.name}{" "}
                                <span className="text-xs text-muted-foreground font-mono">
                                  {it.products?.sku ?? ""}
                                </span>
                              </TableCell>
                              <TableCell className="text-right num">{it.quantity}</TableCell>
                              <TableCell className="text-right num">
                                {fmt(it.unit_cost, p.currency_code)}
                              </TableCell>
                              <TableCell className="text-right num">
                                {fmt(it.selling_price, p.currency_code)}
                              </TableCell>
                              <TableCell className="text-right num">
                                {fmt(it.line_total, p.currency_code)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            ))}
            {!purchases?.length && (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                  No purchases yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}

function MasterTab() {
  const fmt = useFormatMoney();
  const [search, setSearch] = useState("");
  const [pid, setPid] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ["purchase-master"],
    queryFn: async () => {
      const { data } = await supabase
        .from("purchase_items")
        .select(
          "product_id, quantity, unit_cost, selling_price, supplier_purchases!inner(date, suppliers(name))",
        )
        .order("id", { ascending: false });
      return data ?? [];
    },
  });
  const { data: products } = useProducts();

  const master = useMemo(() => {
    const map = new Map<
      string,
      {
        product_id: string;
        name: string;
        sku: string | null;
        latest_cost: number;
        latest_price: number;
        total_qty: number;
        last_date: string | null;
        suppliers: Set<string>;
      }
    >();
    for (const row of (data ?? []) as any[]) {
      const p = (products as any[])?.find((x) => x.id === row.product_id);
      if (!p) continue;
      const key = row.product_id;
      const existing = map.get(key) ?? {
        product_id: key,
        name: p.name,
        sku: p.sku,
        latest_cost: 0,
        latest_price: 0,
        total_qty: 0,
        last_date: null,
        suppliers: new Set<string>(),
      };
      existing.total_qty += Number(row.quantity);
      const d = row.supplier_purchases?.date as string | null;
      if (!existing.last_date || (d && d > existing.last_date)) {
        existing.last_date = d;
        existing.latest_cost = Number(row.unit_cost);
        existing.latest_price = Number(row.selling_price);
      }
      if (row.supplier_purchases?.suppliers?.name)
        existing.suppliers.add(row.supplier_purchases.suppliers.name);
      map.set(key, existing);
    }
    return Array.from(map.values()).sort((a, b) =>
      (b.last_date ?? "").localeCompare(a.last_date ?? ""),
    );
  }, [data, products]);

  const filtered = master.filter(
    (m) =>
      m.name.toLowerCase().includes(search.toLowerCase()) ||
      (m.sku ?? "").toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <>
      <div className="mb-4">
        <Input
          placeholder="Search by product or SKU..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-sm"
        />
      </div>
      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Product</TableHead>
              <TableHead>SKU</TableHead>
              <TableHead className="text-right">Total qty bought</TableHead>
              <TableHead className="text-right">Latest cost</TableHead>
              <TableHead className="text-right">Latest selling</TableHead>
              <TableHead>Suppliers</TableHead>
              <TableHead>Last bought</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((m) => (
              <TableRow
                key={m.product_id}
                className="cursor-pointer"
                onClick={() => setPid(m.product_id)}
              >
                <TableCell className="font-medium">{m.name}</TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">
                  {m.sku ?? "—"}
                </TableCell>
                <TableCell className="text-right num">{m.total_qty}</TableCell>
                <TableCell className="text-right num">{fmt(m.latest_cost)}</TableCell>
                <TableCell className="text-right num">{fmt(m.latest_price)}</TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {Array.from(m.suppliers).join(", ") || "—"}
                </TableCell>
                <TableCell>{fmtDate(m.last_date)}</TableCell>
              </TableRow>
            ))}
            {!filtered.length && (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                  No purchase history yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      <ProductHistorySheet productId={pid} onClose={() => setPid(null)} />
    </>
  );
}

function ProductHistorySheet({
  productId,
  onClose,
}: {
  productId: string | null;
  onClose: () => void;
}) {
  const fmt = useFormatMoney();
  const { data } = useQuery({
    queryKey: ["product-purchase-history", productId],
    enabled: !!productId,
    queryFn: async () => {
      const { data } = await supabase
        .from("purchase_items")
        .select(
          "quantity, unit_cost, selling_price, line_total, products(name, sku), supplier_purchases(date, suppliers(name), branches(name), currency_code)",
        )
        .eq("product_id", productId!)
        .order("id", { ascending: false });
      return data ?? [];
    },
  });
  const name = (data?.[0] as any)?.products?.name ?? "Product";
  return (
    <Sheet open={!!productId} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>{name} — purchase history</SheetTitle>
        </SheetHeader>
        <div className="mt-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Supplier</TableHead>
                <TableHead>Branch</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead className="text-right">Unit cost</TableHead>
                <TableHead className="text-right">Selling</TableHead>
                <TableHead className="text-right">Line</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data ?? []).map((r: any, i: number) => (
                <TableRow key={i}>
                  <TableCell>{fmtDate(r.supplier_purchases?.date)}</TableCell>
                  <TableCell>{r.supplier_purchases?.suppliers?.name}</TableCell>
                  <TableCell>{r.supplier_purchases?.branches?.name}</TableCell>
                  <TableCell className="text-right num">{r.quantity}</TableCell>
                  <TableCell className="text-right num">
                    {fmt(r.unit_cost, r.supplier_purchases?.currency_code)}
                  </TableCell>
                  <TableCell className="text-right num">
                    {fmt(r.selling_price, r.supplier_purchases?.currency_code)}
                  </TableCell>
                  <TableCell className="text-right num">
                    {fmt(r.line_total, r.supplier_purchases?.currency_code)}
                  </TableCell>
                </TableRow>
              ))}
              {!data?.length && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                    No history.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function Sel({
  label,
  value,
  on,
  opts,
}: {
  label: string;
  value: string;
  on: (v: string) => void;
  opts: { v: string; l: string }[];
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Select value={value} onValueChange={on}>
        <SelectTrigger>
          <SelectValue placeholder="Select..." />
        </SelectTrigger>
        <SelectContent>
          {opts.map((o) => (
            <SelectItem key={o.v} value={o.v}>
              {o.l}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
