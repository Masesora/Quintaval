import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { Home } from "@/components/home";

export default function Page() {
  return (
    <Suspense>
      <AppShell>
        <Home />
      </AppShell>
    </Suspense>
  );
}
