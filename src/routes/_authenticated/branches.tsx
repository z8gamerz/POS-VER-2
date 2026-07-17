import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useBranches, friendlyError } from "@/lib/queries";
import { Plus } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/branches")({
  head: () => ({ meta: [{ title: "Branches — Branch POS Hub" }] }),
  component: Branches,
});

function Branches() {
  const qc = useQueryClient();
  const { data } = useBranches();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", address: "", phone: "" });
  const create = useMutation({
    mutationFn: async () => {
      const slug = f.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      const { error } = await supabase.from("branches").insert({ ...f, slug });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Branch added");
      setOpen(false);
      setF({ name: "", address: "", phone: "" });
      qc.invalidateQueries({ queryKey: ["branches"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });
  return (
    <div>
      <PageHeader
        title="Branches"
        description="Locations in your network."
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="size-4 mr-1" />
                Add branch
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>New branch</DialogTitle>
              </DialogHeader>
              <div className="space-y-3">
                <Fi label="Name" v={f.name} on={(v) => setF({ ...f, name: v })} />
                <Fi label="Address" v={f.address} on={(v) => setF({ ...f, address: v })} />
                <Fi label="Phone" v={f.phone} on={(v) => setF({ ...f, phone: v })} />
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
              <TableHead>Address</TableHead>
              <TableHead>Phone</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data?.map((b) => (
              <TableRow key={b.id}>
                <TableCell className="font-medium">{b.name}</TableCell>
                <TableCell className="text-muted-foreground">{b.address ?? "—"}</TableCell>
                <TableCell className="text-muted-foreground">{b.phone ?? "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}

function Fi({ label, v, on }: { label: string; v: string; on: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Input value={v} onChange={(e) => on(e.target.value)} />
    </div>
  );
}
