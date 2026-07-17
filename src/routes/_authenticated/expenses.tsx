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
import { useBranches, fmtDate, fmtMoney, friendlyError } from "@/lib/queries";
import { Plus } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/expenses")({
  head: () => ({ meta: [{ title: "Expenses — Branch POS Hub" }] }),
  component: Expenses,
});

const CATEGORIES = [
  "Rent",
  "Utilities",
  "Salaries",
  "Supplies",
  "Maintenance",
  "Marketing",
  "Transport",
  "Other",
];

function Expenses() {
  const qc = useQueryClient();
  const { data: branches } = useBranches();
  const { data } = useQuery({
    queryKey: ["expenses"],
    queryFn: async () =>
      (
        await supabase
          .from("expenses")
          .select("*, branches(name)")
          .order("date", { ascending: false })
          .limit(200)
      ).data,
  });
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({
    branch_id: "",
    category: "",
    amount: "",
    note: "",
    date: new Date().toISOString().slice(0, 10),
  });
  const create = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("expenses").insert({
        branch_id: f.branch_id,
        category: f.category,
        amount: Number(f.amount),
        note: f.note || null,
        date: f.date,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Expense logged");
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["expenses"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });
  return (
    <div>
      <PageHeader
        title="Expenses"
        description="Operational spending per branch."
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="size-4 mr-1" />
                Add expense
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>New expense</DialogTitle>
              </DialogHeader>
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label>Branch</Label>
                  <Select value={f.branch_id} onValueChange={(v) => setF({ ...f, branch_id: v })}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select branch" />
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
                  <Label>Category</Label>
                  <Select value={f.category} onValueChange={(v) => setF({ ...f, category: v })}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent>
                      {CATEGORIES.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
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
                  <Label>Date</Label>
                  <Input
                    type="date"
                    value={f.date}
                    onChange={(e) => setF({ ...f, date: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Note</Label>
                  <Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
                </div>
              </div>
              <DialogFooter>
                <Button
                  onClick={() => create.mutate()}
                  disabled={!f.branch_id || !f.category || !f.amount}
                >
                  Save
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
              <TableHead>Date</TableHead>
              <TableHead>Branch</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Note</TableHead>
              <TableHead className="text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data?.map((e: any) => (
              <TableRow key={e.id}>
                <TableCell>{fmtDate(e.date)}</TableCell>
                <TableCell>{e.branches?.name}</TableCell>
                <TableCell>{e.category}</TableCell>
                <TableCell className="text-muted-foreground text-sm">{e.note ?? "—"}</TableCell>
                <TableCell className="text-right num">{fmtMoney(e.amount)}</TableCell>
              </TableRow>
            ))}
            {!data?.length && (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-12 text-muted-foreground">
                  No expenses yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
