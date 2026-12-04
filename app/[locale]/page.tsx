import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { Home } from "@/components/home";

export default function Page() {
  return (
    <Suspense>
      <AppShell tone="dark">
        <Home />
      </AppShell>
    </Suspense>
  );
}
