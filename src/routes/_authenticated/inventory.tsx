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
import { useBranches, useCategories, useProducts, useSections, fmtMoney, friendlyError } from "@/lib/queries";
import { Plus, Edit2, Trash2 } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/inventory")({
  head: () => ({ meta: [{ title: "Products — Branch POS Hub" }] }),
  component: Inventory,
});

function Inventory() {
  const qc = useQueryClient();
  const { data: products } = useProducts();
  const { data: branches } = useBranches();
  const { data: cats } = useCategories();
  const { data: sections } = useSections();
  const [branchId, setBranchId] = useState<string>("");

  const { data: stock } = useQuery({
    queryKey: ["inventory-stock"],
    queryFn: async () => {
      const { data } = await supabase.from("branch_inventory").select("*");
      return data ?? [];
    },
  });

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", sku: "", category_id: "", section_id: "", price: "", cost: "" });

  const [editingProduct, setEditingProduct] = useState<any | null>(null);
  const [editForm, setEditForm] = useState({ name: "", sku: "", category_id: "", section_id: "", price: "", cost: "" });

  const create = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("products").insert({
        name: form.name,
        sku: form.sku || null,
        category_id: form.category_id || null,
        section_id: form.section_id || null,
        price: Number(form.price || 0),
        cost: Number(form.cost || 0),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Product added");
      setOpen(false);
      setForm({ name: "", sku: "", category_id: "", section_id: "", price: "", cost: "" });
      qc.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });

  const updateProduct = useMutation({
    mutationFn: async () => {
      if (!editingProduct) return;
      const { error } = await supabase
        .from("products")
        .update({
          name: editForm.name,
          sku: editForm.sku || null,
          category_id: editForm.category_id || null,
          section_id: editForm.section_id || null,
          price: Number(editForm.price || 0),
          cost: Number(editForm.cost || 0),
        })
        .eq("id", editingProduct.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Product updated");
      setEditingProduct(null);
      qc.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });

  const deleteProduct = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("products").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Product deleted");
      qc.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });

  const updateStock = useMutation({
    mutationFn: async (v: {
      product_id: string;
      branch_id: string;
      quantity: number;
      reorder_level: number;
    }) => {
      const { error } = await supabase.from("branch_inventory").upsert(v);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["inventory-stock"] }),
    onError: (e: any) => toast.error(friendlyError(e)),
  });

  const filterBranch = branchId || branches?.[0]?.id;
  const stockBy = (pid: string) =>
    (stock ?? []).find((s: any) => s.product_id === pid && s.branch_id === filterBranch);

  return (
    <div>
      <PageHeader
        title="Products"
        description="Master product catalog with per-branch stock."
        actions={
          <>
            <Select value={filterBranch ?? ""} onValueChange={setBranchId}>
              <SelectTrigger className="w-44">
                <SelectValue placeholder="Branch" />
              </SelectTrigger>
              <SelectContent>
                {branches?.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button>
                  <Plus className="size-4 mr-1" />
                  Add product
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>New product</DialogTitle>
                </DialogHeader>
                <div className="space-y-3">
                  <Field
                    label="Name"
                    value={form.name}
                    onChange={(v) => setForm({ ...form, name: v })}
                  />
                  <Field
                    label="SKU"
                    value={form.sku}
                    onChange={(v) => setForm({ ...form, sku: v })}
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>Category</Label>
                      <Select
                        value={form.category_id}
                        onValueChange={(v) => setForm({ ...form, category_id: v })}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select category" />
                        </SelectTrigger>
                        <SelectContent>
                          {cats?.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Product Section</Label>
                      <Select
                        value={form.section_id}
                        onValueChange={(v) => setForm({ ...form, section_id: v })}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select section" />
                        </SelectTrigger>
                        <SelectContent>
                          {sections?.map((s) => (
                            <SelectItem key={s.id} value={s.id}>
                              {s.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Field
                      label="Price"
                      value={form.price}
                      onChange={(v) => setForm({ ...form, price: v })}
                      type="number"
                    />
                    <Field
                      label="Cost"
                      value={form.cost}
                      onChange={(v) => setForm({ ...form, cost: v })}
                      type="number"
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button onClick={() => create.mutate()} disabled={!form.name}>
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
              <TableHead>Product</TableHead>
              <TableHead>SKU</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Section</TableHead>
              <TableHead className="text-right">Price</TableHead>
              <TableHead className="text-right">Cost</TableHead>
              <TableHead className="text-right">Stock</TableHead>
              <TableHead className="text-right">Reorder ≤</TableHead>
              <TableHead className="w-28 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {products?.map((p: any) => {
              const s = stockBy(p.id);
              return (
                <TableRow key={p.id}>
                  <TableCell className="font-medium">{p.name}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {p.sku ?? "—"}
                  </TableCell>
                  <TableCell>{p.categories?.name ?? "—"}</TableCell>
                  <TableCell>{p.sections?.name ?? "—"}</TableCell>
                  <TableCell className="text-right num">{fmtMoney(p.price)}</TableCell>
                  <TableCell className="text-right num">{fmtMoney(p.cost)}</TableCell>
                  <TableCell className="text-right">
                    <Input
                      className="w-20 ml-auto h-8 text-right num"
                      type="number"
                      defaultValue={s?.quantity ?? 0}
                      onBlur={(e) =>
                        filterBranch &&
                        updateStock.mutate({
                          product_id: p.id,
                          branch_id: filterBranch,
                          quantity: Number(e.target.value),
                          reorder_level: s?.reorder_level ?? 5,
                        })
                      }
                    />
                  </TableCell>
                  <TableCell className="text-right">
                    <Input
                      className="w-20 ml-auto h-8 text-right num"
                      type="number"
                      defaultValue={s?.reorder_level ?? 5}
                      onBlur={(e) =>
                        filterBranch &&
                        updateStock.mutate({
                          product_id: p.id,
                          branch_id: filterBranch,
                          quantity: s?.quantity ?? 0,
                          reorder_level: Number(e.target.value),
                        })
                      }
                    />
                  </TableCell>
                  <TableCell className="text-right space-x-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => {
                        setEditingProduct(p);
                        setEditForm({
                          name: p.name || "",
                          sku: p.sku || "",
                          category_id: p.category_id || "",
                          section_id: p.section_id || "",
                          price: String(p.price || 0),
                          cost: String(p.cost || 0),
                        });
                      }}
                      title="Edit Product"
                    >
                      <Edit2 className="size-4 text-muted-foreground hover:text-foreground" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => {
                        if (confirm(`Are you sure you want to delete "${p.name}"?`)) {
                          deleteProduct.mutate(p.id);
                        }
                      }}
                      title="Delete Product"
                    >
                      <Trash2 className="size-4 text-destructive hover:text-destructive/80" />
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
            {!products?.length && (
              <TableRow>
                <TableCell colSpan={9} className="text-center py-12 text-muted-foreground">
                  No products yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Edit Product Dialog */}
      <Dialog open={!!editingProduct} onOpenChange={(open) => !open && setEditingProduct(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Product</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Field
              label="Name"
              value={editForm.name}
              onChange={(v) => setEditForm({ ...editForm, name: v })}
            />
            <Field
              label="SKU"
              value={editForm.sku}
              onChange={(v) => setEditForm({ ...editForm, sku: v })}
            />
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Select
                  value={editForm.category_id}
                  onValueChange={(v) => setEditForm({ ...editForm, category_id: v })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent>
                    {cats?.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Product Section</Label>
                <Select
                  value={editForm.section_id}
                  onValueChange={(v) => setEditForm({ ...editForm, section_id: v })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select section" />
                  </SelectTrigger>
                  <SelectContent>
                    {sections?.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Price"
                value={editForm.price}
                onChange={(v) => setEditForm({ ...editForm, price: v })}
                type="number"
              />
              <Field
                label="Cost"
                value={editForm.cost}
                onChange={(v) => setEditForm({ ...editForm, cost: v })}
                type="number"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingProduct(null)}>
              Cancel
            </Button>
            <Button onClick={() => updateProduct.mutate()} disabled={!editForm.name || updateProduct.isPending}>
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Input type={type} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
