import { AppShell } from "@/components/layout/AppShell";
import { notFound } from "next/navigation";
import { getRecipe } from "./get-recipe";

type RecipeLayoutProps = {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
};

// The existence check stays above the page so a missing recipe is always a real
// 404, even if part of the page starts streaming. Don't add a loading.tsx here:
// React keeps a fallback on screen for about 300 ms, so a recipe that is ready
// in 15 ms would take 315 ms to appear.
export default async function RecipeLayout({
  children,
  params,
}: Readonly<RecipeLayoutProps>) {
  const { id } = await params;

  if (!(await getRecipe(id))) {
    notFound();
  }

  return <AppShell>{children}</AppShell>;
}
