import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/firebase/client";
import { PageHeader } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DateRangePicker, type DateRange } from "@/components/date-range-picker";
import { fmtDateTime, formatMoney, friendlyError } from "@/lib/queries";
import { Phone, MapPin, StickyNote } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/orders")({
  head: () => ({ meta: [{ title: "Orders — Branch POS Hub" }] }),
  component: Orders,
});

function defaultRange(): DateRange {
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  t.setDate(t.getDate() + 1);
  const f = new Date(t);
  f.setDate(f.getDate() - 30);
  return { from: f, to: t };
}

const STATUSES = ["pending", "confirmed", "fulfilled", "completed", "cancelled"] as const;

function Orders() {
  const qc = useQueryClient();
  const [open, setOpen] = useState<string | null>(null);
  const [range, setRange] = useState<DateRange>(defaultRange);
  const [channel, setChannel] = useState<"all" | "pos" | "online">("all");

  const { data } = useQuery({
    queryKey: ["orders", range.from.toISOString(), range.to.toISOString(), channel],
    queryFn: async () => {
      let q = supabase
        .from("orders")
        .select("*, branches(name)")
        .gte("created_at", range.from.toISOString())
        .lt("created_at", range.to.toISOString())
        .order("created_at", { ascending: false })
        .limit(500);
      if (channel !== "all") q = q.eq("channel", channel);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });

  const { data: detail } = useQuery({
    queryKey: ["order-items", open],
    enabled: !!open,
    queryFn: async () => {
      const { data } = await supabase.from("order_items").select("*").eq("order_id", open!);
      return data;
    },
  });

  const order = (data ?? []).find((o: any) => o.id === open);

  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase.rpc("set_order_status", { _order_id: id, _status: status });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Order updated");
      qc.invalidateQueries({ queryKey: ["orders"] });
    },
    onError: (e: any) => toast.error(friendlyError(e)),
  });

  const statusVariant = (s: string): any =>
    ({
      pending: "secondary",
      confirmed: "default",
      fulfilled: "default",
      completed: "default",
      cancelled: "destructive",
    })[s] ?? "secondary";

  return (
    <div>
      <PageHeader
        title="Orders"
        description="Sales history across branches and online channels."
        actions={
          <>
            <Tabs value={channel} onValueChange={(v) => setChannel(v as any)}>
              <TabsList>
                <TabsTrigger value="all">All</TabsTrigger>
                <TabsTrigger value="pos">POS</TabsTrigger>
                <TabsTrigger value="online">Online</TabsTrigger>
              </TabsList>
            </Tabs>
            <DateRangePicker value={range} onChange={setRange} />
          </>
        }
      />
      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Order</TableHead>
              <TableHead>Branch</TableHead>
              <TableHead>Channel</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Payment</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Date</TableHead>
              <TableHead className="text-right">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data?.map((o: any) => (
              <TableRow key={o.id} className="cursor-pointer" onClick={() => setOpen(o.id)}>
                <TableCell className="font-mono text-xs">
                  {o.confirmation_code ?? `#${o.id.slice(0, 8)}`}
                </TableCell>
                <TableCell>{o.branches?.name}</TableCell>
                <TableCell>
                  <Badge variant="outline" className="capitalize">
                    {o.channel}
                  </Badge>
                </TableCell>
                <TableCell className="text-sm">{o.customer_name ?? "—"}</TableCell>
                <TableCell className="capitalize">{o.payment_method}</TableCell>
                <TableCell>
                  <Badge variant={statusVariant(o.status)} className="capitalize">
                    {o.status}
                  </Badge>
                </TableCell>
                <TableCell className="text-muted-foreground text-sm">
                  {fmtDateTime(o.created_at)}
                </TableCell>
                <TableCell className="text-right num">
                  {formatMoney(o.total, o.currency_code)}
                </TableCell>
              </TableRow>
            ))}
            {!data?.length && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-muted-foreground py-12">
                  No orders in this range.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      <Sheet open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent className="w-full sm:max-w-md overflow-y-auto">
          <SheetHeader>
            <SheetTitle>
              {order?.confirmation_code ?? `#${open?.slice(0, 8)}`}
              <Badge
                variant={statusVariant(order?.status ?? "pending")}
                className="ml-2 capitalize"
              >
                {order?.status}
              </Badge>
            </SheetTitle>
          </SheetHeader>

          {order && (
            <div className="mt-6 space-y-4">
              {order.channel === "online" && (
                <div className="space-y-2 text-sm border rounded-md p-3 bg-muted/40">
                  <div className="font-medium">{order.customer_name}</div>
                  {order.customer_phone && (
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Phone className="size-3.5" />
                      {order.customer_phone}
                    </div>
                  )}
                  {order.delivery_address && (
                    <div className="flex items-start gap-2 text-muted-foreground">
                      <MapPin className="size-3.5 mt-0.5" />
                      {order.delivery_address}
                    </div>
                  )}
                  {order.customer_note && (
                    <div className="flex items-start gap-2 text-muted-foreground">
                      <StickyNote className="size-3.5 mt-0.5" />
                      {order.customer_note}
                    </div>
                  )}
                  <div className="text-xs text-muted-foreground capitalize pt-1 border-t">
                    {order.delivery_method} · pay with {order.payment_method}
                  </div>
                </div>
              )}

              <div className="space-y-1">
                {detail?.map((it: any) => (
                  <div
                    key={it.id}
                    className="flex justify-between text-sm py-2 border-b last:border-0"
                  >
                    <div>
                      <div className="font-medium">{it.product_name}</div>
                      <div className="num text-xs text-muted-foreground">
                        {formatMoney(it.unit_price, order.currency_code)} × {it.quantity}
                      </div>
                    </div>
                    <div className="num font-medium">
                      {formatMoney(it.line_total, order.currency_code)}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-between text-lg font-semibold pt-3 border-t">
                <span>Total</span>
                <span className="num">{formatMoney(order.total, order.currency_code)}</span>
              </div>

              <div className="space-y-2 pt-4 border-t">
                <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Update status
                </div>
                <Select
                  value={order.status ?? "pending"}
                  onValueChange={(v) => setStatus.mutate({ id: order.id, status: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STATUSES.map((s) => (
                      <SelectItem key={s} value={s} className="capitalize">
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {order.channel === "online" && order.status === "pending" && (
                  <Button
                    className="w-full"
                    onClick={() => setStatus.mutate({ id: order.id, status: "confirmed" })}
                  >
                    Confirm order
                  </Button>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
