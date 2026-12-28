import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { requireServerSession } from "@/server/auth/require-session";
import type { RouterOutputs } from "@/trpc/react";
import { api, getQueryClient, HydrateClient } from "@/trpc/server";
import { type Metadata } from "next";
import { PantryPageClient } from "./PantryPageClient";

export const metadata: Metadata = {
  title: "Despensa",
  description: "Lleva la cuenta de lo que hay en casa.",
  robots: { index: false, follow: false },
};

export default async function PantryPage() {
  await requireServerSession("/pantry");

  await api.family.getMyFamilyOptions.prefetch();
  const families = getQueryClient().getQueriesData<
    RouterOutputs["family"]["getMyFamilyOptions"]
  >({ queryKey: [["family", "getMyFamilyOptions"]] })[0]?.[1];

  const firstFamilyId = families?.[0]?.id;
  if (firstFamilyId) {
    await api.pantry.getItems.prefetch({ familyId: firstFamilyId });
  }

  return (
    <HydrateClient>
      <AppShell>
        <main id="main-content">
          <PageHeader
            eyebrow="En casa"
            title="Despensa"
            description="Lo que tenéis en casa, dónde está y cuándo caduca. La comparte toda la familia."
          />
          <PantryPageClient />
        </main>
      </AppShell>
    </HydrateClient>
  );
}
