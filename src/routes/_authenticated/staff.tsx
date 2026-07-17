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
import { useBranches, fmtDate, friendlyError } from "@/lib/queries";
import { Plus } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/staff")({
  head: () => ({ meta: [{ title: "Staff — Branch POS Hub" }] }),
  component: Staff,
});

function Staff() {
  const qc = useQueryClient();
  const { data: branches } = useBranches();
  const { data } = useQuery({
    queryKey: ["staff"],
    queryFn: async () =>
      (await supabase.from("staff").select("*, branches(name)").order("name")).data,
  });
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({
    name: "",
    role: "",
    branch_id: "",
    phone: "",
    email: "",
    hire_date: "",
  });
  const create = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("staff").insert({
        name: f.name,
        role: f.role || null,
        branch_id: f.branch_id || null,
        phone: f.phone || null,
        email: f.email || null,
        hire_date: f.hire_date || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Staff added");
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["staff"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });
  return (
    <div>
      <PageHeader
        title="Staff"
        description="Team roster across branches."
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="size-4 mr-1" />
                Add staff
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>New staff member</DialogTitle>
              </DialogHeader>
              <div className="space-y-3">
                <F label="Name" v={f.name} on={(v) => setF({ ...f, name: v })} />
                <F label="Role" v={f.role} on={(v) => setF({ ...f, role: v })} />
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
                <F label="Phone" v={f.phone} on={(v) => setF({ ...f, phone: v })} />
                <F label="Email" v={f.email} on={(v) => setF({ ...f, email: v })} />
                <div className="space-y-1.5">
                  <Label>Hire date</Label>
                  <Input
                    type="date"
                    value={f.hire_date}
                    onChange={(e) => setF({ ...f, hire_date: e.target.value })}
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
      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Branch</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead>Hired</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data?.map((s: any) => (
              <TableRow key={s.id}>
                <TableCell className="font-medium">{s.name}</TableCell>
                <TableCell>{s.role ?? "—"}</TableCell>
                <TableCell>{s.branches?.name ?? "—"}</TableCell>
                <TableCell className="text-muted-foreground">{s.phone ?? "—"}</TableCell>
                <TableCell>{fmtDate(s.hire_date)}</TableCell>
                <TableCell>
                  <Badge variant={s.active ? "default" : "secondary"}>
                    {s.active ? "Active" : "Inactive"}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
            {!data?.length && (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-12 text-muted-foreground">
                  No staff yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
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
