import { useQuery } from "@tanstack/react-query";
import { db } from "@/integrations/firebase/client";

/** Map raw Supabase/PostgREST errors to safe, user-friendly messages. */
export function friendlyError(e: unknown): string {
  const err = e as { code?: string; message?: string } | null | undefined;
  const code = err?.code;
  if (code === "23505") return "A record with that value already exists.";
  if (code === "23503") return "A referenced record was not found.";
  if (code === "23502") return "A required field is missing.";
  if (code === "23514") return "The provided value is not allowed.";
  if (code === "22P02") return "One of the values has an invalid format.";
  if (code === "42501" || code === "PGRST301")
    return "You don't have permission to perform this action.";
  if (code === "PGRST116") return "Record not found.";
  const msg = err?.message ?? "";
  if (/invalid login credentials/i.test(msg)) return "Invalid email or password.";
  if (/email not confirmed/i.test(msg)) return "Please confirm your email before signing in.";
  if (/user already registered/i.test(msg)) return "An account with this email already exists.";
  if (/not authorized/i.test(msg)) return "You don't have permission to perform this action.";
  if (/insufficient stock/i.test(msg)) return "Insufficient stock available.";
  if (/invalid philippine mobile/i.test(msg))
    return "Please enter a valid PH mobile (09xxxxxxxxx or +639xxxxxxxxx).";
  if (/cart is empty/i.test(msg)) return "Your cart is empty.";
  if (/delivery address required/i.test(msg)) return "Please provide a delivery address.";
  if (/invalid amount/i.test(msg)) return "Please enter a valid amount.";
  if (/amount exceeds balance/i.test(msg)) return "Amount is more than the outstanding balance.";
  if (/insufficient store credit/i.test(msg))
    return "The customer does not have enough store credit.";
  return "Something went wrong. Please try again.";
}

export const fmtDate = (s: string | null | undefined) =>
  s
    ? new Date(s).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
    : "—";

export const fmtDateTime = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";

/** ===== Currency ===== */
export type Currency = {
  code: string;
  symbol: string;
  name: string;
  decimals: number;
  rate_to_base: number;
  is_base: boolean;
};

export function useCurrencies() {
  return useQuery({
    queryKey: ["currencies"],
    queryFn: async () => {
      const { data } = await db
        .from("currencies")
        .select("*")
        .order("is_base", { ascending: false })
        .order("code");
      return (data ?? []) as Currency[];
    },
    staleTime: 5 * 60_000,
  });
}

export function useAppSettings() {
  return useQuery({
    queryKey: ["app-settings"],
    queryFn: async () => {
      const { data } = await db.from("app_settings").select("*").eq("id", 1).maybeSingle();
      return data;
    },
    staleTime: 5 * 60_000,
  });
}

export function formatMoney(
  amount: number | null | undefined,
  currency?: Currency | string | null,
) {
  const value = Number(amount ?? 0);
  if (typeof currency === "object" && currency) {
    return `${currency.symbol}${value.toLocaleString(undefined, { minimumFractionDigits: currency.decimals, maximumFractionDigits: currency.decimals })}`;
  }
  const code = typeof currency === "string" && currency ? currency : "PHP";
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: code }).format(value);
  } catch {
    return `${code} ${value.toFixed(2)}`;
  }
}

/** Backward-compat alias — defaults to base currency from settings (PHP). */
export const fmtMoney = (n: number | null | undefined, code?: string) =>
  formatMoney(n, code ?? "PHP");

export function useFormatMoney() {
  const { data: currencies } = useCurrencies();
  const { data: settings } = useAppSettings();
  const base =
    currencies?.find((c) => c.is_base) ??
    currencies?.find((c) => c.code === settings?.base_currency);
  return (amount: number | null | undefined, code?: string) => {
    const c = code ? currencies?.find((x) => x.code === code) : base;
    return formatMoney(amount, c ?? code ?? "PHP");
  };
}

/** ===== Common entities ===== */
export function useBranches() {
  return useQuery({
    queryKey: ["branches"],
    queryFn: async () => {
      const { data, error } = await db.from("branches").select("*").order("name");
      if (error) throw error;
      return data;
    },
  });
}

export function useCategories() {
  return useQuery({
    queryKey: ["categories"],
    queryFn: async () => {
      const { data, error } = await db.from("categories").select("*").order("name");
      if (error) throw error;
      return data;
    },
  });
}

export function useSections() {
  return useQuery({
    queryKey: ["sections"],
    queryFn: async () => {
      const { data, error } = await db.from("sections").select("*").order("name");
      if (error) throw error;
      return data;
    },
  });
}

export function useProducts() {
  return useQuery({
    queryKey: ["products"],
    queryFn: async () => {
      const { data, error } = await db
        .from("products")
        .select("*, categories(name), sections(name)")
        .order("name");
      if (error) throw error;
      return data;
    },
  });
}

export function useCustomers() {
  return useQuery({
    queryKey: ["customers"],
    queryFn: async () => {
      const { data, error } = await db
        .from("customers")
        .select("*, branches(name)")
        .order("full_name");
      if (error) throw error;
      return data;
    },
  });
}
