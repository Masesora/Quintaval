import type { Metadata } from "next";
import { FunnelPanel } from "@/components/funnel-panel";

export const metadata: Metadata = { title: "Panel · Quintaval", robots: { index: false, follow: false } };

/** Panel privado (solo cuentas administradoras): no cuenta como visita en el embudo. */
export default function PanelPage() {
  return <FunnelPanel />;
}
