import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/firebase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatMoney, fmtDateTime } from "@/lib/queries";
import { CheckCircle2, MapPin, Phone, Store } from "lucide-react";

export const Route = createFileRoute("/shop/confirmation/$code")({
  ssr: false,
  head: ({ params }) => ({ meta: [{ title: `Order ${params.code} — Branch POS Hub` }] }),
  component: Confirmation,
});

function Confirmation() {
  const { code } = Route.useParams();
  const { data, isLoading } = useQuery({
    queryKey: ["storefront-order", code],
    queryFn: async () => {
      const { data } = await supabase.rpc("storefront_order", { _code: code });
      return data as any;
    },
  });

  if (isLoading)
    return (
      <div className="min-h-screen grid place-items-center text-muted-foreground">Loading…</div>
    );
  if (!data) {
    return (
      <div className="min-h-screen grid place-items-center px-4 text-center">
        <div>
          <h1 className="text-2xl font-semibold">Order not found</h1>
          <Link to="/shop" className="inline-block mt-6">
            <Button>Back to shop</Button>
          </Link>
        </div>
      </div>
    );
  }

  const fmt = (n: number) => formatMoney(n, data.currency_code);

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center">
          <Link to="/shop" className="flex items-center gap-2 font-semibold">
            <div className="size-7 rounded-md bg-primary grid place-items-center text-primary-foreground">
              <Store className="size-4" />
            </div>
            Branch POS Hub
          </Link>
        </div>
      </header>

      <section className="max-w-3xl mx-auto px-4 py-10">
        <div className="text-center mb-8">
          <div className="size-14 rounded-full bg-primary/10 text-primary grid place-items-center mx-auto mb-3">
            <CheckCircle2 className="size-7" />
          </div>
          <h1 className="text-2xl font-semibold">Thanks, {data.customer_name?.split(" ")[0]}!</h1>
          <p className="text-muted-foreground mt-1">
            Your order has been received and is awaiting confirmation.
          </p>
          <div className="mt-4 inline-flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Confirmation code:</span>
            <span className="font-mono font-semibold tracking-wider">{data.confirmation_code}</span>
          </div>
        </div>

        <Card className="p-5 space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="font-semibold">Order summary</h2>
            <Badge variant="secondary" className="capitalize">
              {data.status}
            </Badge>
          </div>

          <div className="space-y-2">
            {data.items.map((it: any, i: number) => (
              <div key={i} className="flex justify-between text-sm py-2 border-b last:border-0">
                <div>
                  <div className="font-medium">{it.name}</div>
                  <div className="text-xs text-muted-foreground num">
                    {fmt(it.unit_price)} × {it.quantity}
                  </div>
                </div>
                <div className="num font-medium">{fmt(it.line_total)}</div>
              </div>
            ))}
          </div>

          <div className="flex justify-between text-lg font-semibold pt-2 border-t">
            <span>Total</span>
            <span className="num">{fmt(data.total)}</span>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 pt-4 border-t text-sm">
            <div>
              <div className="text-muted-foreground text-xs uppercase tracking-wide mb-1">
                Branch
              </div>
              <div className="font-medium">{data.branch.name}</div>
              {data.branch.address && (
                <div className="text-muted-foreground flex items-start gap-1.5 mt-1">
                  <MapPin className="size-3.5 mt-0.5" />
                  {data.branch.address}
                </div>
              )}
              {data.branch.phone && (
                <div className="text-muted-foreground flex items-center gap-1.5">
                  <Phone className="size-3.5" />
                  {data.branch.phone}
                </div>
              )}
            </div>
            <div>
              <div className="text-muted-foreground text-xs uppercase tracking-wide mb-1">
                Fulfillment
              </div>
              <div className="font-medium capitalize">{data.delivery_method}</div>
              {data.delivery_address && (
                <div className="text-muted-foreground mt-1">{data.delivery_address}</div>
              )}
              <div className="text-muted-foreground text-xs uppercase tracking-wide mt-3 mb-1">
                Payment
              </div>
              <div className="font-medium capitalize">{data.payment_method}</div>
            </div>
          </div>

          {data.customer_note && (
            <div className="text-sm pt-3 border-t">
              <div className="text-muted-foreground text-xs uppercase tracking-wide mb-1">
                Your note
              </div>
              <p>{data.customer_note}</p>
            </div>
          )}

          <div className="text-xs text-muted-foreground pt-3 border-t">
            Placed {fmtDateTime(data.created_at)} · The branch will contact you on{" "}
            {data.customer_phone} to confirm.
          </div>
        </Card>

        <div className="text-center mt-6">
          <Link to="/shop">
            <Button variant="outline">Back to shop</Button>
          </Link>
        </div>
      </section>
    </div>
  );
}
