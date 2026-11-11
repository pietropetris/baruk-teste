import { Suspense } from "react";
import type { Metadata } from "next";
import { dataAtual } from "@/lib/mes";
import { pausada } from "@/lib/notificacoes/silencio";
import { exigirLembretes } from "../_acesso";
import { carregarPreferencias } from "../_preferencias/dados";
import { HorarioSilencio, PausaAvisos } from "../_preferencias/formularios";

export const metadata: Metadata = { title: "Silêncio dos lembretes" };

// Aba Silêncio: horário de não perturbar e pausa total (vale para todos os
// avisos; ver entrega.ts).
export default function Pagina() {
  return (
    <Suspense fallback={<div className="skeleton h-64 rounded-2xl" />}>
      <Silencio />
    </Suspense>
  );
}

const paraTexto = (iso: string) => iso.split("-").reverse().join("/");

async function Silencio() {
  await exigirLembretes();
  const prefs = await carregarPreferencias();
  if (!prefs) return null;
  const { silencio } = prefs;
  const ate = silencio.pausaAte && pausada(silencio, dataAtual()) ? paraTexto(silencio.pausaAte) : null;
  return (
    <>
      <section className="card divide-y divide-slate-100 overflow-hidden">
        <HorarioSilencio inicial={{ ativo: silencio.ativo, inicio: silencio.inicio, fim: silencio.fim }} />
        <PausaAvisos ate={ate} />
      </section>
      <p className="px-1 text-xs text-slate-500">
        Os avisos que chegariam durante o silêncio ou a pausa não são enviados na hora. Se ainda valerem quando o
        silêncio acabar, chegam depois; os que já passaram (como um evento que já começou) não chegam.
      </p>
    </>
  );
}
