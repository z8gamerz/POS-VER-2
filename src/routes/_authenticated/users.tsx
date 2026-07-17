import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/firebase/client";
import { PageHeader } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { useBranches, friendlyError } from "@/lib/queries";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/users")({
  head: () => ({ meta: [{ title: "Users & Roles — Branch POS Hub" }] }),
  component: Users,
});

const ROLES = ["admin", "manager", "cashier"] as const;

function Users() {
  const qc = useQueryClient();
  const { data: branches } = useBranches();
  const { data } = useQuery({
    queryKey: ["users-list"],
    queryFn: async () => {
      const [{ data: profiles }, { data: roles }] = await Promise.all([
        supabase
          .from("profiles")
          .select("*, branches(name)")
          .order("created_at", { ascending: false }),
        supabase.from("user_roles").select("*"),
      ]);
      const rolesByUser: Record<string, string[]> = {};
      (roles ?? []).forEach((r) => {
        (rolesByUser[r.user_id] ??= []).push(r.role);
      });
      return (profiles ?? []).map((p) => ({ ...p, roles: rolesByUser[p.id] ?? [] }));
    },
  });

  const addRole = useMutation({
    mutationFn: async ({ user_id, role }: { user_id: string; role: string }) => {
      const { error } = await supabase.from("user_roles").insert({ user_id, role: role as any });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users-list"] }),
    onError: (e: any) => toast.error(friendlyError(e)),
  });
  const removeRole = useMutation({
    mutationFn: async ({ user_id, role }: { user_id: string; role: string }) => {
      const { error } = await supabase
        .from("user_roles")
        .delete()
        .eq("user_id", user_id)
        .eq("role", role as any);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users-list"] }),
  });
  const setBranch = useMutation({
    mutationFn: async ({ id, branch_id }: { id: string; branch_id: string | null }) => {
      const { error } = await supabase.from("profiles").update({ branch_id }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users-list"] }),
  });

  return (
    <div>
      <PageHeader title="Users & Roles" description="Manage team access and branch assignment." />
      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Branch</TableHead>
              <TableHead>Roles</TableHead>
              <TableHead className="text-right">Add role</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data?.map((u: any) => (
              <TableRow key={u.id}>
                <TableCell className="font-medium">
                  {u.full_name ?? (
                    <span className="font-mono text-xs text-muted-foreground">
                      {u.id.slice(0, 8)}
                    </span>
                  )}
                </TableCell>
                <TableCell>
                  <Select
                    value={u.branch_id ?? ""}
                    onValueChange={(v) => setBranch.mutate({ id: u.id, branch_id: v || null })}
                  >
                    <SelectTrigger className="w-40 h-8">
                      <SelectValue placeholder="—" />
                    </SelectTrigger>
                    <SelectContent>
                      {branches?.map((b) => (
                        <SelectItem key={b.id} value={b.id}>
                          {b.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    {u.roles.map((r: string) => (
                      <Badge
                        key={r}
                        variant="secondary"
                        className="cursor-pointer"
                        onClick={() => removeRole.mutate({ user_id: u.id, role: r })}
                      >
                        {r} ×
                      </Badge>
                    ))}
                    {!u.roles.length && (
                      <span className="text-xs text-muted-foreground">No roles</span>
                    )}
                  </div>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex gap-1 justify-end">
                    {ROLES.filter((r) => !u.roles.includes(r)).map((r) => (
                      <Button
                        key={r}
                        size="sm"
                        variant="ghost"
                        onClick={() => addRole.mutate({ user_id: u.id, role: r })}
                      >
                        +{r}
                      </Button>
                    ))}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
