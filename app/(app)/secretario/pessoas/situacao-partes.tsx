"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { CircleAlert, CircleCheck, LoaderCircle, Users } from "lucide-react";
import { definirSituacaoPartes, type SituacaoPartes } from "./familias/actions";

const OPCOES: { valor: SituacaoPartes; rotulo: string; ajuda: string }[] = [
  { valor: "normal", rotulo: "Normal", ajuda: "Recebe partes normalmente." },
  { valor: "limitado", rotulo: "Idoso ou limitado", ajuda: "Recebe poucas partes no sorteio." },
  { valor: "nao_habilitado", rotulo: "Não habilitado para partes", ajuda: "Não recebe partes por outros motivos." },
  { valor: "repreendido", rotulo: "Repreendido(a)", ajuda: "Não recebe partes nas reuniões." },
];

/**
 * Situação para partes nas reuniões (migração 027). Só o secretário define;
 * quem monta as designações vê apenas que a pessoa não recebe partes, sem o
 * motivo.
 */
export function SituacaoPartesCard({
  pessoaId,
  situacao,
  familia,
}: {
  pessoaId: string;
  situacao: SituacaoPartes;
  /** Nome da família, se a pessoa está em uma. */
  familia: string | null;
}) {
  const [valor, setValor] = useState(situacao);
  const [estado, setEstado] = useState<{ ok: boolean; texto: string } | null>(null);
  const [salvando, iniciar] = useTransition();

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-semibold">Designações nas reuniões</h2>
        <p className="mt-1 text-sm text-slate-500">
          Quem monta as designações vê só se a pessoa recebe partes, nunca o motivo.
        </p>
      </div>
      <label className="block space-y-1.5">
        <span className="label">Situação para partes</span>
        <select
          value={valor}
          disabled={salvando}
          onChange={(e) => {
            const nova = e.target.value as SituacaoPartes;
            setValor(nova);
            setEstado(null);
            iniciar(async () => {
              const r = await definirSituacaoPartes(pessoaId, nova);
              setEstado(r.ok ? { ok: true, texto: "Salvo." } : { ok: false, texto: r.mensagem });
              if (!r.ok) setValor(situacao);
            });
          }}
          className="input sm:w-80"
        >
          {OPCOES.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.rotulo}
            </option>
          ))}
        </select>
        <span className="flex items-center gap-2 text-xs text-slate-500">
          {salvando && <LoaderCircle className="size-3.5 animate-spin" />}
          {OPCOES.find((o) => o.valor === valor)?.ajuda}
        </span>
      </label>
      {estado && (
        <p
          role={estado.ok ? "status" : "alert"}
          className={`flex items-center gap-1.5 text-sm ${estado.ok ? "text-emerald-700" : "text-red-700"}`}
        >
          {estado.ok ? <CircleCheck className="size-4" /> : <CircleAlert className="size-4" />}
          {estado.texto}
        </p>
      )}
      <p className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
        <Users className="size-4 text-slate-400" />
        Família: {familia ?? <span className="text-slate-400">nenhuma</span>}
        <Link href="/secretario/pessoas/familias" className="font-medium text-primaria-600 hover:underline">
          Gerenciar famílias
        </Link>
      </p>
    </div>
  );
}
