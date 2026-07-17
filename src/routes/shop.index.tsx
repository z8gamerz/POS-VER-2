import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/firebase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { MapPin, Phone, Clock, Store, ArrowRight } from "lucide-react";

export const Route = createFileRoute("/shop/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Shop — Order from your nearest branch" },
      {
        name: "description",
        content:
          "Browse our products and order from your nearest branch with GCash, Maya, bank transfer, or cash on delivery.",
      },
      { property: "og:title", content: "Shop — Order from your nearest branch" },
      {
        property: "og:description",
        content: "Browse our products and order from your nearest branch.",
      },
    ],
  }),
  component: ShopIndex,
});

type Branch = {
  id: string;
  name: string;
  slug: string;
  address?: string;
  phone?: string;
  hours?: string;
  description?: string;
};

function ShopIndex() {
  const { data, isLoading } = useQuery({
    queryKey: ["storefront-branches"],
    queryFn: async () => {
      const { data } = await supabase.rpc("storefront_branches");
      return (data ?? []) as Branch[];
    },
  });

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between">
          <Link to="/shop" className="flex items-center gap-2 font-semibold">
            <div className="size-7 rounded-md bg-primary grid place-items-center text-primary-foreground">
              <Store className="size-4" />
            </div>
            Branch POS Hub
          </Link>
          <Link to="/auth" className="text-sm text-muted-foreground hover:text-foreground">
            Staff login
          </Link>
        </div>
      </header>

      <section className="max-w-6xl mx-auto px-4 py-12 md:py-16 text-center">
        <h1 className="text-3xl md:text-5xl font-semibold tracking-tight">
          Shop from your nearest branch
        </h1>
        <p className="mt-4 text-muted-foreground max-w-xl mx-auto">
          Browse products and pay with GCash, Maya, BPI / BDO, or cash on delivery. Pick up at the
          branch or have it delivered.
        </p>
      </section>

      <section className="max-w-6xl mx-auto px-4 pb-16">
        <h2 className="text-lg font-semibold mb-4">Our branches</h2>
        {isLoading && <p className="text-sm text-muted-foreground">Loading branches…</p>}
        {!isLoading && !data?.length && (
          <Card className="p-10 text-center text-muted-foreground">
            No branches are open for online orders yet. Check back soon.
          </Card>
        )}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {data?.map((b) => (
            <Card key={b.id} className="p-5 flex flex-col">
              <div className="text-lg font-semibold">{b.name}</div>
              {b.description && (
                <p className="text-sm text-muted-foreground mt-1">{b.description}</p>
              )}
              <div className="space-y-1.5 mt-4 text-sm">
                {b.address && (
                  <div className="flex items-start gap-2 text-muted-foreground">
                    <MapPin className="size-4 mt-0.5 shrink-0" />
                    {b.address}
                  </div>
                )}
                {b.phone && (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Phone className="size-4 shrink-0" />
                    {b.phone}
                  </div>
                )}
                {b.hours && (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Clock className="size-4 shrink-0" />
                    {b.hours}
                  </div>
                )}
              </div>
              <Link to="/shop/$branchSlug" params={{ branchSlug: b.slug }} className="mt-5">
                <Button className="w-full">
                  Shop now <ArrowRight className="size-4 ml-1" />
                </Button>
              </Link>
            </Card>
          ))}
        </div>
      </section>

      <footer className="border-t py-6 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} Branch POS Hub
      </footer>
    </div>
  );
}
