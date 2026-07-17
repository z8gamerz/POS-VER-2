import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/firebase/client";
import { PageHeader } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { DateRangePicker, type DateRange } from "@/components/date-range-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useBranches, useFormatMoney } from "@/lib/queries";
import {
  TrendingUp,
  ShoppingBag,
  Wallet,
  AlertTriangle,
  Receipt,
  Percent,
  PieChart,
  CircleDollarSign,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart as RPieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard — Branch POS Hub" }] }),
  component: Dashboard,
});

function defaultRange(): DateRange {
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  t.setDate(t.getDate() + 1);
  const f = new Date(t);
  f.setDate(f.getDate() - 30);
  return { from: f, to: t };
}

function Dashboard() {
  const fmt = useFormatMoney();
  const [range, setRange] = useState<DateRange>(defaultRange);
  const [branchId, setBranchId] = useState<string>("");
  const { data: branches } = useBranches();

  const { data: pnl } = useQuery({
    queryKey: ["dashboard-pnl", range.from.toISOString(), range.to.toISOString(), branchId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("pnl_summary", {
        _from: range.from.toISOString(),
        _to: range.to.toISOString(),
        _branch_id: branchId || (undefined as any),
      });
      if (error) throw error;
      return data as any;
    },
  });

  const { data: low } = useQuery({
    queryKey: ["low-stock"],
    queryFn: async () => {
      const { data } = await supabase
        .from("branch_inventory")
        .select("quantity, reorder_level, products(name), branches(name)")
        .limit(200);
      return (data ?? []).filter((r: any) => r.quantity <= r.reorder_level);
    },
  });

  const COLORS = [
    "hsl(var(--primary))",
    "hsl(var(--warning))",
    "#8b5cf6",
    "#06b6d4",
    "#f59e0b",
    "#ef4444",
    "#10b981",
  ];
  const byMethod = useMemo(
    () => (pnl?.by_method ?? []).map((m: any) => ({ name: m.method, value: Number(m.total) })),
    [pnl],
  );

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="Profit & loss in base currency."
        actions={
          <>
            <Select
              value={branchId || "_all"}
              onValueChange={(v) => setBranchId(v === "_all" ? "" : v)}
            >
              <SelectTrigger className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="_all">All branches</SelectItem>
                {branches?.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <DateRangePicker value={range} onChange={setRange} />
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mb-4">
        <Kpi label="Revenue" value={fmt(pnl?.revenue ?? 0)} icon={TrendingUp} tone="primary" />
        <Kpi label="COGS" value={fmt(pnl?.cogs ?? 0)} icon={CircleDollarSign} />
        <Kpi
          label="Gross profit"
          value={fmt(pnl?.gross_profit ?? 0)}
          icon={Receipt}
          sub={`${pnl?.gross_margin ?? 0}% margin`}
          tone={Number(pnl?.gross_profit) > 0 ? "primary" : undefined}
        />
        <Kpi label="Expenses" value={fmt(pnl?.expenses ?? 0)} icon={Wallet} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mb-6">
        <Kpi
          label="Net profit"
          value={fmt(pnl?.net_profit ?? 0)}
          icon={Percent}
          tone={Number(pnl?.net_profit) >= 0 ? "primary" : "warn"}
          large
        />
        <Kpi
          label="Orders"
          value={String(pnl?.orders_count ?? 0)}
          icon={ShoppingBag}
          sub={`Avg ${fmt(pnl?.avg_ticket ?? 0)}`}
        />
        <Kpi
          label="Tabs outstanding"
          value={fmt(pnl?.outstanding_tabs ?? 0)}
          icon={Receipt}
          tone="warn"
        />
        <Kpi
          label="Owed to suppliers"
          value={fmt(pnl?.outstanding_supplier ?? 0)}
          icon={AlertTriangle}
          tone="warn"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3 mb-4">
        <Card className="p-5 lg:col-span-2">
          <h3 className="font-semibold mb-3">Revenue vs expenses</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={pnl?.by_day ?? []}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis
                  dataKey="date"
                  fontSize={11}
                  tickFormatter={(d) =>
                    new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric" })
                  }
                />
                <YAxis fontSize={11} />
                <Tooltip
                  formatter={((v: any) => fmt(Number(v))) as any}
                  labelFormatter={(d) => new Date(d).toLocaleDateString()}
                  contentStyle={{
                    background: "hsl(var(--card))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: 8,
                  }}
                />
                <Legend />
                <Bar dataKey="revenue" fill="hsl(var(--primary))" />
                <Bar dataKey="expenses" fill="hsl(var(--warning))" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card className="p-5">
          <h3 className="font-semibold mb-3">
            <PieChart className="size-4 inline mr-1.5" />
            Sales by payment
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <RPieChart>
                <Pie
                  data={byMethod}
                  dataKey="value"
                  nameKey="name"
                  outerRadius={80}
                  label={(e: any) => e.name}
                >
                  {byMethod.map((_: any, i: number) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={((v: any) => fmt(Number(v))) as any}
                  contentStyle={{
                    background: "hsl(var(--card))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: 8,
                  }}
                />
              </RPieChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="font-semibold mb-4">Top products</h3>
          <div className="space-y-2">
            {(pnl?.by_product ?? []).map((p: any, i: number) => (
              <div
                key={i}
                className="flex justify-between items-center text-sm py-1.5 border-b last:border-0"
              >
                <div>
                  <div className="font-medium">{p.name}</div>
                  <div className="text-xs text-muted-foreground num">{p.qty} sold</div>
                </div>
                <div className="num font-medium">{fmt(p.revenue)}</div>
              </div>
            ))}
            {!(pnl?.by_product ?? []).length && (
              <p className="text-sm text-muted-foreground">No sales in this period.</p>
            )}
          </div>
        </Card>
        <Card className="p-5">
          <h3 className="font-semibold mb-4">Sales by branch</h3>
          <div className="space-y-2">
            {(pnl?.by_branch ?? []).map((p: any, i: number) => (
              <div
                key={i}
                className="flex justify-between items-center text-sm py-1.5 border-b last:border-0"
              >
                <div className="font-medium">{p.branch}</div>
                <div className="num font-medium">{fmt(p.revenue)}</div>
              </div>
            ))}
            {!(pnl?.by_branch ?? []).length && (
              <p className="text-sm text-muted-foreground">No branches yet.</p>
            )}
          </div>
        </Card>
      </div>

      {(low?.length ?? 0) > 0 && (
        <Card className="p-5 mt-4">
          <h3 className="font-semibold mb-4 flex items-center gap-1.5">
            <AlertTriangle className="size-4 text-warning" />
            Low stock
          </h3>
          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
            {(low ?? []).slice(0, 12).map((r: any, i: number) => (
              <div
                key={i}
                className="flex justify-between items-center text-sm py-1.5 px-2 rounded bg-muted/40"
              >
                <div>
                  <div className="font-medium">{r.products?.name}</div>
                  <div className="text-xs text-muted-foreground">{r.branches?.name}</div>
                </div>
                <div className="num text-warning">
                  {r.quantity} / {r.reorder_level}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

function Kpi({
  label,
  value,
  icon: Icon,
  tone,
  sub,
  large,
}: {
  label: string;
  value: string;
  icon: any;
  tone?: "primary" | "warn";
  sub?: string;
  large?: boolean;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between">
        <div className="min-w-0">
          <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
          <div className={`${large ? "text-3xl" : "text-2xl"} font-semibold mt-1 num truncate`}>
            {value}
          </div>
          {sub && <div className="text-xs text-muted-foreground mt-0.5">{sub}</div>}
        </div>
        <div
          className={`size-9 rounded-md grid place-items-center shrink-0 ${tone === "primary" ? "bg-primary/10 text-primary" : tone === "warn" ? "bg-warning/15 text-warning" : "bg-muted text-muted-foreground"}`}
        >
          <Icon className="size-4" />
        </div>
      </div>
    </Card>
  );
}
