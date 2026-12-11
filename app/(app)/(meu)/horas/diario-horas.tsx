"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Clock,
  Download,
  HardHat,
  Mic,
  Minus,
  Square,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import {
  DIARIO_VAZIO,
  duracaoParaCampo,
  formatarDuracao,
  FORMATO_COPIA,
  EVENTO_DIARIO,
  gravarDiario,
  hojeLocal,
  juntarDiarios,
  lancamentosDoMes,
  lerDiario,
  lerDuracao,
  MAXIMO_MINUTOS,
  normalizar,
  novoId,
  pedirArmazenamentoPersistente,
  totaisDoMes,
  type Diario,
  type Lancamento,
  type TotalMes,
} from "@/lib/diario";
import { deslocarMes, mesAtual, rotuloMes, rotuloMesTitulo } from "@/lib/mes";
import type { ServicoIntegral } from "@/lib/types";
import { CampoData } from "../../_visao/campo-data";
import { OndasVoz, useCapturaVoz } from "../../_visao/captura-voz";
import { interpretarHoras } from "@/lib/voz/horas";
import { MenuAcoes } from "../../_visao/menu-acoes";

const PASSO = 15;

type Aviso = { tipo: "erro" | "ok"; texto: string } | null;

export function DiarioHoras({
  pessoaId,
  servicoIntegral,
}: {
  pessoaId: string;
  servicoIntegral: ServicoIntegral | null;
}) {
  // O diário só existe no navegador: lido depois de montar (sem divergir do HTML do servidor).
  const [diario, setDiario] = useState<Diario>(DIARIO_VAZIO);
  const [carregado, setCarregado] = useState(false);
  const [hoje] = useState(mesAtual);
  const [mes, setMes] = useState(hoje);
  const [editando, setEditando] = useState<Lancamento | null>(null);
  const [aviso, setAviso] = useState<Aviso>(null);
  const arquivo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lê o localStorage só no navegador
    setDiario(lerDiario(pessoaId));
    setCarregado(true);
    // Lançamentos feitos pelo assistente de voz com esta tela aberta.
    const recarregar = () => setDiario(lerDiario(pessoaId));
    window.addEventListener(EVENTO_DIARIO, recarregar);
    return () => window.removeEventListener(EVENTO_DIARIO, recarregar);
  }, [pessoaId]);

  function salvar(novo: Diario): boolean {
    if (!gravarDiario(pessoaId, novo)) {
      setAviso({
        tipo: "erro",
        texto: "Não foi possível guardar neste aparelho (sem espaço ou navegação privada).",
      });
      return false;
    }
    setDiario(novo);
    return true;
  }

  const pr = servicoIntegral === "pioneiro_regular";
  const auxiliar = diario.auxiliar.includes(mes);
  const podeLancar = servicoIntegral !== null || auxiliar;
  const doMes = lancamentosDoMes(diario.lancamentos, mes);
  const totais = totaisDoMes(diario.lancamentos, mes);

  function alternarAuxiliar(marcado: boolean) {
    const meses = marcado ? [...diario.auxiliar, mes].sort() : diario.auxiliar.filter((m) => m !== mes);
    salvar({ ...diario, auxiliar: [...new Set(meses)] });
  }

  function registrar(dados: { data: string; minutos: number; ldc: boolean; nota: string }) {
    const nota = dados.nota.trim() || undefined;
    const lancamentos = editando
      ? diario.lancamentos.map((l) => (l.id === editando.id ? { ...l, ...dados, nota } : l))
      : [...diario.lancamentos, { id: novoId(), ...dados, nota, criadoEm: new Date().toISOString() }];
    if (!salvar({ ...diario, lancamentos })) return false;
    pedirArmazenamentoPersistente();
    setAviso({
      tipo: "ok",
      texto: editando
        ? "Lançamento alterado."
        : `${formatarDuracao(dados.minutos)} lançadas em ${dataCurta(dados.data)}.`,
    });
    setEditando(null);
    if (dados.data.slice(0, 7) !== mes) setMes(dados.data.slice(0, 7));
    return true;
  }

  function excluir(l: Lancamento) {
    if (!confirm(`Excluir ${formatarDuracao(l.minutos)} de ${dataCurta(l.data)}?`)) return;
    salvar({
      ...diario,
      lancamentos: diario.lancamentos.filter((x) => x.id !== l.id),
    });
    if (editando?.id === l.id) setEditando(null);
  }

  function exportar() {
    const copia = {
      formato: FORMATO_COPIA,
      ...diario,
      exportadoEm: new Date().toISOString(),
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(copia, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `baruk-horas-${hojeLocal()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importar(arquivoEscolhido: File) {
    try {
      const dados = JSON.parse(await arquivoEscolhido.text());
      const copia = dados?.formato === FORMATO_COPIA ? normalizar(dados) : null;
      if (!copia) {
        setAviso({
          tipo: "erro",
          texto: "Este arquivo não é uma cópia das horas registradas no Baruk.",
        });
        return;
      }
      const { diario: junto, novos } = juntarDiarios(diario, copia);
      if (salvar(junto)) {
        setAviso({
          tipo: "ok",
          texto: novos
            ? `${novos} ${novos === 1 ? "lançamento importado" : "lançamentos importados"}.`
            : "Nada novo: todos os lançamentos já estavam aqui.",
        });
      }
    } catch {
      setAviso({ tipo: "erro", texto: "Não foi possível ler o arquivo." });
    }
  }

  return (
    <div className="space-y-5">
      {/* Celular: título e ⋮ na 1ª linha, seletor de mês embaixo. A partir de
          "sm": título, ⋮ e seletor na mesma linha (seletor no canto direito). */}
      <div className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-4 sm:grid-cols-[1fr_auto_auto] sm:gap-x-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Registrar horas</h1>
          <p className="mt-1 text-sm text-slate-500">As horas registradas ficam apenas neste aparelho.</p>
        </div>
        <MenuAcoes
          rotulo="Cópia das horas"
          itens={[
            { rotulo: "Exportar cópia", icone: Download, onSelect: exportar },
            {
              rotulo: "Importar cópia",
              icone: Upload,
              onSelect: () => arquivo.current?.click(),
            },
          ]}
        />
        <input
          ref={arquivo}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void importar(f);
          }}
        />
        <div className="col-span-2 sm:col-span-1">
          <SeletorMesLocal
            mes={mes}
            onMudar={(m) => {
              setMes(m);
              setEditando(null);
              setAviso(null);
            }}
            temProximo={mes < hoje}
          />
        </div>
      </div>

      {aviso && (
        <div
          role={aviso.tipo === "erro" ? "alert" : "status"}
          className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm ${
            aviso.tipo === "erro"
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-emerald-200 bg-emerald-50 text-emerald-700"
          }`}
        >
          {aviso.tipo === "erro" && <CircleAlert className="size-4 shrink-0" />}
          {aviso.texto}
        </div>
      )}

      {carregado && podeLancar && (
        <FormLancamento
          key={`${mes}-${editando?.id ?? "novo"}`}
          mes={mes}
          editando={editando}
          pr={pr}
          onRegistrar={registrar}
          onCancelar={() => setEditando(null)}
          onErro={(texto) => setAviso({ tipo: "erro", texto })}
        />
      )}
      {servicoIntegral === null && carregado && (
        <label className="card flex cursor-pointer items-center gap-3 px-4 py-3.5 text-sm transition select-none hover:bg-slate-50 has-checked:border-primaria-300 has-checked:bg-primaria-50/60">
          <input
            type="checkbox"
            checked={auxiliar}
            onChange={(e) => alternarAuxiliar(e.target.checked)}
            className="size-4 accent-primaria-600"
          />
          <span>
            <span className="font-medium text-slate-900">
              {mes === hoje ? "Estou de pioneiro auxiliar" : "Fui pioneiro auxiliar"} em {rotuloMes(mes).split(" ")[0]}
            </span>
            <span className="block text-xs text-slate-500">Marque para registrar as horas deste mês</span>
          </span>
        </label>
      )}

      {carregado && doMes.length > 0 && (
        <section className="card overflow-hidden">
          <h2 className="border-b border-slate-200 px-5 py-3.5 text-sm font-semibold">
            Lançamentos de {rotuloMes(mes)}
          </h2>
          <ul className="divide-y divide-slate-200">
            {doMes.map((l) => (
              <li
                key={l.id}
                className={`flex items-center gap-3 px-5 py-3 text-sm ${editando?.id === l.id ? "bg-primaria-50/60" : ""}`}
              >
                <span className="w-24 shrink-0 text-slate-500">{dataCurta(l.data)}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 font-medium text-slate-900 tabular-nums">
                    {formatarDuracao(l.minutos)}
                    {l.ldc && (
                      <span className="rounded bg-primaria-50 px-1.5 py-0.5 text-[10px] font-semibold text-primaria-700">
                        LDC
                      </span>
                    )}
                  </span>
                  {l.nota && <span className="block truncate text-xs text-slate-500">{l.nota}</span>}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEditando(l);
                    setAviso(null);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  aria-label={`Editar ${formatarDuracao(l.minutos)} de ${dataCurta(l.data)}`}
                  className="flex size-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  <Pencil className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => excluir(l)}
                  aria-label={`Excluir ${formatarDuracao(l.minutos)} de ${dataCurta(l.data)}`}
                  className="flex size-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {carregado && (podeLancar || doMes.length > 0) && (
        <Resumo mes={mes} campo={totais.campo} ldc={pr || totais.ldc.minutos > 0 ? totais.ldc : null} />
      )}

      {carregado && !podeLancar && doMes.length === 0 && (
        <p className="text-sm text-slate-500">
          Publicadores marcam &quot;Participei no ministério&quot; em Meu relatório. Para registrar horas, marque a
          opção de pioneiro auxiliar acima.
        </p>
      )}

      <p className="text-xs text-slate-500">
        O secretário não vê estes lançamentos: ele recebe só o relatório do mês, em horas inteiras. Os minutos que
        sobram passam para o mês seguinte. Como tudo fica neste aparelho, exporte uma cópia (menu ⋮) de vez em quando,
        ou para levar a outro aparelho.
      </p>
    </div>
  );
}

function Resumo({ mes, campo, ldc }: { mes: string; campo: TotalMes; ldc: TotalMes | null }) {
  const anterior = rotuloMes(deslocarMes(mes, -1)).split(" ")[0];
  const seguinte = rotuloMes(deslocarMes(mes, 1)).split(" ")[0];
  const linha = (rotulo: string, valor: string) => (
    <div className="flex justify-between gap-3">
      <dt>{rotulo}</dt>
      <dd className="font-medium text-slate-900 tabular-nums">{valor}</dd>
    </div>
  );

  return (
    <section className="card grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
      <div>
        <p className="flex items-center gap-2 text-sm font-medium text-slate-500">
          <Clock className="size-4 text-primaria-600" />
          Total do relatório atual
        </p>
        <p className="mt-1 text-4xl font-semibold tracking-tight tabular-nums">
          {campo.horas} <span className="text-xl text-slate-500">h</span>
        </p>
        {ldc && (ldc.horas > 0 || ldc.minutos > 0 || ldc.sobraAnterior > 0) && (
          <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-primaria-700">
            <HardHat className="size-4" />+ {ldc.horas} h LDC
          </p>
        )}
      </div>
      <dl className="space-y-1.5 text-sm text-slate-600">
        {linha("Lançado no mês", formatarDuracao(campo.minutos))}
        {campo.sobraAnterior > 0 && linha(`Sobra de ${anterior}`, `+ ${campo.sobraAnterior} min`)}
        {linha(`Passa para ${seguinte}`, `${campo.sobra} min`)}
        {ldc && (ldc.minutos > 0 || ldc.sobraAnterior > 0) && (
          <>
            {linha("LDC no mês", formatarDuracao(ldc.minutos))}
            {ldc.sobraAnterior > 0 && linha(`Sobra LDC de ${anterior}`, `+ ${ldc.sobraAnterior} min`)}
            {linha(`LDC para ${seguinte}`, `${ldc.sobra} min`)}
          </>
        )}
      </dl>
    </section>
  );
}

function FormLancamento({
  mes,
  editando,
  pr,
  onRegistrar,
  onCancelar,
  onErro,
}: {
  mes: string;
  editando: Lancamento | null;
  pr: boolean;
  onRegistrar: (dados: { data: string; minutos: number; ldc: boolean; nota: string }) => boolean;
  onCancelar: () => void;
  onErro: (texto: string) => void;
}) {
  const hoje = hojeLocal();
  // Data inicial: hoje, se é o mês escolhido; senão o último dia daquele mês.
  const dataInicial = editando?.data ?? (hoje.startsWith(mes) ? hoje : ultimoDia(mes));
  const [texto, setTexto] = useState(editando ? duracaoParaCampo(editando.minutos) : "");
  const [ldc, setLdc] = useState(editando?.ldc ?? false);
  const [nota, setNota] = useState(editando?.nota ?? "");
  // Dia trazido pela fala: o campo de data guarda o próprio valor, então ele é refeito com a nova data.
  const [dia, setDia] = useState(dataInicial);
  const [mensagemVoz, setMensagemVoz] = useState<string | null>(null);

  const voz = useCapturaVoz({
    silencioMs: 4000,
    maximoMs: 30_000,
    onTerminar: (fala, erroVoz) => {
      if (erroVoz) return;
      if (!fala) {
        setMensagemVoz("Não ouvi nada. Tente de novo.");
        return;
      }
      const lido = interpretarHoras(fala, hoje);
      if (lido.minutos === null) {
        setMensagemVoz(`Não entendi o tempo em “${fala}”. Diga, por exemplo: “duas horas e meia ontem”.`);
        return;
      }
      setTexto(duracaoParaCampo(lido.minutos));
      if (lido.data && lido.data <= hoje) setDia(lido.data);
      if (lido.ldc && pr) setLdc(true);
      if (lido.nota) setNota(lido.nota.slice(0, 200));
      setMensagemVoz("Confira os campos e toque em Registrar.");
    },
  });

  function falarRegistro() {
    setMensagemVoz(null);
    voz.falar();
  }

  const minutos = lerDuracao(texto);
  const invalida = texto.trim() !== "" && minutos === null;

  function ajustar(delta: number) {
    const atual = minutos ?? 0;
    const novo = Math.min(MAXIMO_MINUTOS, Math.max(0, atual + delta));
    setTexto(novo ? duracaoParaCampo(novo) : "");
  }

  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = String(new FormData(e.currentTarget).get("data") ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || data > hoje) {
      onErro("Confira a data (dd/mm/aaaa, até hoje).");
      return;
    }
    if (minutos === null) {
      onErro("Informe o tempo, por exemplo 1:30, 1h30, 2 ou 45min.");
      return;
    }
    if (onRegistrar({ data, minutos, ldc: pr && ldc, nota }) && !editando) {
      // Novo lançamento: limpa o tempo e a nota; a data continua a mesma.
      setTexto("");
      setNota("");
      setLdc(false);
    }
  }

  return (
    <form onSubmit={enviar} className="card space-y-4 p-5 sm:p-6">
      <h2 className="font-semibold text-slate-900">{editando ? "Alterar lançamento" : "Registrar horas"}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoData key={dia} id="data" name="data" rotulo="Dia" valorInicial={dia} porExtenso />
        <div className="space-y-1.5">
          <label htmlFor="tempo" className="label">
            Tempo
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => ajustar(-PASSO)}
              aria-label={`Menos ${PASSO} minutos`}
              className="btn-secondary size-11 shrink-0 p-0"
            >
              <Minus className="size-4" />
            </button>
            <input
              id="tempo"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="1:30"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              aria-invalid={invalida || undefined}
              className="input text-center text-lg font-semibold tabular-nums"
            />
            <button
              type="button"
              onClick={() => ajustar(PASSO)}
              aria-label={`Mais ${PASSO} minutos`}
              className="btn-secondary size-11 shrink-0 p-0"
            >
              <Plus className="size-4" />
            </button>
          </div>
          <p className={`text-xs ${invalida ? "text-red-600" : "text-slate-500"}`}>
            {invalida
              ? "Use 1:30, 1h30, 2 (horas) ou 45min."
              : minutos
                ? `= ${formatarDuracao(minutos)}`
                : `Digite ou use − e + (${PASSO} min).`}
          </p>
        </div>
      </div>

      {pr && (
        <label className="flex cursor-pointer items-center gap-2.5 text-sm select-none">
          <input
            type="checkbox"
            checked={ldc}
            onChange={(e) => setLdc(e.target.checked)}
            className="size-4 accent-primaria-600"
          />
          <HardHat className="size-4 text-primaria-600" />
          Horas de LDC (abono)
        </label>
      )}

      <div className="space-y-1.5">
        <label htmlFor="nota" className="label">
          Nota <span className="font-normal text-slate-400">(opcional)</span>
        </label>
        <input
          id="nota"
          type="text"
          maxLength={200}
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          placeholder="Ex.: carrinho, cartas, revisitas"
          className="input"
        />
      </div>

      {voz.ouvindo && (
        <div role="status" className="space-y-2 rounded-xl border border-primaria-200 bg-primaria-50/60 p-3">
          <div className="flex items-center gap-3">
            <OndasVoz alturas={voz.alturas} />
            <button type="button" onClick={voz.parar} className="btn-secondary shrink-0 py-1.5 text-sm">
              <Square className="size-3.5 fill-current" />
              Parar
            </button>
          </div>
          <p className="text-sm text-slate-600">{voz.texto || "Ouvindo… diga o tempo e, se quiser, o dia."}</p>
        </div>
      )}
      {(mensagemVoz || voz.erro) && !voz.ouvindo && (
        <p role="status" className={`text-sm ${voz.erro ? "text-red-600" : "text-slate-600"}`}>
          {voz.erro ?? mensagemVoz}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {voz.suporte && !voz.ouvindo && (
          <button type="button" onClick={falarRegistro} className="btn-secondary">
            <Mic className="size-4" />
            Falar registro de horas
          </button>
        )}
        <button type="submit" className="btn-primary" disabled={voz.ouvindo}>
          {editando ? <Pencil className="size-4" /> : <Plus className="size-4" />}
          {editando ? "Salvar alteração" : "Registrar"}
        </button>
        {editando && (
          <button type="button" onClick={onCancelar} className="btn-secondary">
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}

/** Mesmo visual do seletor de mês das outras telas, mas sem sair da página (funciona offline). */
function SeletorMesLocal({
  mes,
  onMudar,
  temProximo,
}: {
  mes: string;
  onMudar: (mes: string) => void;
  temProximo: boolean;
}) {
  const botao =
    "flex size-9 shrink-0 items-center justify-center rounded-lg text-primaria-600 transition hover:bg-primaria-50 disabled:pointer-events-none disabled:opacity-30";
  return (
    <div className="card flex w-full items-center justify-between gap-1 p-1 sm:w-fit">
      <button type="button" onClick={() => onMudar(deslocarMes(mes, -1))} className={botao} aria-label="Mês anterior">
        <ChevronLeft className="size-5" />
      </button>
      <span className="min-w-36 px-2 text-center text-sm font-medium">{rotuloMesTitulo(mes)}</span>
      <button
        type="button"
        onClick={() => onMudar(deslocarMes(mes, 1))}
        disabled={!temProximo}
        className={botao}
        aria-label="Próximo mês"
      >
        <ChevronRight className="size-5" />
      </button>
    </div>
  );
}

/** "2026-10-13" → "seg., 13/10" */
function dataCurta(data: string): string {
  const [a, m, d] = data.split("-").map(Number);
  const semana = new Intl.DateTimeFormat("pt-BR", {
    weekday: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(a, m - 1, d)));
  return `${semana}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

function ultimoDia(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return `${mes}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, "0")}`;
}
