"use client";

import { useState, useTransition } from "react";
import { CircleAlert, CircleCheck, LoaderCircle, Plus, Save, X } from "lucide-react";
import { horaCurta } from "@/lib/designacoes/campo";
import { NOMES_DIAS } from "@/lib/designacoes/semana";
import type { PessoaDesignavel } from "@/lib/designacoes/tipos";
import { FERRAMENTAS, ROTULO_FERRAMENTA, type Equipamento, type PontoTP, type TipoFerramenta } from "@/lib/tp/tipos";
import { CampoData } from "../../_visao/campo-data";
import { EscolherPessoa } from "../../designacoes/_componentes/escolher-pessoa";
import { salvarTurno } from "../actions";

export type TurnoParaEditar = {
  id: string;
  ponto_id: string;
  tipo: TipoFerramenta;
  fixo: boolean;
  data: string | null;
  dia_semana: number;
  inicio: string;
  fim: string;
  quantidade: number;
  vigencia_desde: string | null;
  vigencia_ate: string | null;
  saida_id: number | null;
  pessoas: string[];
};

type Modo = "avulso" | "saida" | "fixo";

/**
 * Horário de testemunho público: avulso (uma data), dentro de uma saída de campo (cada horário com
 * a sua dupla) ou fixo (todo dia da semana). Até duas pessoas; usa 1 unidade da ferramenta, ou mais se
 * estiverem sobrando (o banco nunca deixa faltar para outro horário).
 */
export function FormTurno({
  modos,
  pontos,
  equipamentos,
  pessoas,
  saidas,
  semana,
  hoje,
  turno,
  aoFechar,
}: {
  modos: Modo[];
  pontos: PontoTP[];
  equipamentos: Equipamento[];
  pessoas: PessoaDesignavel[];
  /** Saídas de campo da semana aberta (para o modo "dentro de uma saída"). */
  saidas: { id: number; dia_semana: number; horario: string }[];
  semana: string;
  hoje: string;
  turno?: TurnoParaEditar;
  aoFechar: () => void;
}) {
  const [modo, setModo] = useState<Modo>(turno ? (turno.fixo ? "fixo" : turno.saida_id ? "saida" : "avulso") : modos[0]);
  const [ponto, setPonto] = useState(turno?.ponto_id ?? pontos[0]?.id ?? "");
  const [tipo, setTipo] = useState<TipoFerramenta>(turno?.tipo ?? "carrinho");
  const [saida, setSaida] = useState<number | null>(turno?.saida_id ?? saidas[0]?.id ?? null);
  const [dia, setDia] = useState(turno?.dia_semana ?? 1);
  const [inicio, setInicio] = useState(turno ? horaCurta(turno.inicio) : "18:00");
  const [fim, setFim] = useState(turno ? horaCurta(turno.fim) : "19:00");
  const [quantidade, setQuantidade] = useState(turno?.quantidade ?? 1);
  const [p1, setP1] = useState<string | null>(turno?.pessoas[0] ?? null);
  const [p2, setP2] = useState<string | null>(turno?.pessoas[1] ?? null);
  // Datas avulsas a mais (além da primeira): cada uma vira um horário igual, de uma data.
  const [maisDatas, setMaisDatas] = useState<number[]>([]);
  const [proximaData, setProximaData] = useState(1);
  const [mensagem, setMensagem] = useState<{ ok: boolean; texto: string } | null>(null);
  const [salvando, iniciar] = useTransition();

  const disponiveis = equipamentos.filter((e) => e.tipo === tipo && e.status === "disponivel").length;
  const nomeTipo = ROTULO_FERRAMENTA[tipo];

  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const datas = f.getAll("data").map(String).filter((d) => d !== "");
    const data = datas[0] ?? "";
    const dataCompleta = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
    const desde = String(f.get("desde") ?? "");
    const ate = String(f.get("ate") ?? "");
    if (!ponto) return setMensagem({ ok: false, texto: "Cadastre e escolha um ponto de testemunho público." });
    if (modo === "avulso" && (datas.length === 0 || !datas.every(dataCompleta)))
      return setMensagem({ ok: false, texto: "Informe a data completa (dd/mm/aaaa)." });
    if (modo === "avulso" && new Set(datas).size !== datas.length) return setMensagem({ ok: false, texto: "Há datas repetidas." });
    if (modo === "saida" && saida === null) return setMensagem({ ok: false, texto: "Escolha a saída de campo." });
    setMensagem(null);
    iniciar(async () => {
      // Várias datas avulsas: um horário igual para cada data (só na criação).
      const lista = modo === "avulso" && !turno ? datas : [data];
      let aviso = "";
      for (const [i, dataDoHorario] of lista.entries()) {
        const r = await salvarTurno({
          id: turno?.id,
          ponto,
          tipo,
          fixo: modo === "fixo",
          data: modo === "avulso" ? dataDoHorario : null,
          dia: modo === "fixo" ? dia : null,
          inicio,
          fim,
          desde: modo === "fixo" ? (dataCompleta(desde) ? desde : hoje) : null,
          ate: modo === "fixo" && dataCompleta(ate) ? ate : null,
          saida: modo === "saida" ? saida : null,
          semanaSaida: modo === "saida" ? semana : null,
          quantidade,
          pessoas: [p1, p2].filter((x): x is string => Boolean(x)),
        });
        if (!r.ok) {
          const [a, m, d] = dataDoHorario.split("-");
          const quando = lista.length > 1 ? `Data ${d}/${m}/${a}: ` : "";
          const salvas = i > 0 ? ` (${i} ${i === 1 ? "data anterior já foi salva" : "datas anteriores já foram salvas"}.)` : "";
          setMensagem({ ok: false, texto: quando + r.mensagem + salvas });
          return;
        }
        aviso = [aviso, r.aviso].filter(Boolean).join(" ");
        if (lista.length === 1) setMensagem({ ok: true, texto: [r.mensagem, r.aviso].filter(Boolean).join(" ") });
      }
      if (lista.length > 1) setMensagem({ ok: true, texto: `${lista.length} datas salvas. ${aviso}`.trim() });
      if (!aviso) aoFechar();
    });
  }

  const rotuloModo: Record<Modo, string> = { avulso: "Uma data", saida: "Em saída de campo", fixo: "Fixo toda semana" };

  return (
    <form onSubmit={enviar} className="space-y-4 rounded-2xl border border-primaria-200 bg-white p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-base font-semibold">{turno ? "Alterar horário" : "Novo horário"}</h2>
        <button type="button" onClick={aoFechar} aria-label="Fechar" className="rounded p-1 text-slate-400 hover:text-slate-700">
          <X className="size-5" />
        </button>
      </div>

      {modos.length > 1 && !turno && (
        <div className="flex w-fit flex-wrap rounded-lg border border-slate-200 p-0.5 text-sm" role="group" aria-label="Tipo de horário">
          {modos.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setModo(m)}
              aria-pressed={modo === m}
              className={`rounded-md px-3 py-1.5 font-medium transition ${modo === m ? "bg-primaria-600 text-white" : "text-slate-600 hover:text-slate-900"}`}
            >
              {rotuloModo[m]}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-1.5">
        <span className="label">Ferramenta</span>
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Ferramenta">
          {FERRAMENTAS.map((t) => {
            const { singular, icone: Icone } = ROTULO_FERRAMENTA[t];
            const n = equipamentos.filter((e) => e.tipo === t && e.status === "disponivel").length;
            const marcado = tipo === t;
            return (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={marcado}
                onClick={() => {
                  setTipo(t);
                  setQuantidade(1);
                }}
                className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${
                  marcado ? "border-primaria-600 bg-primaria-50 ring-1 ring-primaria-600" : "border-slate-200 bg-white opacity-70 hover:opacity-100"
                }`}
              >
                <Icone className={`size-5 shrink-0 ${marcado ? "text-primaria-700" : "text-slate-500"}`} />
                <span>
                  <span className="block text-sm font-medium text-slate-900">{singular}</span>
                  <span className="block text-xs text-slate-500">
                    {n} {n === 1 ? "disponível" : "disponíveis"}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5">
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

        {modo === "avulso" && (
          <CampoData id="tp-data" name="data" rotulo="Data" valorInicial={turno?.data ?? null} permitirFuturo semDica />
        )}
        {modo === "saida" && (
          <label className="space-y-1.5">
            <span className="label">Saída de campo desta semana</span>
            <select value={saida ?? ""} onChange={(e) => setSaida(e.target.value ? Number(e.target.value) : null)} className="input px-2.5 py-1.5">
              {saidas.length === 0 && <option value="">Nenhuma saída cadastrada</option>}
              {saidas.map((s) => (
                <option key={s.id} value={s.id}>
                  {NOMES_DIAS[s.dia_semana]} · {horaCurta(s.horario)}
                </option>
              ))}
            </select>
          </label>
        )}
        {modo === "fixo" && (
          <label className="space-y-1.5">
            <span className="label">Dia da semana</span>
            <select value={dia} onChange={(e) => setDia(Number(e.target.value))} className="input px-2.5 py-1.5">
              {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                <option key={d} value={d}>
                  {NOMES_DIAS[d]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {modo === "avulso" && !turno && (
        <div className="space-y-3">
          {maisDatas.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              {maisDatas.map((n) => (
                <div key={n} className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <CampoData id={`tp-data-${n}`} name="data" rotulo="Outra data" valorInicial={null} permitirFuturo semDica />
                  </div>
                  <button
                    type="button"
                    onClick={() => setMaisDatas((l) => l.filter((x) => x !== n))}
                    aria-label="Remover esta data"
                    className="mb-1 rounded p-1.5 text-slate-400 hover:text-slate-700"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              setMaisDatas((l) => [...l, proximaData]);
              setProximaData((n) => n + 1);
            }}
            className="btn-secondary py-1.5 text-sm"
          >
            <Plus className="size-4" />
            Adicionar outra data
          </button>
        </div>
      )}

      {modo === "fixo" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <CampoData id="tp-desde" name="desde" rotulo="Vale a partir de" valorInicial={turno?.vigencia_desde ?? hoje} permitirFuturo semDica />
          <CampoData id="tp-ate" name="ate" rotulo="Até (opcional)" valorInicial={turno?.vigencia_ate ?? null} opcional permitirFuturo semDica />
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <label className="space-y-1.5">
          <span className="label">Início</span>
          <input type="time" value={inicio} onChange={(e) => setInicio(e.target.value)} required className="input px-2.5 py-1.5" />
        </label>
        <label className="space-y-1.5">
          <span className="label">Término</span>
          <input type="time" value={fim} onChange={(e) => setFim(e.target.value)} required className="input px-2.5 py-1.5" />
        </label>
        <label className="space-y-1.5">
          <span className="label">
            {tipo === "mesa" ? "Quantas mesas serão usadas" : `Quantos ${nomeTipo.plural.toLowerCase()} serão usados`}
          </span>
          <input
            type="number"
            min={1}
            max={Math.max(disponiveis, 1)}
            value={quantidade}
            onChange={(e) => setQuantidade(Math.max(1, Number(e.target.value) || 1))}
            className="input px-2.5 py-1.5"
          />
        </label>
      </div>
      <p className="-mt-2 text-xs text-slate-500">
        Cada horário usa 1 {nomeTipo.singular.toLowerCase()}; só use mais se estiverem sobrando. Se faltar para outro horário no mesmo
        tempo, as unidades extras são tiradas primeiro.
        {disponiveis === 0 && <span className="text-red-700"> Não há {nomeTipo.singular.toLowerCase()} disponível.</span>}
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5">
          <span className="label">Publicador 1</span>
          <EscolherPessoa pessoas={pessoas} regra="qualquer" valor={p1} aoMudar={setP1} rotulo="Publicador 1" />
        </label>
        <label className="space-y-1.5">
          <span className="label">Publicador 2</span>
          <EscolherPessoa pessoas={pessoas} regra="qualquer" valor={p2} aoMudar={setP2} rotulo="Publicador 2" />
        </label>
      </div>

      {mensagem && (
        <p role="alert" className={`flex items-start gap-1.5 text-sm ${mensagem.ok ? "text-primaria-700" : "text-red-700"}`}>
          {mensagem.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0" /> : <CircleAlert className="mt-0.5 size-4 shrink-0" />}
          {mensagem.texto}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={salvando || disponiveis === 0} className="btn-primary">
          {salvando ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
          Salvar horário
        </button>
        <button type="button" onClick={aoFechar} className="btn-secondary">
          Fechar
        </button>
      </div>
    </form>
  );
}
