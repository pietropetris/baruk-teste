import { Suspense } from "react";
import type { Metadata } from "next";
import { Info } from "lucide-react";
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
      <section className="card divide-y divide-slate-200 overflow-hidden rounded-3xl">
        <HorarioSilencio
          inicial={{
            ativo: silencio.ativo,
            inicio: silencio.inicio,
            fim: silencio.fim,
          }}
        />
        <PausaAvisos ate={ate} />
      </section>
      <p className="flex items-start gap-3 rounded-2xl bg-slate-200/60 px-5 py-4 text-base text-slate-600">
        <Info className="mt-0.5 size-5 shrink-0" />
        <span>
          Os avisos que chegariam durante o silêncio ou a pausa não são enviados na hora. Se ainda valerem quando o
          silêncio acabar, chegam depois; os que já passaram (como um evento que já começou) não chegam.
        </span>
      </p>
    </>
  );
}
