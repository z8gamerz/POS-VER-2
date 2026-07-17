import { createFileRoute } from "@tanstack/react-router";
import { convertToModelMessages, streamText, stepCountIs, tool, type UIMessage } from "ai";
import { z } from "zod";
import { supabase } from "@/integrations/firebase/client";
import { createLovableAiGatewayProvider } from "@/lib/ai-gateway.server";

function getSupabase(authHeader: string | null) {
  return supabase.withAuthHeader(authHeader);
}

export const Route = createFileRoute("/api/assistant")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const apiKey = process.env.LOVABLE_API_KEY;
        if (!apiKey) return new Response("Missing LOVABLE_API_KEY", { status: 500 });

        const authHeader = request.headers.get("authorization");
        if (!authHeader) return new Response("Unauthorized", { status: 401 });

        const body = (await request.json()) as { messages?: UIMessage[] };
        if (!Array.isArray(body.messages)) {
          return new Response("Messages are required", { status: 400 });
        }

        const supabase = getSupabase(authHeader);

        // Verify the user
        const { data: userRes, error: userErr } = await supabase.auth.getUser();
        if (userErr || !userRes.user) return new Response("Unauthorized", { status: 401 });

        const tools = {
          getSalesSummary: tool({
            description:
              "Get a financial P&L summary (revenue, COGS, gross profit, expenses, net profit, outstanding tabs/supplier debt, top products, daily breakdown). Use this for sales / revenue / profit questions.",
            inputSchema: z.object({
              from: z.string().describe("ISO date or datetime, inclusive (e.g. 2026-06-01)"),
              to: z.string().describe("ISO date or datetime, exclusive (e.g. 2026-06-11)"),
              branchId: z.string().uuid().nullable().optional(),
            }),
            execute: async ({ from, to, branchId }) => {
              const { data, error } = await supabase.rpc("pnl_summary", {
                _from: from,
                _to: to,
                _branch_id: branchId ?? null,
              });
              if (error) return { error: error.message };
              return data;
            },
          }),
          getLowStock: tool({
            description: "List products that are at or below a stock threshold in any branch.",
            inputSchema: z.object({
              threshold: z.number().int().min(0).default(5),
              branchId: z.string().uuid().nullable().optional(),
            }),
            execute: async ({ threshold, branchId }) => {
              let q = supabase
                .from("branch_inventory")
                .select("quantity, products(name, sku), branches(name)")
                .lte("quantity", threshold)
                .order("quantity", { ascending: true })
                .limit(50);
              if (branchId) q = q.eq("branch_id", branchId);
              const { data, error } = await q;
              if (error) return { error: error.message };
              return { items: data ?? [] };
            },
          }),
          getOutstandingCredits: tool({
            description:
              "Get money owed: outstanding supplier credits (we owe suppliers) and customer tabs (customers owe us).",
            inputSchema: z.object({}),
            execute: async () => {
              const [sup, cust] = await Promise.all([
                supabase
                  .from("credits")
                  .select("amount, status, note, suppliers(name)")
                  .in("status", ["open", "partial"]),
                supabase
                  .from("customer_credits")
                  .select("balance, type, status, customers(full_name), branches(name)")
                  .in("status", ["open", "partial"])
                  .eq("type", "tab"),
              ]);
              return {
                supplier_credits: sup.data ?? [],
                customer_tabs: cust.data ?? [],
                supplier_total: (sup.data ?? []).reduce(
                  (s, r: any) => s + Number(r.amount || 0),
                  0,
                ),
                customer_total: (cust.data ?? []).reduce(
                  (s, r: any) => s + Number(r.balance || 0),
                  0,
                ),
              };
            },
          }),
          getRecentOrders: tool({
            description: "List the most recent orders (channel, branch, total, status).",
            inputSchema: z.object({
              limit: z.number().int().min(1).max(50).default(10),
            }),
            execute: async ({ limit }) => {
              const { data, error } = await supabase
                .from("orders")
                .select(
                  "created_at, total, status, channel, payment_method, branches(name), customers(full_name)",
                )
                .order("created_at", { ascending: false })
                .limit(limit);
              if (error) return { error: error.message };
              return { orders: data ?? [] };
            },
          }),
          getDatabaseCapacity: tool({
            description:
              "Get database size and per-table row counts / sizes. Use this for database health or capacity questions.",
            inputSchema: z.object({}),
            execute: async () => {
              const { data, error } = await supabase.rpc("db_capacity_summary");
              if (error) return { error: error.message };
              return data;
            },
          }),
          listBranches: tool({
            description: "List all branches in the system with their IDs (for follow-up queries).",
            inputSchema: z.object({}),
            execute: async () => {
              const { data, error } = await supabase
                .from("branches")
                .select("id, name, currency_code");
              if (error) return { error: error.message };
              return { branches: data ?? [] };
            },
          }),
        };

        const gateway = createLovableAiGatewayProvider(apiKey);
        const today = new Date().toISOString();

        const result = streamText({
          model: gateway("google/gemini-3-flash-preview"),
          system: `You are the analyst for "Branch POS Hub", a multi-branch retail POS.
Today's date (UTC): ${today}.
You help staff understand sales, stock, customer/supplier credit, and database capacity.

Guidelines:
- Always use the provided tools to fetch real numbers. Never invent figures.
- For "today", use a from/to range covering today UTC. For "this week" use the last 7 days.
- Format money with the appropriate currency (PHP unless specified).
- Be concise, use bullet lists, and highlight notable findings (low stock, growing debt, slow days).
- If a tool returns an error, explain plainly what went wrong and suggest a remedy.`,
          messages: await convertToModelMessages(body.messages),
          tools,
          stopWhen: stepCountIs(50),
        });

        return result.toUIMessageStreamResponse({ originalMessages: body.messages });
      },
    },
  },
});
