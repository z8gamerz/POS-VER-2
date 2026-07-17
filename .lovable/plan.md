# Plan

## 1. Fix the "no permission / something went wrong" errors (root cause)

Audit of `pg_policies` shows many tables only have a SELECT policy (or none) and are missing INSERT/UPDATE/DELETE — that's why saving fails everywhere.

Tables missing write policies that the app writes to: `suppliers`, `credits`, `categories`, `staff`, `branches`, `branch_inventory`, `branch_payment_methods`, `products`, `orders`, `order_items`, `expenses`, `supplier_purchases`, `purchase_items`, `customer_credits`, `app_settings`, `allocations` (only INSERT), and a few more.

One migration that:

- Adds standard write policies on every affected table:
  - admin/manager → full read+write
  - cashier → scoped to `current_branch()` where the table has `branch_id`, read-only otherwise
- Ensures every table has the required `GRANT ... TO authenticated, service_role` (and `anon` only for public storefront reads already in use).
- Removes the broken `Admin access` policy on `purchases` (hard-coded email check; legacy table).

## 2. Make `segarrakim29@gmail.com` a default admin

- Migration upserts an `admin` role into `public.user_roles` for any existing auth user with that email.
- Update `handle_new_user` trigger so that whenever a user signs up with `segarrakim29@gmail.com`, they're granted the `admin` role automatically (in addition to the existing "first user = admin" rule).

## 3. AI Assistant (`/assistant`)

**Backend** — TanStack server function `src/lib/assistant.functions.ts` (auth-gated via `requireSupabaseAuth`):

- Uses AI SDK + Lovable AI Gateway (`google/gemini-3-flash-preview`), `streamText` with `stopWhen: stepCountIs(50)`.
- Exposes tools the model can call (all run server-side under the user's RLS):
  - `getSalesSummary({from,to,branchId?})` → calls existing `pnl_summary` RPC.
  - `getLowStock({threshold,branchId?})` → reads `branch_inventory + products`.
  - `getTopProducts({from,to,limit})` → from `order_items + orders`.
  - `getOutstandingCredits()` → supplier + customer open balances.
  - `getDatabaseCapacity()` → row counts per main table + `pg_database_size` via a new SECURITY DEFINER `db_capacity_summary()` RPC (admin/manager only).
  - `getRecentOrders({limit})`, `getSupplierDebt()`.
- System prompt frames it as the store's analyst; instructs to always cite numbers from tool output, never invent.

**Server route** for streaming: `src/routes/api/assistant.ts` using `toUIMessageStreamResponse`. (Server function for non-streaming tool data; route for chat stream.)

**Frontend** — new route `src/routes/_authenticated/assistant.tsx`:

- AI Elements components: `Conversation`, `Message`, `MessageResponse`, `Tool`, `PromptInput`, `Shimmer`.
- `useChat` with `DefaultChatTransport({ api: "/api/assistant" })`.
- One conversation persisted in `localStorage` (key `assistant-messages`); "New chat" button clears it.
- Quick-action chips: "Today's sales", "Low stock", "Who owes us?", "DB health".
- Renders `message.parts` (text + tool); tool accordion collapsed by default.
- Generates a small custom assistant logo (not Sparkles) for the empty state.

**Nav**: add "AI Assistant" item in `app-shell.tsx` (visible to all roles).

## 4. Files touched

- New: `supabase/migrations/<ts>_fix_write_policies_and_admin.sql`, `src/lib/assistant.functions.ts`, `src/lib/ai-gateway.server.ts` (if not present), `src/routes/api/assistant.ts`, `src/routes/_authenticated/assistant.tsx`, `src/assets/assistant-logo.png`.
- Edited: `src/components/app-shell.tsx` (nav entry), `src/start.ts` (verify `attachSupabaseAuth` middleware), `src/routes/_authenticated/users.tsx` (small note nothing — no change unless needed).
- Install: `ai`, `@ai-sdk/react`, `@ai-sdk/openai-compatible`, AI Elements (`conversation message prompt-input shimmer tool`).

## Out of scope

- Mutating data through the assistant (read-only analysis only).
- Multi-thread chat history (one conversation in localStorage as chosen).
- Rewriting business logic in existing pages beyond RLS policy fixes.
