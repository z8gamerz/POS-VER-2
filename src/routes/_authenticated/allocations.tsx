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
import { useBranches, useProducts, fmtDateTime, friendlyError } from "@/lib/queries";
import { useProfile } from "@/hooks/use-session";
import { Plus } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/allocations")({
  head: () => ({ meta: [{ title: "Allocations — Branch POS Hub" }] }),
  component: Allocations,
});

function Allocations() {
  const qc = useQueryClient();
  const { data: branches } = useBranches();
  const { data: products } = useProducts();
  const { data: profile } = useProfile();
  const canApprove = profile?.roles?.some((r) => r === "admin" || r === "manager");
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({
    from_branch: "",
    to_branch: "",
    product_id: "",
    quantity: "",
    note: "",
  });

  const { data } = useQuery({
    queryKey: ["allocations"],
    queryFn: async () => {
      const { data } = await supabase
        .from("allocations")
        .select(
          "*, from:branches!allocations_from_branch_fkey(name), to:branches!allocations_to_branch_fkey(name), products(name)",
        )
        .order("created_at", { ascending: false })
        .limit(100);
      return data;
    },
  });

  const create = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("allocations").insert({
        from_branch: f.from_branch,
        to_branch: f.to_branch,
        product_id: f.product_id,
        quantity: Number(f.quantity),
        note: f.note || null,
        requested_by: profile?.profile?.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Allocation requested");
      setOpen(false);
      setF({ from_branch: "", to_branch: "", product_id: "", quantity: "", note: "" });
      qc.invalidateQueries({ queryKey: ["allocations"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });

  const approve = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("approve_allocation", { _allocation_id: id });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Approved & stock transferred");
      qc.invalidateQueries({ queryKey: ["allocations"] });
      qc.invalidateQueries({ queryKey: ["inventory-stock"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });

  const reject = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("allocations")
        .update({ status: "rejected", resolved_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["allocations"] }),
  });

  return (
    <div>
      <PageHeader
        title="Allocations"
        description="Request and approve stock transfers between branches."
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="size-4 mr-1" />
                Request transfer
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>New transfer</DialogTitle>
              </DialogHeader>
              <div className="space-y-3">
                <Sel
                  label="From branch"
                  value={f.from_branch}
                  onChange={(v) => setF({ ...f, from_branch: v })}
                  options={branches?.map((b) => ({ v: b.id, l: b.name })) ?? []}
                />
                <Sel
                  label="To branch"
                  value={f.to_branch}
                  onChange={(v) => setF({ ...f, to_branch: v })}
                  options={branches?.map((b) => ({ v: b.id, l: b.name })) ?? []}
                />
                <Sel
                  label="Product"
                  value={f.product_id}
                  onChange={(v) => setF({ ...f, product_id: v })}
                  options={products?.map((p: any) => ({ v: p.id, l: p.name })) ?? []}
                />
                <div className="space-y-1.5">
                  <Label>Quantity</Label>
                  <Input
                    type="number"
                    value={f.quantity}
                    onChange={(e) => setF({ ...f, quantity: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Note</Label>
                  <Textarea value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
                </div>
              </div>
              <DialogFooter>
                <Button
                  onClick={() => create.mutate()}
                  disabled={!f.from_branch || !f.to_branch || !f.product_id || !f.quantity}
                >
                  Request
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        }
      />
      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Product</TableHead>
              <TableHead>From</TableHead>
              <TableHead>To</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Requested</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data?.map((a: any) => (
              <TableRow key={a.id}>
                <TableCell className="font-medium">{a.products?.name}</TableCell>
                <TableCell>{a.from?.name}</TableCell>
                <TableCell>{a.to?.name}</TableCell>
                <TableCell className="text-right num">{a.quantity}</TableCell>
                <TableCell>
                  <Badge
                    variant={
                      a.status === "approved"
                        ? "default"
                        : a.status === "rejected"
                          ? "destructive"
                          : "secondary"
                    }
                  >
                    {a.status}
                  </Badge>
                </TableCell>
                <TableCell className="text-muted-foreground text-xs">
                  {fmtDateTime(a.created_at)}
                </TableCell>
                <TableCell className="text-right">
                  {a.status === "pending" && canApprove && (
                    <div className="flex gap-1 justify-end">
                      <Button size="sm" onClick={() => approve.mutate(a.id)}>
                        Approve
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => reject.mutate(a.id)}>
                        Reject
                      </Button>
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {!data?.length && (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                  No transfers yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}

function Sel({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { v: string; l: string }[];
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger>
          <SelectValue placeholder="Select..." />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.v} value={o.v}>
              {o.l}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
