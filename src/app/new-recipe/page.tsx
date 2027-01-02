import { AppShell } from "@/components/layout/AppShell";
import { NewRecipeClient } from "@/components/recipes/NewRecipeClient";
import { absoluteUrl } from "@/lib/seo";
import { requireServerSession } from "@/server/auth/require-session";
import { type Metadata } from "next";
import { connection } from "next/server";

export const metadata: Metadata = {
  title: "Crear receta",
  description: "Crea una nueva receta en tu colección.",
  alternates: {
    canonical: "/new-recipe",
  },
  robots: {
    index: false,
    follow: false,
  },
  openGraph: {
    type: "website",
    url: absoluteUrl("/new-recipe"),
    title: "Crear receta | Recipe Hub",
    description: "Crea una nueva receta en tu colección.",
  },
};

export default async function NewRecipePage({
  searchParams,
}: Readonly<{
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>) {
  await connection();
  await requireServerSession("/new-recipe");

  const { from } = await searchParams;

  return (
    <AppShell>
      <NewRecipeClient fromPantry={from === "pantry"} />
    </AppShell>
  );
}
