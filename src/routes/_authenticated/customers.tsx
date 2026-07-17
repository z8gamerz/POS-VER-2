import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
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
import { useBranches, friendlyError, useFormatMoney } from "@/lib/queries";
import { Plus, Edit2, Trash2 } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/customers")({
  head: () => ({ meta: [{ title: "Customers — Branch POS Hub" }] }),
  component: Customers,
});

function Customers() {
  const qc = useQueryClient();
  const fmt = useFormatMoney();
  const { data: branches } = useBranches();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [f, setF] = useState({ full_name: "", phone: "", email: "", branch_id: "", notes: "" });
  const [editingCustomer, setEditingCustomer] = useState<any | null>(null);
  const [editF, setEditF] = useState({ full_name: "", phone: "", email: "", branch_id: "", notes: "" });

  const { data } = useQuery({
    queryKey: ["customers-with-balance", search],
    queryFn: async () => {
      let q = supabase.from("customers").select("*, branches(name)").order("full_name").limit(200);
      if (search) q = q.or(`full_name.ilike.%${search}%,phone.ilike.%${search}%`);
      const [cust, credits] = await Promise.all([
        q,
        supabase.from("customer_credits").select("customer_id, type, balance, status"),
      ]);
      const byCust = new Map<string, { tab: number; store: number }>();
      (credits.data ?? []).forEach((c: any) => {
        if (c.status === "paid" || c.status === "void") return;
        const entry = byCust.get(c.customer_id) ?? { tab: 0, store: 0 };
        if (c.type === "tab") entry.tab += Number(c.balance);
        else entry.store += Number(c.balance);
        byCust.set(c.customer_id, entry);
      });
      return (cust.data ?? []).map((c: any) => ({
        ...c,
        ...(byCust.get(c.id) ?? { tab: 0, store: 0 }),
      }));
    },
  });

  const create = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("customers").insert({
        full_name: f.full_name,
        phone: f.phone || null,
        email: f.email || null,
        branch_id: f.branch_id || null,
        notes: f.notes || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Customer added");
      setOpen(false);
      setF({ full_name: "", phone: "", email: "", branch_id: "", notes: "" });
      qc.invalidateQueries({ queryKey: ["customers-with-balance"] });
      qc.invalidateQueries({ queryKey: ["customers"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });

  const update = useMutation({
    mutationFn: async () => {
      if (!editingCustomer) return;
      const { error } = await supabase
        .from("customers")
        .update({
          full_name: editF.full_name,
          phone: editF.phone || null,
          email: editF.email || null,
          branch_id: editF.branch_id || null,
          notes: editF.notes || null,
        })
        .eq("id", editingCustomer.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Customer updated");
      setEditingCustomer(null);
      qc.invalidateQueries({ queryKey: ["customers-with-balance"] });
      qc.invalidateQueries({ queryKey: ["customers"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("customers").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Customer deleted");
      qc.invalidateQueries({ queryKey: ["customers-with-balance"] });
      qc.invalidateQueries({ queryKey: ["customers"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });

  return (
    <div>
      <PageHeader
        title="Customers"
        description="People who buy from your branches."
        actions={
          <>
            <Input
              placeholder="Search name or phone…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-56"
            />
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button>
                  <Plus className="size-4 mr-1" />
                  Add customer
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>New customer</DialogTitle>
                </DialogHeader>
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label>Full name</Label>
                    <Input
                      value={f.full_name}
                      onChange={(e) => setF({ ...f, full_name: e.target.value })}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>Phone</Label>
                      <Input
                        value={f.phone}
                        onChange={(e) => setF({ ...f, phone: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Email</Label>
                      <Input
                        type="email"
                        value={f.email}
                        onChange={(e) => setF({ ...f, email: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Preferred branch</Label>
                    <Select value={f.branch_id} onValueChange={(v) => setF({ ...f, branch_id: v })}>
                      <SelectTrigger>
                        <SelectValue placeholder="—" />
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
                  <div className="space-y-1.5">
                    <Label>Notes</Label>
                    <Textarea
                      value={f.notes}
                      onChange={(e) => setF({ ...f, notes: e.target.value })}
                      rows={2}
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button onClick={() => create.mutate()} disabled={!f.full_name}>
                    Save
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </>
        }
      />
      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Branch</TableHead>
              <TableHead className="text-right">Tab balance</TableHead>
              <TableHead className="text-right">Store credit</TableHead>
              <TableHead className="w-28 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data?.map((c: any) => (
              <TableRow key={c.id}>
                <TableCell className="font-medium">{c.full_name}</TableCell>
                <TableCell className="text-muted-foreground font-mono text-xs">
                  {c.phone ?? "—"}
                </TableCell>
                <TableCell className="text-muted-foreground text-sm">{c.email ?? "—"}</TableCell>
                <TableCell>{c.branches?.name ?? "—"}</TableCell>
                <TableCell className="text-right num">
                  {c.tab > 0 ? (
                    <span className="text-warning">{fmt(c.tab)}</span>
                  ) : (
                    <span className="text-muted-foreground">{fmt(0)}</span>
                  )}
                </TableCell>
                <TableCell className="text-right num">
                  {c.store > 0 ? (
                    <span className="text-primary">{fmt(c.store)}</span>
                  ) : (
                    <span className="text-muted-foreground">{fmt(0)}</span>
                  )}
                </TableCell>
                <TableCell className="text-right space-x-1">
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => {
                      setEditingCustomer(c);
                      setEditF({
                        full_name: c.full_name || "",
                        phone: c.phone || "",
                        email: c.email || "",
                        branch_id: c.branch_id || "",
                        notes: c.notes || "",
                      });
                    }}
                    title="Edit Customer"
                  >
                    <Edit2 className="size-4 text-muted-foreground hover:text-foreground" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => {
                      if (confirm(`Are you sure you want to delete "${c.full_name}"?`)) {
                        del.mutate(c.id);
                      }
                    }}
                    title="Delete Customer"
                  >
                    <Trash2 className="size-4 text-destructive hover:text-destructive/80" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
            {!data?.length && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground py-12">
                  No customers yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Edit Customer Dialog */}
      <Dialog open={!!editingCustomer} onOpenChange={(open) => !open && setEditingCustomer(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Customer</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Full name</Label>
              <Input
                value={editF.full_name}
                onChange={(e) => setEditF({ ...editF, full_name: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Phone</Label>
                <Input
                  value={editF.phone}
                  onChange={(e) => setEditF({ ...editF, phone: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Email</Label>
                <Input
                  type="email"
                  value={editF.email}
                  onChange={(e) => setEditF({ ...editF, email: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Preferred branch</Label>
              <Select value={editF.branch_id} onValueChange={(v) => setEditF({ ...editF, branch_id: v })}>
                <SelectTrigger>
                  <SelectValue placeholder="—" />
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
            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Textarea
                value={editF.notes}
                onChange={(e) => setEditF({ ...editF, notes: e.target.value })}
                rows={2}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingCustomer(null)}>
              Cancel
            </Button>
            <Button onClick={() => update.mutate()} disabled={!editF.full_name || update.isPending}>
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
