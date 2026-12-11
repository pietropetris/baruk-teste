"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { CircleAlert, CircleCheck, LoaderCircle, Users } from "lucide-react";
import { Interruptor } from "../../_visao/interruptor";
import { definirDirigenteCampo, definirSituacaoPartes, type SituacaoPartes } from "./familias/actions";

const OPCOES: { valor: SituacaoPartes; rotulo: string; ajuda: string }[] = [
  { valor: "normal", rotulo: "Normal", ajuda: "Recebe partes normalmente." },
  {
    valor: "limitado",
    rotulo: "Idoso ou limitado",
    ajuda: "Recebe poucas partes no sorteio.",
  },
  {
    valor: "nao_habilitado",
    rotulo: "Não habilitado para partes",
    ajuda: "Não recebe partes por outros motivos.",
  },
  {
    valor: "repreendido",
    rotulo: "Repreendido(a)",
    ajuda: "Não recebe partes nas reuniões.",
  },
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
  dirigente,
}: {
  pessoaId: string;
  situacao: SituacaoPartes;
  /** Nome da família, se a pessoa está em uma. */
  familia: string | null;
  /** Dirigente de campo (migração 034): valor atual, se dá para mudar e o porquê de não dar. */
  dirigente: { efetivo: boolean; editavel: boolean; motivo: string | null };
}) {
  const [valor, setValor] = useState(situacao);
  const [estado, setEstado] = useState<{ ok: boolean; texto: string } | null>(null);
  const [salvando, iniciar] = useTransition();

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold">Designações nas reuniões</h2>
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
      <DirigenteCampo
        key={`${situacao}-${dirigente.efetivo}-${dirigente.editavel}`}
        pessoaId={pessoaId}
        dirigente={dirigente}
      />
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

/**
 * Dirigente de Campo (migração 034): vem ligado para todo irmão batizado, menos
 * quem é idoso ou limitado; repreendido e não habilitado nunca. Quem fica
 * desligado sai das saídas de campo desta semana em diante.
 */
function DirigenteCampo({
  pessoaId,
  dirigente,
}: {
  pessoaId: string;
  dirigente: { efetivo: boolean; editavel: boolean; motivo: string | null };
}) {
  const [ligado, setLigado] = useState(dirigente.efetivo);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-4">
        <span>
          <span id="dirigente-campo" className="label block">
            Dirigente de Campo
          </span>
          <span className="text-xs text-slate-500">
            {dirigente.editavel
              ? "Pode dirigir saídas de campo e ver os territórios. Vem ligado para os irmãos batizados, menos idosos ou limitados."
              : (dirigente.motivo ?? "Não disponível.")}
          </span>
        </span>
        <span className="flex items-center gap-2">
          {salvando && <LoaderCircle className="size-3.5 animate-spin text-slate-400" />}
          <Interruptor
            ligado={ligado}
            desativado={!dirigente.editavel || salvando}
            rotulo="Dirigente de Campo"
            aoMudar={(novo) => {
              setErro(null);
              setLigado(novo);
              iniciar(async () => {
                const r = await definirDirigenteCampo(pessoaId, novo);
                if (!r.ok) {
                  setLigado(!novo);
                  setErro(r.mensagem);
                }
              });
            }}
          />
        </span>
      </div>
      {erro && (
        <p role="alert" className="text-sm text-red-700">
          {erro}
        </p>
      )}
    </div>
  );
}
