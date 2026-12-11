"use client";

import { useState, useTransition } from "react";
import { CalendarX2, CircleAlert, LoaderCircle, Save, Star } from "lucide-react";
import { ROTULO_EVENTO, semReuniao, type Evento } from "@/lib/designacoes/tipos";
import { CampoData } from "../../_visao/campo-data";
import { definirDataAssembleia, definirEvento, definirHorarioSemana } from "../actions";

const EVENTOS = Object.keys(ROTULO_EVENTO) as Evento[];

/**
 * O que muda a semana inteira: visita do superintendente de circuito,
 * assembleia, congresso ou reunião especial (as três últimas cancelam as duas
 * reuniões). Quem edita as reuniões escolhe aqui; os demais veem o aviso.
 */
export function EventoSemana({
  semana,
  evento,
  superintendente,
  podeEditar,
  horarioMeio = null,
  horarioFim = null,
  assembleiaData = null,
  editaMeio = false,
  editaFim = false,
  parte = "tudo",
}: {
  semana: string;
  evento: Evento;
  superintendente: string | null;
  podeEditar: boolean;
  /** Horário personalizado das reuniões na semana especial (migração 035). */
  horarioMeio?: string | null;
  horarioFim?: string | null;
  /** Dia da assembleia (AAAA-MM-DD): as saídas de campo desse dia ficam anuladas. */
  assembleiaData?: string | null;
  editaMeio?: boolean;
  editaFim?: boolean;
  /** "aviso": só o aviso do evento (topo, para todos); "edicao": só os controles de quem edita (fim da página). */
  parte?: "aviso" | "edicao" | "tudo";
}) {
  const [escolha, setEscolha] = useState(evento);
  const [nome, setNome] = useState(superintendente ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();
  const mudou = escolha !== evento || (escolha === "visita_superintendente" && nome !== (superintendente ?? ""));

  const horarios = [
    horarioMeio ? `reunião do meio de semana às ${horarioMeio}` : null,
    horarioFim ? `reunião do fim de semana às ${horarioFim}` : null,
  ].filter(Boolean);
  const aviso =
    evento === "normal" ? null : (
      <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-medium text-primaria-800">
        {semReuniao(evento) ? <CalendarX2 className="size-4 shrink-0" /> : <Star className="size-4 shrink-0" />}
        {evento === "reuniao_especial" ? "Semana Especial" : ROTULO_EVENTO[evento]}
        {evento === "visita_superintendente" && superintendente ? ` (${superintendente})` : ""}
        {semReuniao(evento) ? ": não há reuniões na congregação nesta semana." : ""}
        {evento === "reuniao_especial" && horarios.length > 0 && (
          <span className="font-normal">· {horarios.join(" · ")}</span>
        )}
      </p>
    );

  if (parte === "edicao" && !podeEditar) return null;
  if (parte === "aviso" || !podeEditar) {
    return aviso ? (
      <div className="rounded-xl border border-primaria-100 bg-primaria-50/60 px-4 py-3">{aviso}</div>
    ) : null;
  }

  return (
    <div className="card flex flex-wrap items-end gap-3 p-4">
      {/* Quem edita também vê o aviso (ex.: Semana Especial e horários), como todos. */}
      {aviso && parte !== "edicao" && <div className="basis-full rounded-lg bg-primaria-50/60 px-3 py-2">{aviso}</div>}
      <label className="space-y-1.5">
        <span className="label">Esta semana</span>
        <select
          value={escolha}
          onChange={(e) => setEscolha(e.target.value as Evento)}
          className="input min-w-64 px-2.5 py-1.5"
        >
          {EVENTOS.map((e) => (
            <option key={e} value={e}>
              {ROTULO_EVENTO[e]}
            </option>
          ))}
        </select>
      </label>
      {escolha === "visita_superintendente" && (
        <label className="min-w-0 flex-1 space-y-1.5">
          <span className="label">Superintendente de circuito</span>
          <input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            maxLength={120}
            placeholder="Nome"
            className="input px-2.5 py-1.5"
          />
        </label>
      )}
      {mudou && (
        <button
          type="button"
          disabled={salvando}
          onClick={() =>
            iniciar(async () => {
              setErro(null);
              const r = await definirEvento(semana, escolha, nome);
              if (!r.ok) setErro(r.mensagem);
            })
          }
          className="btn-primary py-1.5"
        >
          {salvando ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
          Salvar
        </button>
      )}
      {evento === "reuniao_especial" && escolha === "reuniao_especial" && (editaMeio || editaFim) && (
        <div className="basis-full space-y-2 border-t border-slate-200 pt-3">
          <p className="text-xs text-slate-500">
            As reuniões acontecem normalmente; só o horário costuma mudar. Deixe vazio para manter o horário de sempre.
          </p>
          <div className="flex flex-wrap gap-4">
            {editaMeio && (
              <HorarioReuniao semana={semana} reuniao="meio_semana" rotulo="Meio de semana" valor={horarioMeio} />
            )}
            {editaFim && (
              <HorarioReuniao semana={semana} reuniao="fim_semana" rotulo="Fim de semana" valor={horarioFim} />
            )}
          </div>
        </div>
      )}
      {escolha === "reuniao_especial" && evento !== "reuniao_especial" && (
        <p className="basis-full text-xs text-slate-500">
          Salve a semana como especial para definir o horário personalizado das reuniões.
        </p>
      )}
      {evento === "assembleia" && escolha === "assembleia" && (
        <div className="basis-full space-y-1.5 border-t border-slate-200 pt-3">
          <DataAssembleia semana={semana} valor={assembleiaData} />
          <p className="text-xs text-slate-500">As saídas de campo do dia da assembleia ficam anuladas.</p>
        </div>
      )}
      {escolha === "congresso" && (
        <p className="basis-full text-xs text-slate-500">
          As saídas de campo de sexta, sábado e domingo desta semana ficam anuladas.
        </p>
      )}
      {semReuniao(escolha) && (
        <p className="basis-full text-xs text-slate-500">
          As reuniões de meio e de fim de semana ficam canceladas nesta semana.
        </p>
      )}
      {escolha === "visita_superintendente" && (
        <p className="basis-full text-xs text-slate-500">
          As saídas de campo normais da semana ficam anuladas: vale a programação de campo específica (saídas avulsas).
          No meio de semana, o Estudo Bíblico de Congregação dá lugar ao discurso do superintendente. No fim de semana,
          ele faz o discurso público e, depois do Estudo de A Sentinela (30 min, sem leitor), mais um discurso.
        </p>
      )}
      {erro && (
        <p role="alert" className="flex basis-full items-center gap-1.5 text-sm text-red-700">
          <CircleAlert className="size-4 shrink-0" />
          {erro}
        </p>
      )}
    </div>
  );
}

/** Horário personalizado de uma reunião na semana especial (vazio = o de sempre). */
function HorarioReuniao({
  semana,
  reuniao,
  rotulo,
  valor,
}: {
  semana: string;
  reuniao: "meio_semana" | "fim_semana";
  rotulo: string;
  valor: string | null;
}) {
  const [hora, setHora] = useState(valor ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();
  const mudou = hora !== (valor ?? "");
  return (
    <div className="space-y-1">
      <label className="flex flex-wrap items-end gap-2">
        <span className="space-y-1.5">
          <span className="label block">{rotulo}</span>
          <input
            type="time"
            value={hora}
            onChange={(e) => setHora(e.target.value)}
            className="input w-32 px-2.5 py-1.5"
          />
        </span>
        {mudou && (
          <button
            type="button"
            disabled={salvando}
            onClick={() =>
              iniciar(async () => {
                setErro(null);
                const r = await definirHorarioSemana(semana, reuniao, hora);
                if (!r.ok) setErro(r.mensagem);
              })
            }
            className="btn-primary py-1.5"
          >
            {salvando ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
            Salvar
          </button>
        )}
      </label>
      {erro && (
        <p role="alert" className="text-sm text-red-700">
          {erro}
        </p>
      )}
    </div>
  );
}

/** Dia da assembleia, dentro da semana (as saídas de campo desse dia ficam anuladas). */
function DataAssembleia({ semana, valor }: { semana: string; valor: string | null }) {
  const [data, setData] = useState<string | null>(valor);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();
  const mudou = data !== valor;
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="w-48">
        <CampoData
          id={`assembleia-${semana}`}
          name="assembleia"
          rotulo="Dia da assembleia"
          valorInicial={valor}
          opcional
          permitirFuturo
          semDica
          aoMudar={setData}
        />
      </div>
      {mudou && (
        <button
          type="button"
          disabled={salvando}
          onClick={() =>
            iniciar(async () => {
              setErro(null);
              const r = await definirDataAssembleia(semana, data ?? "");
              if (!r.ok) setErro(r.mensagem);
            })
          }
          className="btn-primary py-1.5"
        >
          {salvando ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
          Salvar
        </button>
      )}
      {erro && (
        <p role="alert" className="basis-full text-sm text-red-700">
          {erro}
        </p>
      )}
    </div>
  );
}
