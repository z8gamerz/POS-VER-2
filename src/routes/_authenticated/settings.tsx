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
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { Switch } from "@/components/ui/switch";
import { useBranches, useCurrencies, useAppSettings, friendlyError } from "@/lib/queries";
import { Plus, Trash2, Star } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [{ title: "Settings — Branch POS Hub" }] }),
  component: SettingsPage,
});

const METHOD_LABELS: Record<string, string> = {
  gcash: "GCash",
  maya: "Maya / PayMaya",
  bank: "Bank transfer",
  cod: "Cash on Delivery",
  pickup: "Cash on Pickup",
  cash: "Cash",
  card: "Card",
};

function SettingsPage() {
  return (
    <div>
      <PageHeader
        title="Settings"
        description="Currencies, business info, branch storefronts and payment methods."
      />
      <Tabs defaultValue="business">
        <TabsList>
          <TabsTrigger value="business">Business</TabsTrigger>
          <TabsTrigger value="currencies">Currencies</TabsTrigger>
          <TabsTrigger value="branches">Branches</TabsTrigger>
          <TabsTrigger value="payments">Payment methods</TabsTrigger>
        </TabsList>
        <TabsContent value="business" className="mt-4">
          <BusinessTab />
        </TabsContent>
        <TabsContent value="currencies" className="mt-4">
          <CurrenciesTab />
        </TabsContent>
        <TabsContent value="branches" className="mt-4">
          <BranchesTab />
        </TabsContent>
        <TabsContent value="payments" className="mt-4">
          <PaymentMethodsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function BusinessTab() {
  const qc = useQueryClient();
  const { data: settings } = useAppSettings();
  const { data: currencies } = useCurrencies();
  const [f, setF] = useState({
    business_name: "",
    base_currency: "PHP",
    tax_rate: "0",
    receipt_footer: "",
  });

  // Load into local state once
  if (settings && !f.business_name && settings.business_name) {
    setF({
      business_name: settings.business_name ?? "",
      base_currency: settings.base_currency ?? "PHP",
      tax_rate: String(settings.tax_rate ?? 0),
      receipt_footer: settings.receipt_footer ?? "",
    });
  }

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("app_settings")
        .update({
          business_name: f.business_name,
          base_currency: f.base_currency,
          tax_rate: Number(f.tax_rate),
          receipt_footer: f.receipt_footer || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", 1);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Settings saved");
      qc.invalidateQueries({ queryKey: ["app-settings"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });

  return (
    <Card className="p-5 max-w-2xl space-y-4">
      <div className="space-y-1.5">
        <Label>Business name</Label>
        <Input
          value={f.business_name}
          onChange={(e) => setF({ ...f, business_name: e.target.value })}
          maxLength={120}
        />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label>Base currency</Label>
          <Select value={f.base_currency} onValueChange={(v) => setF({ ...f, base_currency: v })}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {currencies?.map((c) => (
                <SelectItem key={c.code} value={c.code}>
                  {c.code} — {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-[11px] text-muted-foreground">
            Dashboard consolidates to this currency.
          </p>
        </div>
        <div className="space-y-1.5">
          <Label>Default tax rate (%)</Label>
          <Input
            type="number"
            step="0.01"
            value={f.tax_rate}
            onChange={(e) => setF({ ...f, tax_rate: e.target.value })}
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label>Receipt footer</Label>
        <Textarea
          value={f.receipt_footer}
          onChange={(e) => setF({ ...f, receipt_footer: e.target.value })}
          rows={2}
          maxLength={300}
        />
      </div>
      <Button onClick={() => save.mutate()} disabled={save.isPending}>
        Save changes
      </Button>
    </Card>
  );
}

function CurrenciesTab() {
  const qc = useQueryClient();
  const { data } = useCurrencies();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ code: "", symbol: "", name: "", decimals: "2", rate_to_base: "1" });

  const create = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("currencies").insert({
        code: f.code.toUpperCase(),
        symbol: f.symbol,
        name: f.name,
        decimals: Number(f.decimals),
        rate_to_base: Number(f.rate_to_base),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Currency added");
      setOpen(false);
      setF({ code: "", symbol: "", name: "", decimals: "2", rate_to_base: "1" });
      qc.invalidateQueries({ queryKey: ["currencies"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });
  const updateRate = useMutation({
    mutationFn: async ({ code, rate }: { code: string; rate: number }) => {
      const { error } = await supabase
        .from("currencies")
        .update({ rate_to_base: rate })
        .eq("code", code);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["currencies"] }),
    onError: (e: any) => toast.error(friendlyError(e)),
  });
  const setBase = useMutation({
    mutationFn: async (code: string) => {
      const { error: e1 } = await supabase
        .from("currencies")
        .update({ is_base: false })
        .neq("code", code);
      if (e1) throw e1;
      const { error: e2 } = await supabase
        .from("currencies")
        .update({ is_base: true, rate_to_base: 1 })
        .eq("code", code);
      if (e2) throw e2;
      const { error: e3 } = await supabase
        .from("app_settings")
        .update({ base_currency: code })
        .eq("id", 1);
      if (e3) throw e3;
    },
    onSuccess: () => {
      toast.success("Base currency updated");
      qc.invalidateQueries({ queryKey: ["currencies"] });
      qc.invalidateQueries({ queryKey: ["app-settings"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });
  const remove = useMutation({
    mutationFn: async (code: string) => {
      const { error } = await supabase.from("currencies").delete().eq("code", code);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["currencies"] }),
    onError: (e: any) => toast.error(friendlyError(e)),
  });

  return (
    <Card>
      <div className="p-4 flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          Manage currencies and exchange rates to the base.
        </p>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm">
              <Plus className="size-4 mr-1" />
              Add currency
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>New currency</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Code (3 letters)</Label>
                  <Input
                    maxLength={3}
                    value={f.code}
                    onChange={(e) => setF({ ...f, code: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Symbol</Label>
                  <Input
                    maxLength={5}
                    value={f.symbol}
                    onChange={(e) => setF({ ...f, symbol: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Name</Label>
                <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Decimals</Label>
                  <Input
                    type="number"
                    min="0"
                    max="4"
                    value={f.decimals}
                    onChange={(e) => setF({ ...f, decimals: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Rate to base</Label>
                  <Input
                    type="number"
                    step="0.0001"
                    value={f.rate_to_base}
                    onChange={(e) => setF({ ...f, rate_to_base: e.target.value })}
                  />
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button onClick={() => create.mutate()} disabled={!f.code || !f.symbol || !f.name}>
                Save
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Code</TableHead>
            <TableHead>Symbol</TableHead>
            <TableHead>Name</TableHead>
            <TableHead>Decimals</TableHead>
            <TableHead className="text-right">Rate to base</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data?.map((c) => (
            <TableRow key={c.code}>
              <TableCell className="font-mono font-medium">
                {c.code}{" "}
                {c.is_base && (
                  <Badge className="ml-1 h-4 text-[10px]">
                    <Star className="size-2.5 mr-0.5" />
                    Base
                  </Badge>
                )}
              </TableCell>
              <TableCell>{c.symbol}</TableCell>
              <TableCell>{c.name}</TableCell>
              <TableCell className="num">{c.decimals}</TableCell>
              <TableCell className="text-right">
                <Input
                  type="number"
                  step="0.0001"
                  defaultValue={c.rate_to_base}
                  disabled={c.is_base}
                  onBlur={(e) => {
                    const v = Number(e.target.value);
                    if (v !== c.rate_to_base) updateRate.mutate({ code: c.code, rate: v });
                  }}
                  className="w-28 ml-auto h-8 text-right num"
                />
              </TableCell>
              <TableCell className="text-right">
                <div className="flex gap-1 justify-end">
                  {!c.is_base && (
                    <Button size="sm" variant="ghost" onClick={() => setBase.mutate(c.code)}>
                      Make base
                    </Button>
                  )}
                  {!c.is_base && (
                    <Button size="icon" variant="ghost" onClick={() => remove.mutate(c.code)}>
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}

function BranchesTab() {
  const qc = useQueryClient();
  const { data: branches } = useBranches();
  const { data: currencies } = useCurrencies();

  const update = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: any }) => {
      const { error } = await supabase.from("branches").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["branches"] }),
    onError: (e: any) => toast.error(friendlyError(e)),
  });

  return (
    <Card>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Branch</TableHead>
            <TableHead>Slug</TableHead>
            <TableHead>Currency</TableHead>
            <TableHead>Hours</TableHead>
            <TableHead className="text-center">Online?</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {branches?.map((b: any) => (
            <TableRow key={b.id}>
              <TableCell className="font-medium">{b.name}</TableCell>
              <TableCell>
                <Input
                  defaultValue={b.slug ?? ""}
                  className="h-8 font-mono text-xs w-40"
                  onBlur={(e) => {
                    if (e.target.value !== b.slug)
                      update.mutate({ id: b.id, patch: { slug: e.target.value } });
                  }}
                />
              </TableCell>
              <TableCell>
                <Select
                  value={b.currency_code ?? "PHP"}
                  onValueChange={(v) => update.mutate({ id: b.id, patch: { currency_code: v } })}
                >
                  <SelectTrigger className="w-32 h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {currencies?.map((c) => (
                      <SelectItem key={c.code} value={c.code}>
                        {c.code}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </TableCell>
              <TableCell>
                <Input
                  defaultValue={b.hours ?? ""}
                  placeholder="Mon–Sat 8am–8pm"
                  className="h-8 w-44"
                  onBlur={(e) => {
                    if (e.target.value !== (b.hours ?? ""))
                      update.mutate({ id: b.id, patch: { hours: e.target.value || null } });
                  }}
                />
              </TableCell>
              <TableCell className="text-center">
                <Switch
                  checked={b.is_public ?? false}
                  onCheckedChange={(v) => update.mutate({ id: b.id, patch: { is_public: v } })}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}

function PaymentMethodsTab() {
  const qc = useQueryClient();
  const { data: branches } = useBranches();
  const [branchId, setBranchId] = useState<string>("");
  const activeBranch = branchId || branches?.[0]?.id || "";

  const { data: methods } = useQuery({
    queryKey: ["payment-methods", activeBranch],
    enabled: !!activeBranch,
    queryFn: async () =>
      (
        await supabase
          .from("branch_payment_methods")
          .select("*")
          .eq("branch_id", activeBranch)
          .order("sort_order")
      ).data ?? [],
  });

  const [open, setOpen] = useState(false);
  const [f, setF] = useState({
    method: "gcash",
    display_name: "",
    account_name: "",
    account_number: "",
    instructions: "",
  });

  const create = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("branch_payment_methods").insert({
        branch_id: activeBranch,
        method: f.method,
        display_name: f.display_name || METHOD_LABELS[f.method],
        account_name: f.account_name || null,
        account_number: f.account_number || null,
        instructions: f.instructions || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Method added");
      setOpen(false);
      setF({
        method: "gcash",
        display_name: "",
        account_name: "",
        account_number: "",
        instructions: "",
      });
      qc.invalidateQueries({ queryKey: ["payment-methods"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });
  const toggle = useMutation({
    mutationFn: async ({ id, enabled }: { id: string; enabled: boolean }) => {
      const { error } = await supabase
        .from("branch_payment_methods")
        .update({ enabled })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["payment-methods"] }),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("branch_payment_methods").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["payment-methods"] }),
  });

  return (
    <Card>
      <div className="p-4 flex items-center justify-between gap-2 flex-wrap">
        <Select value={activeBranch} onValueChange={setBranchId}>
          <SelectTrigger className="w-56">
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
            <Button size="sm" disabled={!activeBranch}>
              <Plus className="size-4 mr-1" />
              Add method
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>New payment method</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Type</Label>
                <Select value={f.method} onValueChange={(v) => setF({ ...f, method: v })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(METHOD_LABELS).map(([k, v]) => (
                      <SelectItem key={k} value={k}>
                        {v}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Display name</Label>
                <Input
                  value={f.display_name}
                  placeholder={METHOD_LABELS[f.method]}
                  onChange={(e) => setF({ ...f, display_name: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Account name</Label>
                  <Input
                    value={f.account_name}
                    onChange={(e) => setF({ ...f, account_name: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Account number</Label>
                  <Input
                    value={f.account_number}
                    onChange={(e) => setF({ ...f, account_number: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Instructions</Label>
                <Textarea
                  rows={2}
                  value={f.instructions}
                  onChange={(e) => setF({ ...f, instructions: e.target.value })}
                />
              </div>
            </div>
            <DialogFooter>
              <Button onClick={() => create.mutate()}>Save</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Method</TableHead>
            <TableHead>Display name</TableHead>
            <TableHead>Account</TableHead>
            <TableHead>Enabled</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {methods?.map((m: any) => (
            <TableRow key={m.id}>
              <TableCell>
                <Badge variant="secondary" className="uppercase">
                  {m.method}
                </Badge>
              </TableCell>
              <TableCell className="font-medium">{m.display_name}</TableCell>
              <TableCell className="text-sm text-muted-foreground">
                {m.account_name && <div>{m.account_name}</div>}
                {m.account_number && <div className="font-mono text-xs">{m.account_number}</div>}
              </TableCell>
              <TableCell>
                <Switch
                  checked={m.enabled}
                  onCheckedChange={(v) => toggle.mutate({ id: m.id, enabled: v })}
                />
              </TableCell>
              <TableCell className="text-right">
                <Button size="icon" variant="ghost" onClick={() => remove.mutate(m.id)}>
                  <Trash2 className="size-3.5" />
                </Button>
              </TableCell>
            </TableRow>
          ))}
          {!methods?.length && (
            <TableRow>
              <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
                No payment methods configured.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </Card>
  );
}
