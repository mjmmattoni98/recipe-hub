"use client";

import { cn } from "@/lib/utils";
import { useLinkStatus } from "next/link";

// Shows that a click registered while the server prepares the next page. It must
// be inside a Link and is always rendered, so nothing moves. The delay keeps it
// from flashing when the page arrives quickly.
export function LinkPending({ className }: Readonly<{ className?: string }>) {
  const { pending } = useLinkStatus();

  return (
    <span
      aria-hidden="true"
      className={cn(
        "bg-primary pointer-events-none absolute h-0.5 rounded-full opacity-0",
        pending && "opacity-100 transition-opacity delay-100 duration-200",
        className,
      )}
    />
  );
}
