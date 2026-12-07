import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { Home } from "@/components/home";
import { getHomeData } from "@/lib/server/public-company";

// La Bolsa y «Mejor posicionadas» van en el HTML (lo que Google lee); se refrescan cada minuto
export const revalidate = 60;

export default async function Page() {
  const initial = await getHomeData();
  return (
    <Suspense>
      <AppShell tone="dark">
        <Home initial={initial} />
      </AppShell>
    </Suspense>
  );
}
