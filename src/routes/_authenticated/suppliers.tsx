import { createFileRoute } from "@tanstack/react-router";
import { friendlyError, fmtDate, useFormatMoney } from "@/lib/queries";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/firebase/client";
import { PageHeader } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Plus, Mail, Phone, MapPin, User } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/suppliers")({
  head: () => ({ meta: [{ title: "Suppliers Directory — Branch POS Hub" }] }),
  component: Suppliers,
});

function Suppliers() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);

  const { data: suppliers } = useQuery({
    queryKey: ["suppliers"],
    queryFn: async () => (await supabase.from("suppliers").select("*").order("name")).data ?? [],
  });
  const { data: purchases } = useQuery({
    queryKey: ["supplier-totals"],
    queryFn: async () =>
      (await supabase.from("supplier_purchases").select("supplier_id, total, paid, date")).data ??
      [],
  });
  const { data: credits } = useQuery({
    queryKey: ["supplier-open-credits"],
    queryFn: async () =>
      (
        await supabase
          .from("credits")
          .select("supplier_id, amount, status")
          .in("status", ["open", "partial"])
      ).data ?? [],
  });

  const rows = useMemo(() => {
    return (suppliers ?? []).map((s: any) => {
      const ps = (purchases as any[])?.filter((p) => p.supplier_id === s.id) ?? [];
      const total = ps.reduce((sum, p) => sum + Number(p.total), 0);
      const lastDate =
        ps
          .map((p) => p.date)
          .sort()
          .reverse()[0] ?? null;
      const outstanding =
        (credits as any[])
          ?.filter((c) => c.supplier_id === s.id)
          .reduce((sum, c) => sum + Number(c.amount), 0) ?? 0;
      return {
        ...s,
        total_purchased: total,
        last_purchase: lastDate,
        outstanding,
        purchase_count: ps.length,
      };
    });
  }, [suppliers, purchases, credits]);

  const filtered = rows.filter((r: any) =>
    [r.name, r.phone, r.email, r.contact_person].some((v) =>
      (v ?? "").toLowerCase().includes(search.toLowerCase()),
    ),
  );

  const [open, setOpen] = useState(false);
  const blank = { name: "", contact_person: "", phone: "", email: "", address: "", notes: "" };
  const [f, setF] = useState(blank);
  const create = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("suppliers").insert(f);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Supplier added");
      setOpen(false);
      setF(blank);
      qc.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });

  return (
    <div>
      <PageHeader
        title="Suppliers Directory"
        description="Vendor info, totals, and purchase history."
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="size-4 mr-1" />
                Add supplier
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>New supplier</DialogTitle>
              </DialogHeader>
              <div className="space-y-3">
                <F label="Name" v={f.name} on={(v) => setF({ ...f, name: v })} />
                <F
                  label="Contact person"
                  v={f.contact_person}
                  on={(v) => setF({ ...f, contact_person: v })}
                />
                <div className="grid grid-cols-2 gap-3">
                  <F label="Phone" v={f.phone} on={(v) => setF({ ...f, phone: v })} />
                  <F label="Email" v={f.email} on={(v) => setF({ ...f, email: v })} />
                </div>
                <F label="Address" v={f.address} on={(v) => setF({ ...f, address: v })} />
                <div className="space-y-1.5">
                  <Label>Notes</Label>
                  <Textarea
                    value={f.notes}
                    onChange={(e) => setF({ ...f, notes: e.target.value })}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button onClick={() => create.mutate()} disabled={!f.name}>
                  Save
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        }
      />

      <div className="mb-4">
        <Input
          placeholder="Search by name, contact, phone, or email..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-md"
        />
      </div>

      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead>Phone / Email</TableHead>
              <TableHead className="text-right">Purchases</TableHead>
              <TableHead className="text-right">Outstanding</TableHead>
              <TableHead>Last bought</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((s: any) => (
              <TableRow key={s.id} className="cursor-pointer" onClick={() => setSelected(s.id)}>
                <TableCell className="font-medium">{s.name}</TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {s.contact_person ?? "—"}
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {s.phone ?? "—"}
                  <div className="text-xs">{s.email ?? ""}</div>
                </TableCell>
                <TableCell className="text-right num">{s.purchase_count}</TableCell>
                <TableCell
                  className={`text-right num ${s.outstanding > 0 ? "text-warning font-semibold" : "text-muted-foreground"}`}
                >
                  {s.outstanding > 0 ? s.outstanding.toFixed(2) : "—"}
                </TableCell>
                <TableCell>{fmtDate(s.last_purchase)}</TableCell>
              </TableRow>
            ))}
            {!filtered.length && (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-12 text-muted-foreground">
                  No suppliers.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      <SupplierSheet id={selected} onClose={() => setSelected(null)} />
    </div>
  );
}

function SupplierSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const fmt = useFormatMoney();
  const { data: supplier } = useQuery({
    queryKey: ["supplier", id],
    enabled: !!id,
    queryFn: async () =>
      (await supabase.from("suppliers").select("*").eq("id", id!).maybeSingle()).data,
  });
  const { data: purchases } = useQuery({
    queryKey: ["supplier-purchases", id],
    enabled: !!id,
    queryFn: async () =>
      (
        await supabase
          .from("supplier_purchases")
          .select("*, branches(name)")
          .eq("supplier_id", id!)
          .order("date", { ascending: false })
          .limit(50)
      ).data ?? [],
  });
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="sm:max-w-2xl overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{(supplier as any)?.name ?? "Supplier"}</SheetTitle>
        </SheetHeader>
        {supplier && (
          <div className="mt-6 space-y-4">
            <div className="grid gap-2 text-sm">
              {(supplier as any).contact_person && (
                <div className="flex items-center gap-2">
                  <User className="size-4 text-muted-foreground" />
                  {(supplier as any).contact_person}
                </div>
              )}
              {(supplier as any).phone && (
                <div className="flex items-center gap-2">
                  <Phone className="size-4 text-muted-foreground" />
                  {(supplier as any).phone}
                </div>
              )}
              {(supplier as any).email && (
                <div className="flex items-center gap-2">
                  <Mail className="size-4 text-muted-foreground" />
                  {(supplier as any).email}
                </div>
              )}
              {(supplier as any).address && (
                <div className="flex items-center gap-2">
                  <MapPin className="size-4 text-muted-foreground" />
                  {(supplier as any).address}
                </div>
              )}
              {(supplier as any).notes && (
                <p className="text-muted-foreground border-l-2 pl-3 mt-2">
                  {(supplier as any).notes}
                </p>
              )}
            </div>
            <div>
              <h4 className="font-semibold mb-2 text-sm">Recent purchases</h4>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Branch</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Paid</TableHead>
                    <TableHead className="text-right">Balance</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(purchases ?? []).map((p: any) => (
                    <TableRow key={p.id}>
                      <TableCell>{fmtDate(p.date)}</TableCell>
                      <TableCell>{p.branches?.name}</TableCell>
                      <TableCell className="text-right num">
                        {fmt(p.total, p.currency_code)}
                      </TableCell>
                      <TableCell className="text-right num">
                        {fmt(p.paid, p.currency_code)}
                      </TableCell>
                      <TableCell className="text-right num text-warning">
                        {fmt(Number(p.total) - Number(p.paid), p.currency_code)}
                      </TableCell>
                    </TableRow>
                  ))}
                  {!purchases?.length && (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-6 text-muted-foreground">
                        No purchases yet.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function F({ label, v, on }: { label: string; v: string; on: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Input value={v} onChange={(e) => on(e.target.value)} />
    </div>
  );
}
