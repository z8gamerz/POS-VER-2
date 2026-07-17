import * as React from "react";
import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export type DateRange = { from: Date; to: Date };

const PRESETS: { label: string; range: () => DateRange }[] = [
  {
    label: "Today",
    range: () => {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      const t = new Date(d);
      t.setDate(t.getDate() + 1);
      return { from: d, to: t };
    },
  },
  {
    label: "Last 7 days",
    range: () => {
      const t = new Date();
      t.setHours(0, 0, 0, 0);
      t.setDate(t.getDate() + 1);
      const f = new Date(t);
      f.setDate(f.getDate() - 7);
      return { from: f, to: t };
    },
  },
  {
    label: "Last 30 days",
    range: () => {
      const t = new Date();
      t.setHours(0, 0, 0, 0);
      t.setDate(t.getDate() + 1);
      const f = new Date(t);
      f.setDate(f.getDate() - 30);
      return { from: f, to: t };
    },
  },
  {
    label: "This month",
    range: () => {
      const n = new Date();
      const f = new Date(n.getFullYear(), n.getMonth(), 1);
      const t = new Date(n.getFullYear(), n.getMonth() + 1, 1);
      return { from: f, to: t };
    },
  },
  {
    label: "Last month",
    range: () => {
      const n = new Date();
      const f = new Date(n.getFullYear(), n.getMonth() - 1, 1);
      const t = new Date(n.getFullYear(), n.getMonth(), 1);
      return { from: f, to: t };
    },
  },
];

export function DateRangePicker({
  value,
  onChange,
  align = "end",
}: {
  value: DateRange;
  onChange: (r: DateRange) => void;
  align?: "start" | "end";
}) {
  const display = `${format(value.from, "MMM d")} – ${format(new Date(value.to.getTime() - 1), "MMM d, yyyy")}`;
  const [open, setOpen] = React.useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" className={cn("h-9 justify-start text-left font-normal w-auto")}>
          <CalendarIcon className="size-4 mr-2" />
          {display}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0 pointer-events-auto" align={align}>
        <div className="flex">
          <div className="border-r p-2 flex flex-col gap-1 w-36">
            {PRESETS.map((p) => (
              <Button
                key={p.label}
                variant="ghost"
                size="sm"
                className="justify-start"
                onClick={() => {
                  onChange(p.range());
                  setOpen(false);
                }}
              >
                {p.label}
              </Button>
            ))}
          </div>
          <Calendar
            mode="range"
            numberOfMonths={2}
            defaultMonth={value.from}
            selected={{ from: value.from, to: new Date(value.to.getTime() - 1) }}
            onSelect={(r) => {
              if (r?.from && r.to) {
                const t = new Date(r.to);
                t.setHours(0, 0, 0, 0);
                t.setDate(t.getDate() + 1);
                const f = new Date(r.from);
                f.setHours(0, 0, 0, 0);
                onChange({ from: f, to: t });
              }
            }}
            className={cn("p-3 pointer-events-auto")}
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}
