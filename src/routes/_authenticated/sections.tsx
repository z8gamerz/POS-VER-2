import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/firebase/client";
import { PageHeader } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSections, friendlyError } from "@/lib/queries";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Plus, Edit2, Trash2 } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/sections")({
  head: () => ({ meta: [{ title: "Product Sections — Branch POS Hub" }] }),
  component: Sections,
});

function Sections() {
  const qc = useQueryClient();
  const { data: sections, isLoading } = useSections();
  const [name, setName] = useState("");
  const [editSection, setEditSection] = useState<{ id: string; name: string } | null>(null);

  const add = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("sections").insert({ name });
      if (error) throw error;
    },
    onSuccess: () => {
      setName("");
      toast.success("Section added successfully");
      qc.invalidateQueries({ queryKey: ["sections"] });
    },
    onError: (e: unknown) => toast.error(friendlyError(e)),
  });

  const update = useMutation({
    mutationFn: async () => {
      if (!editSection) return;
      const { error } = await supabase
        .from("sections")
        .update({ name: editSection.name })
        .eq("id", editSection.id);
      if (error) throw error;
    },
    onSuccess: () => {
      setEditSection(null);
      toast.success("Section updated successfully");
      qc.invalidateQueries({ queryKey: ["sections"] });
    },
    onError: (e: unknown) => toast.error(friendlyError(e)),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("sections").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Section deleted successfully");
      qc.invalidateQueries({ queryKey: ["sections"] });
    },
    onError: (e: unknown) => toast.error(friendlyError(e)),
  });

  return (
    <div>
      <PageHeader
        title="Product Sections"
        description="Organize your branch into physical layout areas or display sections (e.g., Beverage Bar, Pastry Rack)."
      />

      <Card className="p-4 mb-6 flex gap-2 items-center">
        <Input
          placeholder="New section name (e.g. Hot Kitchen, Grab & Go)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && name && add.mutate()}
          className="flex-1"
        />
        <Button onClick={() => name && add.mutate()} disabled={!name || add.isPending}>
          <Plus className="size-4 mr-1" />
          Add Section
        </Button>
      </Card>

      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Section Name</TableHead>
              <TableHead className="w-32 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={2} className="text-center py-8 text-muted-foreground">
                  Loading sections...
                </TableCell>
              </TableRow>
            ) : sections && sections.length > 0 ? (
              sections.map((sec) => (
                <TableRow key={sec.id}>
                  <TableCell className="font-medium">{sec.name}</TableCell>
                  <TableCell className="text-right space-x-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => setEditSection({ id: sec.id, name: sec.name })}
                      title="Edit Section"
                    >
                      <Edit2 className="size-4 text-muted-foreground hover:text-foreground" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => {
                        if (confirm(`Are you sure you want to delete the section "${sec.name}"?`)) {
                          del.mutate(sec.id);
                        }
                      }}
                      title="Delete Section"
                    >
                      <Trash2 className="size-4 text-destructive hover:text-destructive/80" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={2} className="text-center py-8 text-muted-foreground">
                  No product sections found. Add one above!
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Edit Dialog */}
      <Dialog open={!!editSection} onOpenChange={(open) => !open && setEditSection(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Product Section</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Section Name</label>
              <Input
                value={editSection?.name ?? ""}
                onChange={(e) =>
                  setEditSection((prev) => (prev ? { ...prev, name: e.target.value } : null))
                }
                placeholder="Enter section name"
                onKeyDown={(e) => e.key === "Enter" && editSection?.name && update.mutate()}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditSection(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => update.mutate()}
              disabled={!editSection?.name || update.isPending}
            >
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
