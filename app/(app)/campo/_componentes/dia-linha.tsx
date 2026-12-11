import Link from "next/link";
import { CalendarOff, ChevronRight, MapPin, Plus, Repeat, ShoppingCart } from "lucide-react";
import { ROTULO_LOCAL, type Local } from "@/lib/designacoes/campo";
import { horaTP, resumoItens, type TurnoTP } from "@/lib/tp/tipos";

export type ItemSaida = {
  chave: string;
  /** Início da saída ("08:30"). */
  horario: string;
  local: Local | "alternado";
  avulsa: boolean;
  /** Ocasião da saída avulsa (campanha, evento…). */
  descricao: string | null;
  /** Programação da visita do superintendente. */
  visita: boolean;
  linhas: { grupo: string | null; dirigente: string | null }[];
  /** Testemunho público durante a saída. */
  tp: TurnoTP[];
  /** A saída já terminou (fica esmaecida). */
  passada: boolean;
  /** É a próxima saída (destaque). */
  proxima: boolean;
  /** A saída é hoje. */
  hoje: boolean;
};

const DIAS_CURTOS = ["", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB", "DOM"];

/** "Elcio Battisti Petris" → "EP". */
export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "?";
  const a = partes[0][0];
  const b = partes.length > 1 ? partes[partes.length - 1][0] : "";
  return (a + b).toUpperCase();
}

/** Selo do dia (SEG / 16), no lado esquerdo de cada linha. */
export function SeloDia({
  dia,
  numero,
  destaque,
  ativo,
}: {
  dia: number;
  numero: number;
  destaque?: boolean;
  ativo?: boolean;
}) {
  return (
    <span
      className={`flex w-14 shrink-0 flex-col items-center justify-center rounded-xl py-2 ${
        destaque ? "bg-primaria-600 text-white" : ativo ? "bg-primaria-100 text-primaria-800" : "text-slate-500"
      }`}
    >
      <span className="text-xs font-semibold tracking-wide">{DIAS_CURTOS[dia]}</span>
      <span className="text-xl leading-tight font-semibold tabular-nums">{numero}</span>
    </span>
  );
}

function Pessoa({ nome }: { nome: string | null }) {
  return nome ? (
    <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-slate-900">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primaria-100 text-[11px] font-semibold text-primaria-800">
        {iniciais(nome)}
      </span>
      <span className="min-w-0 truncate">{nome}</span>
    </span>
  ) : null;
}

/** Etiqueta pequena: Visita, Avulsa e a ocasião. */
function Etiquetas({ avulsa, visita, ocasiao }: { avulsa: boolean; visita?: boolean; ocasiao?: string | null }) {
  return (
    <>
      {visita && (
        <span className="rounded-full bg-primaria-100 px-2 py-0.5 text-[11px] font-semibold text-primaria-800">
          Visita
        </span>
      )}
      {(avulsa || ocasiao) && (
        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
          {avulsa ? "Avulsa" : ""}
          {avulsa && ocasiao ? " · " : ""}
          {ocasiao ?? ""}
        </span>
      )}
    </>
  );
}

/** Uma linha de testemunho público. */
function LinhaTP({ t, aninhada = false }: { t: TurnoTP; aninhada?: boolean }) {
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-relaxed">
      <span className="font-semibold tabular-nums text-sky-800">
        {horaTP(t.inicio)}–{horaTP(t.fim)}
      </span>
      <span className="flex items-center gap-1 text-slate-700">
        <MapPin className="size-3 text-sky-600" />
        {t.ponto_nome}
      </span>
      <span className="flex items-center gap-1 text-slate-500">
        <ShoppingCart className="size-3" />
        {resumoItens(t.itens)}
      </span>
      {t.fixo && <Repeat className="size-3 text-slate-400" aria-label="Fixo toda semana" />}
      {!aninhada && t.ocasiao && <Etiquetas avulsa={false} ocasiao={t.ocasiao} />}
      <span className={t.pessoas.length ? "text-slate-700" : "text-slate-400"}>
        {t.pessoas.length ? t.pessoas.map((p) => p.nome).join(" e ") : "a designar"}
      </span>
    </li>
  );
}

/** Cartão de uma saída de campo (com o testemunho público durante a saída). */
function CartaoSaida({ i, mostraTP }: { i: ItemSaida; mostraTP: boolean }) {
  return (
    <div className="min-w-0 flex-1 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-lg font-semibold tabular-nums text-slate-900">{i.horario}</span>
            <span className="text-sm text-slate-700">Saída de campo</span>
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 empty:hidden">
            <Etiquetas avulsa={i.avulsa} visita={i.visita} ocasiao={i.descricao} />
          </p>
        </div>
        <span className="flex shrink-0 items-center gap-1.5">
          {i.hoje && (
            <span className="rounded-full bg-primaria-600 px-2.5 py-1 text-xs font-bold tracking-wide text-white">
              HOJE
            </span>
          )}
          <span className="rounded-full bg-primaria-100 px-2.5 py-1 text-xs font-semibold text-primaria-800">
            {i.local === "alternado" ? "Alternado" : ROTULO_LOCAL[i.local]}
          </span>
        </span>
      </div>
      <div className="space-y-1.5">
        {i.linhas.map((l, k) => (
          <div key={k} className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {l.grupo && <span className="text-xs text-slate-500">{l.grupo}:</span>}
            {l.dirigente ? (
              <Pessoa nome={l.dirigente} />
            ) : (
              <span className={`text-sm font-semibold ${i.passada ? "text-slate-500" : "text-amber-700"}`}>
                Dirigente a designar
              </span>
            )}
          </div>
        ))}
      </div>
      {mostraTP && i.tp.length > 0 && (
        <ul className="space-y-1.5 border-l-2 border-sky-200 pl-2.5">
          {i.tp.map((t) => (
            <LinhaTP key={`${t.turno_id}-${t.data_local}`} t={t} aninhada />
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Um dia da semana: selo (SEG 16) à esquerda e, à direita, as saídas (a próxima em destaque, as já feitas
 * esmaecidas), o testemunho público e, se nada estiver marcado, "Sem programação" com o botão de adicionar.
 */
export function DiaLinha({
  data,
  dia,
  itens,
  avulsosTP,
  anuladas,
  filtro,
  linkAdicionar,
  linkDesignar,
}: {
  data: string;
  dia: number;
  itens: ItemSaida[];
  avulsosTP: TurnoTP[];
  anuladas: { id: number; horario: string; motivo: string }[];
  filtro: "tudo" | "campo" | "tp";
  /** Quem edita a programação vê o botão de adicionar nos dias vazios. */
  linkAdicionar?: string;
  /** Quem edita as saídas vê o "+" (falta dirigente) ou a seta (alterar) à direita da saída. */
  linkDesignar?: string;
}) {
  const numero = Number(data.slice(8, 10));
  const mostraCampo = filtro !== "tp";
  const mostraTP = filtro !== "campo";
  const todosTP = [...itens.flatMap((i) => i.tp), ...avulsosTP].sort((a, b) => a.inicio.localeCompare(b.inicio));
  const tpSoltos = filtro === "tp" ? todosTP : avulsosTP;
  const temSaidas = mostraCampo && itens.length > 0;
  const temTP = mostraTP && tpSoltos.length > 0;
  const anuladasVisiveis = mostraCampo ? anuladas : [];
  const vazio = !temSaidas && !temTP && anuladasVisiveis.length === 0;

  if (vazio) {
    return (
      <li className="flex items-center gap-3 px-1 py-2.5" aria-label={`Dia ${numero}, sem programação`}>
        <SeloDia dia={dia} numero={numero} />
        <span className="min-w-0 flex-1 text-base text-slate-500">Sem programação</span>
        {linkAdicionar && (
          <Link
            href={linkAdicionar}
            aria-label="Adicionar programação neste dia"
            className="flex size-11 shrink-0 items-center justify-center gap-2 rounded-full border-2 border-dashed border-slate-300 text-base font-semibold text-slate-500 transition hover:border-primaria-400 hover:text-primaria-700 lg:h-12 lg:w-auto lg:rounded-xl lg:px-5"
          >
            <Plus className="size-5" />
            <span className="hidden lg:inline">Adicionar</span>
          </Link>
        )}
      </li>
    );
  }

  return (
    <li className="space-y-2" aria-label={`Dia ${numero}`}>
      {temSaidas &&
        itens.map((i, k) => (
          <div
            key={i.chave}
            className={`flex items-start gap-3 rounded-2xl bg-white p-2.5 shadow-sm transition-opacity ${
              i.proxima ? "border-2 border-primaria-600" : "border border-transparent"
            } ${i.passada ? "opacity-55" : ""}`}
          >
            {k === 0 ? (
              <SeloDia dia={dia} numero={numero} destaque={i.proxima} ativo />
            ) : (
              <span className="w-14 shrink-0" aria-hidden />
            )}
            <CartaoSaida i={i} mostraTP={mostraTP} />
            {linkDesignar && (
              <Link
                href={linkDesignar}
                aria-label={i.linhas.every((l) => l.dirigente) ? "Alterar o dirigente" : "Designar o dirigente"}
                className={`flex size-11 shrink-0 items-center justify-center self-center rounded-xl transition ${
                  i.linhas.every((l) => l.dirigente)
                    ? "text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    : "bg-amber-100 text-amber-800 hover:bg-amber-200"
                }`}
              >
                {i.linhas.every((l) => l.dirigente) ? <ChevronRight className="size-5" /> : <Plus className="size-5" />}
              </Link>
            )}
          </div>
        ))}

      {(temTP || anuladasVisiveis.length > 0) && (
        <div className="flex items-start gap-3 rounded-2xl bg-white p-2.5 shadow-sm">
          {temSaidas ? <span className="w-14 shrink-0" aria-hidden /> : <SeloDia dia={dia} numero={numero} ativo />}
          <div className="min-w-0 flex-1 space-y-2">
            {temTP && (
              <div className="space-y-1.5">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-sky-800">
                  <ShoppingCart className="size-3" />
                  Testemunho público
                </p>
                <ul className="space-y-1.5">
                  {tpSoltos.map((t) => (
                    <LinhaTP key={`${t.turno_id}-${t.data_local}`} t={t} />
                  ))}
                </ul>
              </div>
            )}
            {anuladasVisiveis.map((a) => (
              <p key={a.id} className="flex items-center gap-1.5 text-xs text-slate-400">
                <CalendarOff className="size-3.5 shrink-0" />
                <span className="line-through">{a.horario}</span> anulada: {a.motivo.toLowerCase()}
              </p>
            ))}
          </div>
        </div>
      )}
    </li>
  );
}
