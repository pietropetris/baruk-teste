"use client";

import { useState, useTransition } from "react";
import { CircleAlert, CircleCheck, LoaderCircle, Plus, Save, TriangleAlert, X } from "lucide-react";
import { horaCurta } from "@/lib/designacoes/campo";
import { NOMES_DIAS } from "@/lib/designacoes/semana";
import type { PessoaDesignavel } from "@/lib/designacoes/tipos";
import { FERRAMENTAS, type Equipamento, type ItemTP, type PontoTP } from "@/lib/tp/tipos";
import { CampoData } from "../../_visao/campo-data";
import { salvarTurno } from "../actions";
import {
  problemasDeFerramenta,
  QuantidadeFerramenta,
  quantidadeEfetiva,
  SEM_EQUIPAMENTOS,
  quantidadesDe,
  SeletorFerramenta,
  type Quantidades,
} from "./seletor-equipamentos";
import { SeletorPublicador } from "./seletor-publicador";

export type TurnoParaEditar = {
  id: string;
  ponto_id: string;
  fixo: boolean;
  data: string | null;
  dia_semana: number;
  inicio: string;
  fim: string;
  /** Equipamentos do horário. */
  itens: ItemTP[];
  /** Ocasião do horário avulso. */
  ocasiao?: string | null;
  vigencia_desde: string | null;
  vigencia_ate: string | null;
  saida_id: number | null;
  pessoas: string[];
};

type Modo = "avulso" | "saida" | "fixo";

const CAMPO = "h-12 rounded-xl px-3 text-base";

/**
 * Horário de testemunho público: avulso (uma data), dentro de uma saída de campo (cada horário com
 * a sua dupla) ou fixo (todo dia da semana). Até duas pessoas. Os equipamentos (carrinhos, displays e mesas, cada
 * um com a sua quantidade) ficam no topo; o banco nunca deixa faltar unidade para outro horário.
 * Sem moldura: quem usa põe o cartão em volta (painel lateral, tela cheia no celular).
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
  dataInicial = null,
  diaInicial = 1,
  rodapeFixo = false,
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
  /** Novo horário avulso: a data já preenchida (ex.: o dia em que se tocou em "Adicionar"). */
  dataInicial?: string | null;
  /** Novo horário fixo: o dia da semana já escolhido. */
  diaInicial?: number;
  /** Os botões ficam presos à base da tela (formulário em tela cheia no celular). */
  rodapeFixo?: boolean;
  aoFechar: () => void;
}) {
  const [modo, setModo] = useState<Modo>(
    turno ? (turno.fixo ? "fixo" : turno.saida_id ? "saida" : "avulso") : modos[0],
  );
  const [pontoEscolhido, setPonto] = useState(turno?.ponto_id ?? pontos[0]?.id ?? "");
  const [quantidades, setQuantidades] = useState<Quantidades>(
    turno ? quantidadesDe(turno.itens) : { ...SEM_EQUIPAMENTOS, carrinho: 1 },
  );
  const [ocasiao, setOcasiao] = useState(turno?.ocasiao ?? "");
  const [saida, setSaida] = useState<number | null>(turno?.saida_id ?? saidas[0]?.id ?? null);
  const [dia, setDia] = useState(turno?.dia_semana ?? diaInicial);
  const [inicio, setInicio] = useState(turno ? horaCurta(turno.inicio) : "18:00");
  const [fim, setFim] = useState(turno ? horaCurta(turno.fim) : "19:00");
  const [p1, setP1] = useState<string | null>(turno?.pessoas[0] ?? null);
  const [p2, setP2] = useState<string | null>(turno?.pessoas[1] ?? null);
  // Datas avulsas a mais (além da primeira): cada uma vira um horário igual, de uma data.
  const [maisDatas, setMaisDatas] = useState<number[]>([]);
  const [proximaData, setProximaData] = useState(1);
  const [mensagem, setMensagem] = useState<{
    ok: boolean;
    texto: string;
  } | null>(null);
  const [salvando, iniciar] = useTransition();

  // O ponto escolhido define que equipamentos podem ser usados.
  const ponto = pontos.some((p) => p.id === pontoEscolhido) ? pontoEscolhido : (pontos[0]?.id ?? "");
  const pontoAtual = pontos.find((p) => p.id === ponto);
  const itens = FERRAMENTAS.filter(
    (t) => quantidades[t] > 0 && (!pontoAtual || pontoAtual.ferramentas.includes(t)),
  ).map((t) => ({
    tipo: t,
    quantidade: quantidadeEfetiva(equipamentos, t, quantidades[t]),
  }));
  const problemas = problemasDeFerramenta(equipamentos, pontoAtual, quantidades);

  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const datas = f
      .getAll("data")
      .map(String)
      .filter((d) => d !== "");
    const data = datas[0] ?? "";
    const dataCompleta = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
    const desde = String(f.get("desde") ?? "");
    const ate = String(f.get("ate") ?? "");
    if (!ponto)
      return setMensagem({
        ok: false,
        texto: "Cadastre e escolha um ponto de testemunho público.",
      });
    if (itens.length === 0)
      return setMensagem({
        ok: false,
        texto: "Escolha ao menos uma ferramenta.",
      });
    if (problemas.length > 0) return setMensagem({ ok: false, texto: problemas[0] });
    if (modo === "avulso" && (datas.length === 0 || !datas.every(dataCompleta)))
      return setMensagem({
        ok: false,
        texto: "Informe a data completa (dd/mm/aaaa).",
      });
    if (modo === "avulso" && new Set(datas).size !== datas.length)
      return setMensagem({ ok: false, texto: "Há datas repetidas." });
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
          itens,
          ocasiao: modo === "avulso" ? ocasiao : null,
          fixo: modo === "fixo",
          data: modo === "avulso" ? dataDoHorario : null,
          dia: modo === "fixo" ? dia : null,
          inicio,
          fim,
          desde: modo === "fixo" ? (dataCompleta(desde) ? desde : hoje) : null,
          ate: modo === "fixo" && dataCompleta(ate) ? ate : null,
          saida: modo === "saida" ? saida : null,
          semanaSaida: modo === "saida" ? semana : null,
          pessoas: [p1, p2].filter((x): x is string => Boolean(x)),
        });
        if (!r.ok) {
          const [a, m, d] = dataDoHorario.split("-");
          const quando = lista.length > 1 ? `Data ${d}/${m}/${a}: ` : "";
          const salvas =
            i > 0 ? ` (${i} ${i === 1 ? "data anterior já foi salva" : "datas anteriores já foram salvas"}.)` : "";
          setMensagem({ ok: false, texto: quando + r.mensagem + salvas });
          return;
        }
        aviso = [aviso, r.aviso].filter(Boolean).join(" ");
        if (lista.length === 1)
          setMensagem({
            ok: true,
            texto: [r.mensagem, r.aviso].filter(Boolean).join(" "),
          });
      }
      if (lista.length > 1)
        setMensagem({
          ok: true,
          texto: `${lista.length} datas salvas. ${aviso}`.trim(),
        });
      if (!aviso) aoFechar();
    });
  }

  const rotuloModo: Record<Modo, string> = {
    avulso: "Uma data",
    saida: "Em saída de campo",
    fixo: "Recorrente (fixo)",
  };
  const semPonto = pontos.length === 0;

  return (
    <form onSubmit={enviar} className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">
          {turno ? "Alterar horário" : "Novo horário"}
        </h2>
        <button
          type="button"
          onClick={aoFechar}
          aria-label="Fechar"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
        >
          <X className="size-6" />
        </button>
      </div>

      {modos.length > 1 && !turno && (
        <div className="flex rounded-2xl bg-slate-200/70 p-1" role="group" aria-label="Tipo de horário">
          {modos.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setModo(m)}
              aria-pressed={modo === m}
              className={`min-h-11 flex-1 rounded-xl px-3 text-base font-semibold transition ${
                modo === m ? "bg-white text-primaria-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {rotuloModo[m]}
            </button>
          ))}
        </div>
      )}

      <SeletorFerramenta equipamentos={equipamentos} ponto={pontoAtual} valor={quantidades} aoMudar={setQuantidades} />

      <label className="block space-y-1.5">
        <span className="label">Ponto de testemunho público</span>
        <select
          value={ponto}
          onChange={(e) => setPonto(e.target.value)}
          className={`input ${CAMPO} ${semPonto ? "border-amber-400 bg-amber-50 text-amber-900" : ""}`}
        >
          {semPonto && <option value="">Nenhum ponto cadastrado</option>}
          {pontos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>
      </label>

      {modo === "avulso" && (
        <CampoData
          id="tp-data"
          name="data"
          rotulo="Data"
          valorInicial={turno?.data ?? dataInicial}
          permitirFuturo
          semDica
        />
      )}
      {modo === "saida" && (
        <label className="block space-y-1.5">
          <span className="label">Saída de campo desta semana</span>
          <select
            value={saida ?? ""}
            onChange={(e) => setSaida(e.target.value ? Number(e.target.value) : null)}
            className={`input ${CAMPO}`}
          >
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
        <div className="space-y-1.5">
          <span className="label">Dia da semana</span>
          <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Dia da semana">
            {[1, 2, 3, 4, 5, 6, 7].map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={dia === d}
                aria-label={NOMES_DIAS[d]}
                onClick={() => setDia(d)}
                className={`h-11 rounded-xl border text-sm font-semibold transition ${
                  dia === d
                    ? "border-primaria-600 bg-primaria-600 text-white"
                    : "border-slate-300 bg-white text-slate-800 hover:border-primaria-300"
                }`}
              >
                {NOMES_DIAS[d].slice(0, 3)}
              </button>
            ))}
          </div>
        </div>
      )}

      {modo === "avulso" && !turno && (
        <div className="space-y-3">
          {maisDatas.map((n) => (
            <div key={n} className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <CampoData
                  id={`tp-data-${n}`}
                  name="data"
                  rotulo="Outra data"
                  valorInicial={null}
                  permitirFuturo
                  semDica
                />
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
          <button
            type="button"
            onClick={() => {
              setMaisDatas((l) => [...l, proximaData]);
              setProximaData((n) => n + 1);
            }}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-primaria-700 hover:underline"
          >
            <Plus className="size-4" />
            Adicionar outra data
          </button>
        </div>
      )}

      {modo === "fixo" && (
        <div className="grid grid-cols-2 gap-3">
          <CampoData
            id="tp-desde"
            name="desde"
            rotulo="Vale a partir de"
            valorInicial={turno?.vigencia_desde ?? hoje}
            permitirFuturo
            semDica
          />
          <CampoData
            id="tp-ate"
            name="ate"
            rotulo="Até (opcional)"
            valorInicial={turno?.vigencia_ate ?? null}
            opcional
            permitirFuturo
            semDica
          />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1.5">
          <span className="label">Início</span>
          <input
            type="time"
            value={inicio}
            onChange={(e) => setInicio(e.target.value)}
            required
            className={`input ${CAMPO}`}
          />
        </label>
        <label className="space-y-1.5">
          <span className="label">Término</span>
          <input
            type="time"
            value={fim}
            onChange={(e) => setFim(e.target.value)}
            required
            className={`input ${CAMPO}`}
          />
        </label>
      </div>

      <QuantidadeFerramenta equipamentos={equipamentos} valor={quantidades} aoMudar={setQuantidades} />

      {problemas.length > 0 && (
        <div role="alert" className="space-y-1.5">
          {problemas.map((p) => (
            <p
              key={p}
              className="flex items-center gap-2.5 rounded-xl bg-red-100 px-4 py-3 text-sm font-semibold text-red-800"
            >
              <TriangleAlert className="size-5 shrink-0" />
              {p}
            </p>
          ))}
        </div>
      )}

      {modo === "avulso" && (
        <label className="block space-y-1.5">
          <span className="label">
            Ocasião <span className="font-normal text-slate-400">(opcional)</span>
          </span>
          <input
            value={ocasiao}
            onChange={(e) => setOcasiao(e.target.value)}
            maxLength={80}
            placeholder="Campanha, evento…"
            className={`input ${CAMPO}`}
          />
        </label>
      )}

      <div className="space-y-3">
        <SeletorPublicador rotulo="Publicador 1" pessoas={pessoas} valor={p1} aoMudar={setP1} />
        <SeletorPublicador rotulo="Publicador 2" pessoas={pessoas} valor={p2} aoMudar={setP2} />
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

      <div
        className={`flex gap-3 ${
          rodapeFixo
            ? "sticky bottom-0 z-10 -mx-4 border-t border-slate-200 bg-marfim px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:border-0 lg:bg-transparent lg:p-0"
            : ""
        }`}
      >
        <button
          type="submit"
          disabled={salvando || itens.length === 0 || problemas.length > 0}
          className="btn-primary h-12 flex-1 px-6 text-base lg:flex-none"
        >
          {salvando ? <LoaderCircle className="size-5 animate-spin" /> : <Save className="size-5" />}
          Salvar horário
        </button>
        <button
          type="button"
          onClick={aoFechar}
          className="inline-flex h-12 flex-1 items-center justify-center rounded-xl border-2 border-primaria-700 bg-white px-6 text-base font-semibold text-primaria-900 transition hover:bg-primaria-50 lg:flex-none"
        >
          Fechar
        </button>
      </div>
    </form>
  );
}
