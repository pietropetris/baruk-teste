"use client";

import { useState, useTransition } from "react";
import { CircleAlert, CircleCheck, LoaderCircle, Save, X } from "lucide-react";
import type { Saida } from "@/lib/designacoes/campo";
import type { PessoaDesignavel } from "@/lib/designacoes/tipos";
import {
  horaDeMinutos,
  minutosDe,
  type Equipamento,
  type ItemTP,
  type PontoTP,
  type ProgramacaoTP,
} from "@/lib/tp/tipos";
import { EscolherPessoa } from "../../designacoes/_componentes/escolher-pessoa";
import { salvarTurno } from "../actions";
import { itensDe, quantidadesDe, SeletorEquipamentos, type Quantidades } from "./seletor-equipamentos";

const PASSO = 15;

/** Período de TP ainda não gravado (a saída está sendo criada): vai para o banco junto com a saída. */
export type RascunhoTP = {
  ponto: string;
  inicio: string;
  fim: string;
  /** Equipamentos do período (carrinhos, displays e mesas). */
  itens: ItemTP[];
  pessoas: string[];
};

/** "30 min", "1 h", "1 h 15 min". */
const duracaoTexto = (m: number) =>
  m < 60 ? `${m} min` : m % 60 === 0 ? `${m / 60} h` : `${Math.floor(m / 60)} h ${m % 60} min`;

/**
 * Período de testemunho público durante uma saída de campo: começa e termina dentro do horário da
 * saída, em passos de 15 minutos (duração mínima de 15). Em saída fixa se repete toda semana; em saída
 * avulsa vale só na data dela. Mais de um equipamento e local ao mesmo tempo só se houver unidades livres
 * (o banco confere); com uma só unidade livre, todos os períodos da saída usam o mesmo ponto.
 */
export function FormTpDaSaida({
  saida,
  turno,
  pontos,
  equipamentos,
  pessoas,
  hoje,
  aoFechar,
  aoConfirmar,
}: {
  /** A linha da saída (a de menor id do encontro) a que o período fica ligado. */
  saida: Saida;
  turno?: ProgramacaoTP;
  pontos: PontoTP[];
  equipamentos: Equipamento[];
  pessoas: PessoaDesignavel[];
  hoje: string;
  aoFechar: () => void;
  /** Modo rascunho: devolve o período em vez de gravar (a saída ainda não existe). */
  aoConfirmar?: (r: RascunhoTP) => void;
}) {
  const inicioSaida = minutosDe(saida.horario);
  const fimSaida = inicioSaida + (saida.duracao_minutos ?? 120);
  const [quantidades, setQuantidades] = useState<Quantidades>(quantidadesDe(turno?.itens));
  const [pontoEscolhido, setPonto] = useState(turno?.ponto_id ?? pontos[0]?.id ?? "");
  const [inicio, setInicio] = useState(turno ? minutosDe(turno.inicio) : inicioSaida);
  const [duracao, setDuracao] = useState(
    turno ? minutosDe(turno.fim) - minutosDe(turno.inicio) : Math.min(60, fimSaida - inicioSaida),
  );
  const [p1, setP1] = useState<string | null>(turno?.pessoas[0]?.id ?? null);
  const [p2, setP2] = useState<string | null>(turno?.pessoas[1]?.id ?? null);
  const [mensagem, setMensagem] = useState<{
    ok: boolean;
    texto: string;
  } | null>(null);
  const [salvando, iniciar] = useTransition();

  // O ponto escolhido define que equipamentos podem ser usados.
  const ponto = pontos.some((p) => p.id === pontoEscolhido) ? pontoEscolhido : (pontos[0]?.id ?? "");
  const pontoAtual = pontos.find((p) => p.id === ponto);
  const itens = itensDe(quantidades).filter((i) => !pontoAtual || pontoAtual.ferramentas.includes(i.tipo));
  const marcas: number[] = [];
  for (let m = inicioSaida; m < fimSaida; m += PASSO) marcas.push(m);
  const duracoes: number[] = [];
  for (let d = PASSO; inicio + d <= fimSaida; d += PASSO) duracoes.push(d);
  const duracaoValida = Math.min(duracao, Math.max(fimSaida - inicio, PASSO));

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!ponto)
      return setMensagem({
        ok: false,
        texto: "Cadastre e escolha um ponto de testemunho público.",
      });
    if (itens.length === 0)
      return setMensagem({
        ok: false,
        texto: "Escolha ao menos um equipamento.",
      });
    setMensagem(null);
    if (aoConfirmar) {
      aoConfirmar({
        ponto,
        inicio: horaDeMinutos(inicio),
        fim: horaDeMinutos(inicio + duracaoValida),
        itens,
        pessoas: [p1, p2].filter((x): x is string => Boolean(x)),
      });
      return;
    }
    iniciar(async () => {
      const r = await salvarTurno({
        id: turno?.turno_id,
        ponto,
        itens,
        fixo: !saida.data,
        data: null,
        dia: saida.dia_semana,
        inicio: horaDeMinutos(inicio),
        fim: horaDeMinutos(inicio + duracaoValida),
        desde: !saida.data ? (turno?.vigencia_desde ?? hoje) : null,
        ate: !saida.data ? (turno?.vigencia_ate ?? null) : null,
        saida: saida.id,
        semanaSaida: null,
        pessoas: [p1, p2].filter((x): x is string => Boolean(x)),
      });
      if (r.ok) {
        setMensagem({
          ok: true,
          texto: [r.mensagem, r.aviso].filter(Boolean).join(" "),
        });
        if (!r.aviso) aoFechar();
      } else setMensagem({ ok: false, texto: r.mensagem });
    });
  }

  return (
    <form onSubmit={enviar} className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/40 p-3">
      <div className="flex items-start justify-between gap-3">
        <h4 className="text-sm font-semibold text-sky-900">
          {turno ? "Alterar testemunho público da saída" : "Testemunho público durante a saída"}
        </h4>
        <button
          type="button"
          onClick={aoFechar}
          aria-label="Fechar"
          className="rounded p-1 text-slate-400 hover:text-slate-700"
        >
          <X className="size-4" />
        </button>
      </div>

      <SeletorEquipamentos
        equipamentos={equipamentos}
        ponto={pontoAtual}
        valor={quantidades}
        aoMudar={setQuantidades}
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="label">Ponto de testemunho público</span>
          <select value={ponto} onChange={(e) => setPonto(e.target.value)} className="input px-2.5 py-1.5">
            {pontos.length === 0 && <option value="">Nenhum ponto cadastrado</option>}
            {pontos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="label">Começa às</span>
          <select value={inicio} onChange={(e) => setInicio(Number(e.target.value))} className="input px-2.5 py-1.5">
            {marcas.map((m) => (
              <option key={m} value={m}>
                {horaDeMinutos(m)}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="label">Duração</span>
          <select
            value={duracaoValida}
            onChange={(e) => setDuracao(Number(e.target.value))}
            className="input px-2.5 py-1.5"
          >
            {duracoes.map((d) => (
              <option key={d} value={d}>
                {duracaoTexto(d)} (até {horaDeMinutos(inicio + d)})
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="label">Publicador 1</span>
          <EscolherPessoa pessoas={pessoas} regra="qualquer" valor={p1} aoMudar={setP1} rotulo="Publicador 1" />
        </label>
        <label className="space-y-1">
          <span className="label">Publicador 2</span>
          <EscolherPessoa pessoas={pessoas} regra="qualquer" valor={p2} aoMudar={setP2} rotulo="Publicador 2" />
        </label>
      </div>

      {mensagem && (
        <p
          role="alert"
          className={`flex items-start gap-1.5 text-sm ${mensagem.ok ? "text-primaria-700" : "text-red-700"}`}
        >
          {mensagem.ok ? (
            <CircleCheck className="mt-0.5 size-4 shrink-0" />
          ) : (
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
          )}
          {mensagem.texto}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={salvando} className="btn-primary py-1.5 text-sm">
          {salvando ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
          {aoConfirmar ? "Incluir" : "Salvar"}
        </button>
        <button type="button" onClick={aoFechar} className="btn-secondary py-1.5 text-sm">
          Cancelar
        </button>
      </div>
    </form>
  );
}
