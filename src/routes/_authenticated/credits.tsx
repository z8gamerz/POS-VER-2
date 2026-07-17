import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/firebase/client";
import { PageHeader } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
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
import { fmtDate, friendlyError, useFormatMoney, useCustomers, useBranches } from "@/lib/queries";
import { Plus, Check, Receipt, Gift, Truck, Edit2, Trash2 } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/credits")({
  head: () => ({ meta: [{ title: "Credits — Branch POS Hub" }] }),
  component: Credits,
});

function Credits() {
  return (
    <div>
      <PageHeader
        title="Credits"
        description="Money owed to suppliers, customer tabs, and store credit."
      />
      <Tabs defaultValue="tabs">
        <TabsList>
          <TabsTrigger value="tabs">
            <Receipt className="size-4 mr-1.5" />
            Customer tabs
          </TabsTrigger>
          <TabsTrigger value="store">
            <Gift className="size-4 mr-1.5" />
            Store credit
          </TabsTrigger>
          <TabsTrigger value="suppliers">
            <Truck className="size-4 mr-1.5" />
            Suppliers
          </TabsTrigger>
        </TabsList>
        <TabsContent value="tabs" className="mt-4">
          <CustomerCreditsTab type="tab" />
        </TabsContent>
        <TabsContent value="store" className="mt-4">
          <CustomerCreditsTab type="store" />
        </TabsContent>
        <TabsContent value="suppliers" className="mt-4">
          <SupplierCreditsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function CustomerCreditsTab({ type }: { type: "tab" | "store" }) {
  const qc = useQueryClient();
  const fmt = useFormatMoney();
  const { data: customers } = useCustomers();
  const { data: branches } = useBranches();
  const [open, setOpen] = useState(false);
  const [payOpen, setPayOpen] = useState<string | null>(null);
  const [f, setF] = useState({
    customer_id: "",
    branch_id: "",
    amount: "",
    due_date: "",
    note: "",
  });
  const [pay, setPay] = useState({ amount: "", method: "cash" });
  const [editingCredit, setEditingCredit] = useState<any | null>(null);
  const [editF, setEditF] = useState({
    customer_id: "",
    branch_id: "",
    amount: "",
    due_date: "",
    note: "",
  });

  const { data } = useQuery({
    queryKey: ["customer-credits", type],
    queryFn: async () =>
      (
        await supabase
          .from("customer_credits")
          .select("*, customers(full_name, phone), branches(name)")
          .eq("type", type)
          .order("created_at", { ascending: false })
      ).data ?? [],
  });

  const create = useMutation({
    mutationFn: async () => {
      if (type === "store") {
        const { error } = await supabase.rpc("issue_store_credit", {
          _customer_id: f.customer_id,
          _branch_id: f.branch_id,
          _amount: Number(f.amount),
          _note: f.note || "",
        });
        if (error) throw error;
      } else {
        const branchCur =
          (branches as any[])?.find((b) => b.id === f.branch_id)?.currency_code ?? "PHP";
        const { error } = await supabase.from("customer_credits").insert({
          customer_id: f.customer_id,
          branch_id: f.branch_id,
          type: "tab",
          original_amount: Number(f.amount),
          balance: Number(f.amount),
          currency_code: branchCur,
          due_date: f.due_date || null,
          note: f.note || null,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(type === "store" ? "Store credit issued" : "Tab opened");
      setOpen(false);
      setF({ customer_id: "", branch_id: "", amount: "", due_date: "", note: "" });
      qc.invalidateQueries({ queryKey: ["customer-credits"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });

  const recordPayment = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("record_credit_payment", {
        _credit_id: payOpen!,
        _amount: Number(pay.amount),
        _method: pay.method,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Payment recorded");
      setPayOpen(null);
      setPay({ amount: "", method: "cash" });
      qc.invalidateQueries({ queryKey: ["customer-credits"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });

  const update = useMutation({
    mutationFn: async () => {
      if (!editingCredit) return;
      const { error } = await supabase
        .from("customer_credits")
        .update({
          customer_id: editF.customer_id,
          branch_id: editF.branch_id,
          original_amount: Number(editF.amount),
          balance: Number(editF.amount), // Adjust balance too if editing original credit amount
          due_date: editF.due_date || null,
          note: editF.note || null,
        })
        .eq("id", editingCredit.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Credit updated successfully");
      setEditingCredit(null);
      qc.invalidateQueries({ queryKey: ["customer-credits"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("customer_credits").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Credit deleted successfully");
      qc.invalidateQueries({ queryKey: ["customer-credits"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });

  return (
    <Card>
      <div className="p-4 flex justify-end">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm">
              <Plus className="size-4 mr-1" />
              {type === "tab" ? "New tab" : "Issue store credit"}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{type === "tab" ? "Open a tab" : "Issue store credit"}</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Customer</Label>
                <Select value={f.customer_id} onValueChange={(v) => setF({ ...f, customer_id: v })}>
                  <SelectTrigger>
                    <SelectValue placeholder="Pick customer" />
                  </SelectTrigger>
                  <SelectContent>
                    {customers?.map((c: any) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.full_name} {c.phone ? `· ${c.phone}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Branch</Label>
                <Select value={f.branch_id} onValueChange={(v) => setF({ ...f, branch_id: v })}>
                  <SelectTrigger>
                    <SelectValue placeholder="Pick branch" />
                  </SelectTrigger>
                  <SelectContent>
                    {branches?.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {b.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Amount</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={f.amount}
                    onChange={(e) => setF({ ...f, amount: e.target.value })}
                  />
                </div>
                {type === "tab" && (
                  <div className="space-y-1.5">
                    <Label>Due date</Label>
                    <Input
                      type="date"
                      value={f.due_date}
                      onChange={(e) => setF({ ...f, due_date: e.target.value })}
                    />
                  </div>
                )}
              </div>
              <div className="space-y-1.5">
                <Label>Note</Label>
                <Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
              </div>
            </div>
            <DialogFooter>
              <Button
                onClick={() => create.mutate()}
                disabled={!f.customer_id || !f.branch_id || !f.amount}
              >
                Save
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Customer</TableHead>
            <TableHead>Branch</TableHead>
            <TableHead className="text-right">Original</TableHead>
            <TableHead className="text-right">Balance</TableHead>
            {type === "tab" && <TableHead>Due</TableHead>}
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data?.map((c: any) => (
            <TableRow key={c.id}>
              <TableCell className="font-medium">
                {c.customers?.full_name}
                <div className="text-xs text-muted-foreground font-mono">
                  {c.customers?.phone ?? ""}
                </div>
              </TableCell>
              <TableCell>{c.branches?.name}</TableCell>
              <TableCell className="text-right num">
                {fmt(c.original_amount, c.currency_code)}
              </TableCell>
              <TableCell className="text-right num font-semibold">
                {fmt(c.balance, c.currency_code)}
              </TableCell>
              {type === "tab" && <TableCell>{fmtDate(c.due_date)}</TableCell>}
              <TableCell>
                <Badge
                  variant={
                    c.status === "paid"
                      ? "default"
                      : c.status === "partial"
                        ? "secondary"
                        : "outline"
                  }
                >
                  {c.status}
                </Badge>
              </TableCell>
              <TableCell className="text-right space-x-1">
                {c.status !== "paid" && c.status !== "void" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setPayOpen(c.id);
                      setPay({ amount: String(c.balance), method: "cash" });
                    }}
                  >
                    <Check className="size-4 mr-1" />
                    {type === "tab" ? "Record payment" : "Redeem"}
                  </Button>
                )}
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => {
                    setEditingCredit(c);
                    setEditF({
                      customer_id: c.customer_id || "",
                      branch_id: c.branch_id || "",
                      amount: String(c.original_amount || 0),
                      due_date: c.due_date || "",
                      note: c.note || "",
                    });
                  }}
                  title="Edit Credit"
                >
                  <Edit2 className="size-4 text-muted-foreground hover:text-foreground" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => {
                    if (confirm(`Are you sure you want to delete this credit record?`)) {
                      del.mutate(c.id);
                    }
                  }}
                  title="Delete Credit"
                >
                  <Trash2 className="size-4 text-destructive hover:text-destructive/80" />
                </Button>
              </TableCell>
            </TableRow>
          ))}
          {!data?.length && (
            <TableRow>
              <TableCell
                colSpan={type === "tab" ? 7 : 6}
                className="text-center text-muted-foreground py-12"
              >
                No credits.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      <Dialog open={!!payOpen} onOpenChange={(o) => !o && setPayOpen(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{type === "tab" ? "Record payment" : "Redeem store credit"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Amount</Label>
              <Input
                type="number"
                step="0.01"
                value={pay.amount}
                onChange={(e) => setPay({ ...pay, amount: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Method</Label>
              <Select value={pay.method} onValueChange={(v) => setPay({ ...pay, method: v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="gcash">GCash</SelectItem>
                  <SelectItem value="maya">Maya</SelectItem>
                  <SelectItem value="bank">Bank transfer</SelectItem>
                  <SelectItem value="card">Card</SelectItem>
                  {type === "store" && <SelectItem value="redeem">Redeemed</SelectItem>}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={() => recordPayment.mutate()} disabled={!pay.amount}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function SupplierCreditsTab() {
  const qc = useQueryClient();
  const fmt = useFormatMoney();
  const { data: suppliers } = useQuery({
    queryKey: ["suppliers"],
    queryFn: async () => (await supabase.from("suppliers").select("id, name").order("name")).data,
  });
  const { data } = useQuery({
    queryKey: ["supplier-credits"],
    queryFn: async () =>
      (
        await supabase
          .from("credits")
          .select("*, suppliers(name), supplier_purchases(date, total)")
          .order("due_date", { ascending: true })
      ).data,
  });
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ supplier_id: "", amount: "", due_date: "", note: "" });
  const [payOpen, setPayOpen] = useState<{ id: string; balance: number } | null>(null);
  const [pay, setPay] = useState({ amount: "", method: "cash", note: "" });

  const create = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("credits").insert({
        supplier_id: f.supplier_id,
        amount: Number(f.amount),
        due_date: f.due_date || null,
        note: f.note || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Credit recorded");
      setOpen(false);
      setF({ supplier_id: "", amount: "", due_date: "", note: "" });
      qc.invalidateQueries({ queryKey: ["supplier-credits"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });

  const settle = useMutation({
    mutationFn: async () => {
      if (!payOpen) return;
      const { error } = await supabase.rpc("settle_supplier_credit", {
        _credit_id: payOpen.id,
        _amount: Number(pay.amount),
        _method: pay.method,
        _note: pay.note || undefined,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Payment recorded — purchase updated");
      setPayOpen(null);
      setPay({ amount: "", method: "cash", note: "" });
      qc.invalidateQueries({ queryKey: ["supplier-credits"] });
      qc.invalidateQueries({ queryKey: ["supplier-totals"] });
      qc.invalidateQueries({ queryKey: ["supplier-purchases"] });
      qc.invalidateQueries({ queryKey: ["purchases"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });

  return (
    <Card>
      <div className="p-4 flex justify-end">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm">
              <Plus className="size-4 mr-1" />
              Record credit
            </Button>
          </DialogTrigger>
          <DialogContent className="w-[95vw] max-w-md">
            <DialogHeader>
              <DialogTitle>New supplier credit</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Supplier</Label>
                <Select value={f.supplier_id} onValueChange={(v) => setF({ ...f, supplier_id: v })}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select supplier" />
                  </SelectTrigger>
                  <SelectContent>
                    {suppliers?.map((s: any) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Amount</Label>
                <Input
                  type="number"
                  value={f.amount}
                  onChange={(e) => setF({ ...f, amount: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Due date</Label>
                <Input
                  type="date"
                  value={f.due_date}
                  onChange={(e) => setF({ ...f, due_date: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Note</Label>
                <Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
              </div>
            </div>
            <DialogFooter>
              <Button onClick={() => create.mutate()} disabled={!f.supplier_id || !f.amount}>
                Save
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Supplier</TableHead>
              <TableHead>Linked purchase</TableHead>
              <TableHead className="text-right">Balance</TableHead>
              <TableHead>Due</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Note</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {data?.map((c: any) => (
              <TableRow key={c.id}>
                <TableCell className="font-medium">{c.suppliers?.name}</TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {c.supplier_purchases
                    ? `${fmtDate(c.supplier_purchases.date)} · ${fmt(c.supplier_purchases.total)}`
                    : "—"}
                </TableCell>
                <TableCell className="text-right num">{fmt(c.amount)}</TableCell>
                <TableCell>{fmtDate(c.due_date)}</TableCell>
                <TableCell>
                  <Badge
                    variant={
                      c.status === "settled"
                        ? "default"
                        : c.status === "partial"
                          ? "secondary"
                          : "outline"
                    }
                  >
                    {c.status}
                  </Badge>
                </TableCell>
                <TableCell className="text-muted-foreground text-sm max-w-[200px] truncate">
                  {c.note ?? "—"}
                </TableCell>
                <TableCell className="text-right">
                  {c.status !== "settled" && Number(c.amount) > 0 && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setPayOpen({ id: c.id, balance: Number(c.amount) });
                        setPay({ amount: String(c.amount), method: "cash", note: "" });
                      }}
                    >
                      <Check className="size-4 mr-1" />
                      Record payment
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {!data?.length && (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                  No credits.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={!!payOpen} onOpenChange={(o) => !o && setPayOpen(null)}>
        <DialogContent className="w-[95vw] max-w-md">
          <DialogHeader>
            <DialogTitle>Settle supplier credit</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Outstanding balance:{" "}
              <span className="num font-medium text-foreground">{fmt(payOpen?.balance ?? 0)}</span>.
              Paying in full will mark the linked purchase as fully paid.
            </p>
            <div className="space-y-1.5">
              <Label>Amount</Label>
              <Input
                type="number"
                step="0.01"
                value={pay.amount}
                onChange={(e) => setPay({ ...pay, amount: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Method</Label>
              <Select value={pay.method} onValueChange={(v) => setPay({ ...pay, method: v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="gcash">GCash</SelectItem>
                  <SelectItem value="maya">Maya</SelectItem>
                  <SelectItem value="bank">Bank transfer</SelectItem>
                  <SelectItem value="card">Card</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Note</Label>
              <Input value={pay.note} onChange={(e) => setPay({ ...pay, note: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button
              onClick={() => settle.mutate()}
              disabled={
                !pay.amount ||
                Number(pay.amount) <= 0 ||
                Number(pay.amount) > (payOpen?.balance ?? 0)
              }
            >
              Record payment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
