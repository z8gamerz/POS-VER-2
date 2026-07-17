import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard,
  ShoppingCart,
  Receipt,
  Package,
  FolderTree,
  Layers,
  ArrowRightLeft,
  Truck,
  ClipboardList,
  CreditCard,
  Users,
  Wallet,
  Building2,
  UserCog,
  LogOut,
  Bell,
  UserSquare2,
  Settings,
  Store,
  Menu,
  Sparkles,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { db } from "@/integrations/firebase/client";
import { useProfile, useSession } from "@/hooks/use-session";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent } from "@/components/ui/sheet";

type Role = "admin" | "manager" | "cashier";
type NavItem = {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  section: string;
  minRole?: Role;
};

const NAV: NavItem[] = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, section: "Overview" },
  { to: "/assistant", label: "AI Assistant", icon: Sparkles, section: "Overview" },
  { to: "/pos", label: "POS Register", icon: ShoppingCart, section: "Sales" },
  { to: "/orders", label: "Orders", icon: Receipt, section: "Sales" },
  { to: "/customers", label: "Customers", icon: UserSquare2, section: "Sales" },
  { to: "/credits", label: "Credits", icon: CreditCard, section: "Sales" },
  { to: "/inventory", label: "Products", icon: Package, section: "Inventory", minRole: "manager" },
  {
    to: "/categories",
    label: "Categories",
    icon: FolderTree,
    section: "Inventory",
    minRole: "manager",
  },
  {
    to: "/sections",
    label: "Product Sections",
    icon: Layers,
    section: "Inventory",
    minRole: "manager",
  },
  { to: "/allocations", label: "Allocations", icon: ArrowRightLeft, section: "Inventory" },
  { to: "/suppliers", label: "Suppliers", icon: Truck, section: "Suppliers", minRole: "manager" },
  {
    to: "/purchases",
    label: "Purchases",
    icon: ClipboardList,
    section: "Suppliers",
    minRole: "manager",
  },
  { to: "/staff", label: "Staff", icon: Users, section: "Operations", minRole: "manager" },
  { to: "/expenses", label: "Expenses", icon: Wallet, section: "Operations" },
  { to: "/branches", label: "Branches", icon: Building2, section: "Admin" },
  { to: "/users", label: "Users & Roles", icon: UserCog, section: "Admin" },
  { to: "/settings", label: "Settings", icon: Settings, section: "Admin" },
];

function roleRank(r?: Role) {
  return r === "admin" ? 3 : r === "manager" ? 2 : r === "cashier" ? 1 : 0;
}

export function AppShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { user } = useSession();
  const { data } = useProfile();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [mobileOpen, setMobileOpen] = useState(false);

  const highestRole: Role = data?.roles?.includes("admin")
    ? "admin"
    : data?.roles?.includes("manager")
      ? "manager"
      : "cashier";
  const userRank = roleRank(highestRole);

  const visible = NAV.filter((n) => !n.minRole || userRank >= roleRank(n.minRole));
  const sections = visible.reduce<Record<string, NavItem[]>>((acc, n) => {
    (acc[n.section] ??= []).push(n);
    return acc;
  }, {});

  const initials = (data?.profile?.full_name || user?.email || "?")
    .split(" ")
    .map((s: string) => s[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const sidebarContent = (
    <>
      <div className="px-5 py-5 border-b border-sidebar-border">
        <div className="flex items-center gap-2">
          <div className="size-8 rounded-md bg-primary grid place-items-center text-primary-foreground font-bold">
            B
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight">Branch POS Hub</div>
            <div className="text-[11px] text-sidebar-foreground/60">
              {data?.profile?.branches?.name ?? "All branches"}
            </div>
          </div>
        </div>
      </div>
      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-5">
        {Object.entries(sections).map(([title, items]) => (
          <div key={title}>
            <div className="px-2 mb-1.5 text-[10px] uppercase tracking-wider text-sidebar-foreground/50 font-semibold">
              {title}
            </div>
            <ul className="space-y-0.5">
              {items.map((n) => {
                const active = pathname === n.to || pathname.startsWith(n.to + "/");
                const Icon = n.icon;
                return (
                  <li key={n.to}>
                    <Link
                      to={n.to}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        "flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-sm transition-colors",
                        active
                          ? "bg-sidebar-accent text-sidebar-accent-foreground"
                          : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
                      )}
                    >
                      <Icon className="size-4" />
                      {n.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        <div>
          <div className="px-2 mb-1.5 text-[10px] uppercase tracking-wider text-sidebar-foreground/50 font-semibold">
            Public
          </div>
          <a
            href="/shop"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
          >
            <Store className="size-4" />
            View storefront
          </a>
        </div>
      </nav>
      <div className="p-3 border-t border-sidebar-border flex items-center gap-2">
        <Avatar className="size-8">
          <AvatarFallback className="bg-sidebar-accent text-sidebar-accent-foreground text-xs">
            {initials}
          </AvatarFallback>
        </Avatar>
        <div className="flex-1 min-w-0">
          <div className="text-xs font-medium truncate">
            {data?.profile?.full_name ?? user?.email}
          </div>
          <div className="flex gap-1 mt-0.5">
            {data?.roles?.map((r) => (
              <Badge key={r} variant="secondary" className="h-4 px-1.5 text-[9px] uppercase">
                {r}
              </Badge>
            ))}
          </div>
        </div>
        <Button
          size="icon"
          variant="ghost"
          className="text-sidebar-foreground/70 hover:text-sidebar-accent-foreground hover:bg-sidebar-accent"
          onClick={async () => {
            await db.auth.signOut();
            navigate({ to: "/auth" });
          }}
        >
          <LogOut className="size-4" />
        </Button>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="hidden md:flex w-64 flex-col bg-sidebar text-sidebar-foreground border-r border-sidebar-border">
        {sidebarContent}
      </aside>
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side="left"
          className="p-0 w-72 bg-sidebar text-sidebar-foreground flex flex-col [&>button]:text-sidebar-foreground"
        >
          {sidebarContent}
        </SheetContent>
      </Sheet>
      <main className="flex-1 min-w-0">
        <header className="sticky top-0 z-30 h-14 border-b bg-card flex items-center justify-between px-4 md:px-6">
          <div className="flex items-center gap-2 min-w-0">
            <Button
              size="icon"
              variant="ghost"
              className="md:hidden"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="size-5" />
            </Button>
            <div className="text-sm text-muted-foreground truncate">
              {NAV.find((n) => pathname === n.to || pathname.startsWith(n.to + "/"))?.label ??
                "Home"}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button size="icon" variant="ghost">
              <Bell className="size-4" />
            </Button>
          </div>
        </header>
        <div className="p-4 md:p-8">{children}</div>
      </main>
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between mb-6 gap-4 flex-wrap">
      <div className="min-w-0">
        <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-foreground">
          {title}
        </h1>
        {description && <p className="text-sm text-muted-foreground mt-1">{description}</p>}
      </div>
      {actions && <div className="flex gap-2 flex-wrap">{actions}</div>}
    </div>
  );
}
