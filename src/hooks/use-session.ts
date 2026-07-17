import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { db } from "@/integrations/firebase/client";
import type { Session, User } from "@/integrations/firebase/client";

export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const {
      data: { subscription },
    } = db.auth.onAuthStateChange((_e, s) => {
      setSession(s);
    });
    db.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    return () => subscription.unsubscribe();
  }, []);

  return { session, user: session?.user ?? (null as User | null), loading };
}

export function useProfile() {
  const { user } = useSession();
  return useQuery({
    queryKey: ["profile", user?.id],
    enabled: !!user,
    queryFn: async () => {
      if (!user) return null;
      const [{ data: profile }, { data: roles }] = await Promise.all([
        db.from("profiles").select("*, branches(*)").eq("id", user.id).maybeSingle(),
        db.from("user_roles").select("role").eq("user_id", user.id),
      ]);
      return {
        profile,
        roles: (roles ?? []).map((r) => r.role as "admin" | "manager" | "cashier"),
      };
    },
  });
}
