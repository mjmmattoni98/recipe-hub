import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { requireServerSession } from "@/server/auth/require-session";
import type { RouterOutputs } from "@/trpc/react";
import { api, getQueryClient, HydrateClient } from "@/trpc/server";
import { addDays, format, startOfWeek } from "date-fns";
import { type Metadata } from "next";
import { MenuPageClient } from "./MenuPageClient";

export const metadata: Metadata = {
  title: "Menú semanal",
  description: "Organiza el menú de comidas para toda tu familia.",
  robots: { index: false, follow: false },
};

export default async function MenuPage() {
  await requireServerSession("/menu");

  await api.family.getMyFamilyOptions.prefetch();
  const families = getQueryClient().getQueriesData<
    RouterOutputs["family"]["getMyFamilyOptions"]
  >({ queryKey: [["family", "getMyFamilyOptions"]] })[0]?.[1];

  const firstFamilyId = families?.[0]?.id;
  if (firstFamilyId) {
    const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 });
    const weekEnd = addDays(weekStart, 6);
    await api.menu.getWeeklyMenu.prefetch({
      familyId: firstFamilyId,
      startDate: format(weekStart, "yyyy-MM-dd"),
      endDate: format(weekEnd, "yyyy-MM-dd"),
    });
  }

  return (
    <HydrateClient>
      <AppShell>
        <main id="main-content">
          <PageHeader
            eyebrow="Planificación"
            title={
              <>
                Menú de la <em className="text-primary">semana</em>
              </>
            }
            description="Elige un día y apunta qué se come. Lo planificado se borra solo pasados 30 días."
          />
          <MenuPageClient />
        </main>
      </AppShell>
    </HydrateClient>
  );
}
