"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BackendError, getBackend } from "@/lib/client/backend";

const STEPS: [string, string][] = [
  ["visit", "Entran en la web"],
  ["search", "Buscan una empresa"],
  ["search_empty", "Buscan y no la encuentran"],
  ["company", "Abren una ficha"],
  ["rate_start", "Empiezan a valorar"],
  ["flow_company", "Eligen su empresa"],
  ["email_screen", "Ven la pantalla del correo"],
  ["code_requested", "Piden el código"],
  ["code_ok", "Escriben el código bien"],
  ["vote_sent", "Votan"],
  ["proof_added", "Añaden la vida laboral"],
  ["share", "Lo reenvían"],
];

type Row = { day: string; step: string; origin: string; n: number };
type State = "loading" | "login" | "code" | "denied" | "ready";

/** Panel privado del embudo: personas que llegan a cada paso, por origen del enlace. */
export function FunnelPanel() {
  const backend = getBackend();
  const [state, setState] = useState<State>("loading");
  const [days, setDays] = useState(7);
  const [rows, setRows] = useState<Row[]>([]);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await backend.panelFunnel(days));
      setState("ready");
    } catch (e) {
      if (e instanceof BackendError && e.code === "unauthenticated") setState("login");
      else if (e instanceof BackendError && e.code === "not_found") setState("denied");
      else { setMsg("No se pudo cargar. Vuelve a intentarlo."); setState("ready"); }
    }
  }, [backend, days]);

  useEffect(() => { void load(); }, [load]);

  const origins = useMemo(() => {
    const tot = new Map<string, number>();
    rows.filter((r) => r.step === "visit").forEach((r) => tot.set(r.origin, (tot.get(r.origin) ?? 0) + r.n));
    rows.forEach((r) => { if (!tot.has(r.origin)) tot.set(r.origin, 0); });
    return [...tot.entries()].sort((a, b) => b[1] - a[1]).map(([o]) => o);
  }, [rows]);

  const count = (step: string, origin?: string) =>
    rows.filter((r) => r.step === step && (origin == null || r.origin === origin)).reduce((s, r) => s + r.n, 0);

  const sendCode = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(null);
    try { await backend.panelSendCode(email.trim().toLowerCase()); setState("code"); }
    catch { setMsg("No se pudo enviar el código a ese correo."); }
  };
  const verify = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(null);
    try { await backend.panelVerify(email.trim().toLowerCase(), code.trim()); setState("loading"); await load(); }
    catch { setMsg("Código incorrecto o caducado."); }
  };

  const box = "mx-auto max-w-3xl space-y-6 px-4 py-10";
  const input = "h-12 w-full rounded-xl border border-ink/25 bg-background px-4 text-base";
  const btn = "h-12 rounded-full bg-ink px-6 text-sm font-semibold text-background";

  if (state === "loading") return <main className={box}><p>Cargando…</p></main>;
  if (state === "denied") return <main className={box}><h1 className="font-serif text-3xl">Panel</h1><p>Esta cuenta no tiene acceso al panel.</p></main>;
  if (state === "login" || state === "code") {
    return (
      <main className={box}>
        <h1 className="font-serif text-3xl">Panel de Quintaval</h1>
        {state === "login" ? (
          <form onSubmit={sendCode} className="space-y-3">
            <input className={input} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Tu correo" autoComplete="email" />
            <button className={btn}>Enviarme el código</button>
          </form>
        ) : (
          <form onSubmit={verify} className="space-y-3">
            <p className="text-sm">Te hemos enviado un código de 6 cifras a {email}.</p>
            <input className={input} inputMode="numeric" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="Código" autoComplete="one-time-code" />
            <button className={btn}>Entrar</button>
          </form>
        )}
        {msg && <p className="text-sm text-accent-ink">{msg}</p>}
      </main>
    );
  }

  const visits = count("visit");
  return (
    <main className={box}>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-4xl">Embudo</h1>
          <p className="text-sm text-muted-foreground">Personas que llegan a cada paso. Sin datos personales.</p>
        </div>
        <div className="flex gap-2">
          {[1, 7, 30].map((d) => (
            <button key={d} type="button" onClick={() => setDays(d)}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold ${days === d ? "border-ink bg-ink text-background" : "border-ink/25"}`}>
              {d === 1 ? "Hoy" : `${d} días`}
            </button>
          ))}
        </div>
      </header>
      {msg && <p className="text-sm text-accent-ink">{msg}</p>}

      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm tabular-nums">
          <thead className="bg-surface text-left">
            <tr>
              <th className="px-3 py-2.5">Paso</th>
              <th className="px-3 py-2.5 text-right">Total</th>
              <th className="px-3 py-2.5 text-right">%</th>
              {origins.map((o) => <th key={o} className="whitespace-nowrap px-3 py-2.5 text-right">{o}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y">
            {STEPS.map(([k, label]) => {
              const n = count(k);
              return (
                <tr key={k}>
                  <td className="whitespace-nowrap px-3 py-2.5">{label}</td>
                  <td className="px-3 py-2.5 text-right font-semibold">{n}</td>
                  <td className="px-3 py-2.5 text-right text-muted-foreground">{visits ? `${Math.round((n / visits) * 100)}%` : "—"}</td>
                  {origins.map((o) => <td key={o} className="px-3 py-2.5 text-right">{count(k, o)}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <section className="space-y-2 text-sm">
        <h2 className="font-semibold">Cómo saber qué mensaje funciona</h2>
        <p>Pon un nombre distinto en cada enlace que envíes, después de <b>?o=</b> (solo letras, números y guiones):</p>
        <p className="rounded-lg bg-surface px-3 py-2 font-mono text-xs">quintaval.es/votar?o=hosteleria-benidorm</p>
        <p className="rounded-lg bg-surface px-3 py-2 font-mono text-xs">quintaval.es/votar?o=sindicato</p>
        <p>Ese nombre aparecerá como columna en la tabla. <b>compartido</b> son los votantes que lo reenvían; <b>directo</b>, quien escribe la dirección o llega sin enlace marcado.</p>
      </section>
    </main>
  );
}
