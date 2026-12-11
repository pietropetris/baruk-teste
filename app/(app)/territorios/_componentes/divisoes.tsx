"use client";

import { useActionState, useState, useTransition } from "react";
import type { MultiPolygon, Polygon } from "geojson";
import { ArrowDown, ArrowUp, Grid2x2, Loader2, Plus, Trash2, Undo2 } from "lucide-react";
import { rotuloDivisao, type Territorio } from "@/lib/territorios/tipos";
import { excluirDivisao, reordenarDivisoes, salvarDivisao, type Divisao, type DivisaoState } from "../actions";

// Quadras (urbano) e partes internas (rural) de um território, migração 031.
// O mapa (mapa-territorios.tsx) desenha; aqui ficam a lista e o formulário.

/** Resumo, sequência e botão de nova divisão no cartão do território. */
export function ResumoDivisoes({
  territorio,
  divisoes,
  carregando,
  erro,
  semDivisao,
  onAdicionar,
  onAbrir,
  onMudou,
  somenteLeitura = false,
}: {
  territorio: Territorio;
  divisoes: Divisao[];
  carregando: boolean;
  erro: string | null;
  /** Casas que não caem em nenhuma divisão. */
  semDivisao: number;
  onAdicionar: () => void;
  onAbrir: (id: string) => void;
  onMudou: () => void;
  /** Dirigente de campo e SG: só veem as quadras (sem ordem nem nova quadra). */
  somenteLeitura?: boolean;
}) {
  const r = rotuloDivisao(territorio.tipo);
  const [pendente, iniciar] = useTransition();
  const [erroOrdem, setErroOrdem] = useState<string | null>(null);

  function mover(indice: number, delta: -1 | 1) {
    const ids = divisoes.map((d) => d.id);
    const destino = indice + delta;
    if (destino < 0 || destino >= ids.length) return;
    [ids[indice], ids[destino]] = [ids[destino], ids[indice]];
    setErroOrdem(null);
    iniciar(async () => {
      const resp = await reordenarDivisoes(territorio.id, ids);
      if (resp.erro) setErroOrdem(resp.erro);
      else onMudou();
    });
  }

  return (
    <div className="space-y-2 border-t border-slate-200 pt-3">
      <p className="flex items-center gap-2 text-sm text-slate-700">
        <Grid2x2 className="size-4 text-slate-400" />
        {carregando ? (
          <span className="text-slate-500">Carregando…</span>
        ) : divisoes.length === 0 ? (
          <span className="text-slate-500">
            Sem {r.plural}
            {somenteLeitura
              ? ""
              : territorio.tipo === "rural"
                ? " (opcional: divida em partes internas)"
                : " (opcional)"}
          </span>
        ) : (
          <span>
            {divisoes.length} {divisoes.length === 1 ? r.singular : r.plural}
          </span>
        )}
      </p>
      {erro && <p className="text-sm text-red-600">{erro}</p>}
      {erroOrdem && <p className="text-sm text-red-600">{erroOrdem}</p>}

      {divisoes.length > 0 && (
        <>
          <ol className="divide-y divide-slate-200 rounded-lg border border-slate-200">
            {divisoes.map((d, i) => (
              <li key={d.id} className="flex items-center gap-1 pr-1">
                <button
                  type="button"
                  onClick={() => onAbrir(d.id)}
                  className="flex min-w-0 flex-1 items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50"
                >
                  <span className="min-w-0 truncate">
                    <span className="text-xs text-slate-400">{i + 1}.</span> {d.nome}
                  </span>
                  <span className="shrink-0 text-xs text-slate-400">
                    {d.casas} {d.casas === 1 ? "casa" : "casas"}
                  </span>
                </button>
                {!somenteLeitura && (
                  <>
                    <button
                      type="button"
                      onClick={() => mover(i, -1)}
                      disabled={pendente || i === 0}
                      className="rounded p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                      aria-label={`Subir ${d.nome}`}
                    >
                      <ArrowUp className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => mover(i, 1)}
                      disabled={pendente || i === divisoes.length - 1}
                      className="rounded p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                      aria-label={`Descer ${d.nome}`}
                    >
                      <ArrowDown className="size-4" />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ol>
          <p className="text-xs text-slate-500">
            {somenteLeitura ? "Toque numa para ver no mapa. " : ""}A ordem é a sequência em que as designações passam
            pelas {r.plural}.
            {semDivisao > 0 &&
              ` ${semDivisao} ${semDivisao === 1 ? "casa está" : "casas estão"} fora de qualquer ${r.singular}.`}
          </p>
        </>
      )}

      {!somenteLeitura && (
        <button type="button" onClick={onAdicionar} className="btn-secondary w-full px-3">
          <Plus className="size-4" /> {r.nova}
        </button>
      )}
    </div>
  );
}

/** Nova quadra/parte (contorno desenhado) ou dados de uma existente. */
export function FormDivisao({
  territorio,
  divisao,
  contorno,
  desenhando,
  onRedesenhar,
  onCancelar,
  onSalvo,
  onExcluida,
}: {
  territorio: Territorio;
  divisao: Divisao | null;
  contorno: Polygon | MultiPolygon | null;
  desenhando: boolean;
  onRedesenhar: () => void;
  onCancelar: () => void;
  onSalvo: () => void;
  onExcluida: () => void;
}) {
  const r = rotuloDivisao(territorio.tipo);
  const [estado, acao, salvando] = useActionState(
    async (anterior: DivisaoState, dados: FormData) => {
      const resp = await salvarDivisao(anterior, dados);
      if (resp.status === "sucesso") onSalvo();
      return resp;
    },
    { status: "idle" } as DivisaoState,
  );
  const [excluindo, iniciar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  function excluir() {
    if (!divisao) return;
    const casas = divisao.casas ? ` As ${divisao.casas} casas continuam no território, sem ${r.singular}.` : "";
    if (!confirm(`Excluir "${divisao.nome}"?${casas}`)) return;
    iniciar(async () => {
      const resp = await excluirDivisao(territorio.id, divisao.id);
      if (resp.erro) setErro(resp.erro);
      else onExcluida();
    });
  }

  const multipla = (divisao?.contorno.coordinates.length ?? 0) > 1;

  return (
    <form action={acao} key={divisao?.id ?? "nova"} className="card space-y-4 p-4">
      <h2 className="text-xl font-bold">
        {divisao ? divisao.nome : r.nova} · Território {territorio.numero}
      </h2>
      <input type="hidden" name="territorio" value={territorio.id} />
      <input type="hidden" name="id" value={divisao?.id ?? ""} />
      {/* Em edição, o contorno só vai se o desenho mudou. */}
      <input type="hidden" name="contorno" value={contorno ? JSON.stringify(contorno) : ""} />

      <label className="block space-y-1 text-sm">
        <span className="label">Nome</span>
        <input
          name="nome"
          required
          maxLength={60}
          defaultValue={divisao?.nome ?? ""}
          placeholder={r.exemplo}
          className="input"
        />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="label">Observações</span>
        <textarea
          name="observacoes"
          rows={2}
          maxLength={1000}
          defaultValue={divisao?.observacoes ?? ""}
          className="input"
        />
        <span className="block text-xs text-amber-700">
          Não inclua informações pessoais de moradores (nomes, telefones, situação das pessoas): escreva só referências
          do lugar, como ruas, pontos de referência e acessos.
        </span>
      </label>

      <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
        {desenhando
          ? "Toque nos cantos, um por um. Para fechar, toque de novo no primeiro ponto."
          : divisao && multipla
            ? `Esta ${r.singular} tem várias áreas. Para mudar o desenho, desenhe de novo.`
            : divisao
              ? "Arraste os pontos para ajustar; toque entre dois pontos para criar outro."
              : "Desenhe no mapa. O que ficar fora do território é cortado."}
        {!desenhando && (
          <button
            type="button"
            onClick={onRedesenhar}
            className="mt-2 flex items-center gap-1 font-medium text-primaria-700"
          >
            <Undo2 className="size-3.5" /> Desenhar de novo
          </button>
        )}
      </div>

      {(estado.status === "erro" || erro) && <p className="text-sm text-red-600">{erro ?? estado.mensagem}</p>}

      <div className="flex gap-2">
        <button type="button" onClick={onCancelar} className="btn-secondary flex-1">
          Cancelar
        </button>
        <button type="submit" disabled={salvando || (!divisao && !contorno)} className="btn-primary flex-1">
          {salvando && <Loader2 className="size-4 animate-spin" />}
          Salvar
        </button>
        {divisao && (
          <button
            type="button"
            onClick={excluir}
            disabled={excluindo}
            className="btn-danger"
            aria-label={`Excluir ${r.singular}`}
          >
            {excluindo ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
          </button>
        )}
      </div>
    </form>
  );
}
