"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, CircleCheck, Dices, Info, LoaderCircle, Mic, Pencil, ShieldCheck, Square, X } from "lucide-react";
import { deslocarSemana, rotuloSemana } from "@/lib/designacoes/semana";
import { sortear, type AreaSorteio, type SemanaSorteio } from "@/lib/designacoes/sorteio";
import { semReuniao, type Parte, type PessoaDesignavel } from "@/lib/designacoes/tipos";
import { motorDeVoz } from "@/lib/voz/motores";
import { interpretarSorteio } from "@/lib/voz/sorteio";
import { OndasVoz, useCapturaVoz } from "../../_visao/captura-voz";
import {
  carregarSorteio,
  registrarAprovacaoSorteio,
  salvarApoio,
  salvarDirigentes,
  salvarReuniao,
  type Resultado,
} from "../actions";
import { SorteioOpcoes } from "./sorteio-opcoes";
import { SorteioPrevia, type Lugar } from "./sorteio-previa";
import { SorteioSemanas } from "./sorteio-semanas";

type Saida = {
  id: number;
  dirigente_fixo_id: string | null;
  dia_semana: number;
  horario: string;
};
type Dados = Awaited<ReturnType<typeof carregarSorteio>>;
type Base = Extract<Dados, { ok: true }>["dados"];

const MAXIMO_SEMANAS = 12;

/**
 * Sorteio: escolhe as semanas (cards) e o que sortear, mostra uma prévia compacta
 * (nada é aplicado) e só grava depois que a pessoa aprova dizendo que conferiu.
 * Cada decisão vai para o log (`aprovacoes_sorteio`). Grava semana por semana
 * com as mesmas funções da edição manual, que conferem as regras no banco.
 * O discurso público fica manual.
 */
export function Sorteio({
  atual,
  areas,
  pessoas,
  saidas,
  comDesignacoes = [],
}: {
  /** Semanas que já têm designações (cartão bege em Semanas). */
  comDesignacoes?: string[];
  atual: string;
  /** Áreas que o login pode sortear. */
  areas: AreaSorteio[];
  pessoas: PessoaDesignavel[];
  saidas: Saida[];
}) {
  const router = useRouter();
  const [semanasEscolhidas, setSemanasEscolhidas] = useState<Set<string>>(new Set());
  const [escolhidas, setEscolhidas] = useState<Set<AreaSorteio>>(new Set(areas));
  const [manter, setManter] = useState(true);
  const [incluirIrmas, setIncluirIrmas] = useState(false);
  const [base, setBase] = useState<Base | null>(null);
  const [proposta, setProposta] = useState<SemanaSorteio[] | null>(null);
  const [editando, setEditando] = useState(false);
  const [trocas, setTrocas] = useState<Set<string>>(new Set());
  const [confirmando, setConfirmando] = useState(false);
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string }[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [mensagemVoz, setMensagemVoz] = useState<string | null>(null);
  const [trabalhando, iniciar] = useTransition();

  const listaSemanas = [...semanasEscolhidas].sort();

  function alternarArea(a: AreaSorteio) {
    setEscolhidas((atuais) => {
      const novo = new Set(atuais);
      if (novo.has(a)) novo.delete(a);
      else novo.add(a);
      return novo;
    });
  }

  function descartarPrevia() {
    setProposta(null);
    setBase(null);
    setEditando(false);
    setTrocas(new Set());
    setResultado(null);
  }

  // Voz: o motor de transcrição vem de lib/voz/motores.ts (navegador, IA ou Whisper);
  // aqui só se lê o texto.
  const voz = useCapturaVoz({
    silencioMs: 4000,
    maximoMs: 30_000,
    onTerminar: (fala, erroVoz) => {
      if (erroVoz) return;
      if (!fala) {
        setMensagemVoz("Não ouvi nada. Tente de novo.");
        return;
      }
      const pedido = interpretarSorteio(fala);
      const permitidas = pedido.areas.filter((a) => areas.includes(a));
      if (!permitidas.length && pedido.manter === undefined && pedido.incluirIrmas === undefined && !pedido.semanas) {
        setMensagemVoz(`Não entendi “${fala}”. Diga, por exemplo: “meio de semana e campo, próximas quatro semanas”.`);
        return;
      }
      if (permitidas.length) setEscolhidas(new Set(permitidas));
      if (pedido.manter !== undefined) setManter(pedido.manter);
      if (pedido.incluirIrmas !== undefined) {
        setIncluirIrmas(pedido.incluirIrmas);
        if (pedido.incluirIrmas && !permitidas.length && areas.includes("indicadores")) {
          setEscolhidas((a) => new Set([...a, "indicadores" as const]));
        }
      }
      if (pedido.semanas) {
        setSemanasEscolhidas(new Set(Array.from({ length: pedido.semanas }, (_, i) => deslocarSemana(atual, i))));
      }
      descartarPrevia();
      const partes = [
        permitidas.length ? permitidas.map((a) => ROTULO_CURTO[a]).join(", ") : null,
        pedido.semanas ? `${pedido.semanas} ${pedido.semanas === 1 ? "semana" : "semanas"}` : null,
        pedido.manter === true ? "manter o que existe" : pedido.manter === false ? "refazer tudo" : null,
        pedido.incluirIrmas === true ? "com irmãs" : pedido.incluirIrmas === false ? "sem irmãs" : null,
      ].filter(Boolean);
      setMensagemVoz(`Entendi: ${partes.join(" · ")}.`);
    },
  });

  // Depois de sortear, a tela rola até o começo das designações sugeridas.
  const previaRef = useRef<HTMLElement>(null);
  const [rolar, setRolar] = useState(0);
  useEffect(() => {
    if (rolar > 0) previaRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [rolar]);

  function fazerSorteio() {
    setResultado(null);
    setErro(null);
    iniciar(async () => {
      const r = await carregarSorteio(listaSemanas);
      if (!r.ok) {
        setErro(r.mensagem);
        return;
      }
      setBase(r.dados);
      setTrocas(new Set());
      setEditando(false);
      setProposta(
        sortear({
          pessoas,
          semanas: r.dados.semanas,
          historico: r.dados.historico,
          saidas,
          opcoes: { areas: escolhidas, manter, incluirIrmas },
        }),
      );
      setRolar((n) => n + 1);
    });
  }

  function trocar(semana: string, lugar: Lugar, pessoa: string | null) {
    setProposta((atuais) =>
      atuais
        ? atuais.map((s) => {
            if (s.semana !== semana) return s;
            const novo: SemanaSorteio = {
              ...s,
              meio: [...s.meio],
              fim: [...s.fim],
              apoio: { ...s.apoio },
              campo: { ...s.campo },
            };
            if (lugar.tipo === "parte") {
              const lista = lugar.reuniao === "meio_semana" ? novo.meio : novo.fim;
              lista[lugar.indice] = {
                ...lista[lugar.indice],
                [lugar.campo]: pessoa,
              };
            } else if (lugar.tipo === "apoio") {
              if (pessoa) novo.apoio[lugar.chave] = pessoa;
              else delete novo.apoio[lugar.chave];
            } else {
              novo.campo[lugar.saida] = pessoa;
            }
            return novo;
          })
        : atuais,
    );
    setTrocas((t) => new Set(t).add(`${semana}|${JSON.stringify(lugar)}`));
  }

  const semanasComReuniao = proposta?.filter((s) => !semReuniao(s.evento)) ?? [];

  /** "Não, preciso editar": registra e abre a edição da prévia (nada é aplicado). */
  function precisaEditar() {
    setConfirmando(false);
    setEditando(true);
    iniciar(async () => {
      await registrarAprovacaoSorteio({
        ...decisaoBase(),
        conferiu: false,
        resultado: "nao_aplicado",
        resumo: {
          semanasAplicadas: 0,
          semanasComFalha: 0,
          designacoesEditadas: trocas.size,
        },
      });
    });
  }

  function decisaoBase() {
    return {
      semanas: listaSemanas,
      areas: [...escolhidas],
      manter,
      incluirIrmas,
      editado: trocas.size > 0,
    };
  }

  /** "Sim, conferi": aplica semana por semana e registra a aprovação. */
  function aprovar() {
    if (!proposta) return;
    setConfirmando(false);
    setEditando(false);
    iniciar(async () => {
      const mensagens: { ok: boolean; texto: string }[] = [];
      for (const s of semanasComReuniao) {
        const rotulo = rotuloSemana(s.semana);
        const passos: [string, () => Promise<Resultado>][] = [];
        const linhas = (partes: Parte[]) =>
          partes.map(({ secao, tipo, minutos, designado_id, ajudante_id, tema, nome_externo }) => ({
            secao,
            tipo,
            minutos,
            designado_id,
            ajudante_id,
            tema,
            nome_externo,
          }));
        if (escolhidas.has("meio_semana"))
          passos.push(["meio de semana", () => salvarReuniao(s.semana, "meio_semana", linhas(s.meio))]);
        if (escolhidas.has("fim_semana"))
          passos.push(["fim de semana", () => salvarReuniao(s.semana, "fim_semana", linhas(s.fim))]);
        if (escolhidas.has("indicadores")) {
          passos.push([
            "indicadores e som",
            () =>
              salvarApoio(
                s.semana,
                Object.entries(s.apoio).map(([chave, id]) => {
                  const [reuniao, tipo] = chave.split(":");
                  return { reuniao, tipo, designado_id: id };
                }),
              ),
          ]);
        }
        if (escolhidas.has("campo") && Object.keys(s.campo).length) {
          passos.push([
            "campo",
            () =>
              salvarDirigentes(
                s.semana,
                Object.entries(s.campo).map(([saida, id]) => ({
                  saida_id: Number(saida),
                  dirigente_id: id,
                })),
              ),
          ]);
        }
        const falhas: string[] = [];
        for (const [area, passo] of passos) {
          const r = await passo();
          if (!r.ok) falhas.push(`${area}: ${r.mensagem}`);
        }
        mensagens.push(
          falhas.length
            ? { ok: false, texto: `${rotulo} — ${falhas.join("; ")}` }
            : { ok: true, texto: `${rotulo} — salva.` },
        );
      }
      const boas = mensagens.filter((m) => m.ok).length;
      const log = await registrarAprovacaoSorteio({
        ...decisaoBase(),
        conferiu: true,
        resultado: boas === mensagens.length ? "aplicado" : boas === 0 ? "nao_aplicado" : "parcial",
        resumo: {
          semanasAplicadas: boas,
          semanasComFalha: mensagens.length - boas,
          designacoesEditadas: trocas.size,
        },
      });
      if (!log.ok)
        mensagens.push({
          ok: false,
          texto: `Log da aprovação: ${log.mensagem}`,
        });
      setResultado(mensagens);
      if (mensagens.every((m) => m.ok)) {
        setProposta(null);
        setBase(null);
        setTrocas(new Set());
      }
      router.refresh();
    });
  }

  const rotuloCurtoSemanas =
    listaSemanas.length === 0
      ? ""
      : listaSemanas.length === 1
        ? rotuloSemana(listaSemanas[0])
        : `${rotuloSemana(listaSemanas[0])} … ${rotuloSemana(listaSemanas[listaSemanas.length - 1])}`;
  const nomesAreas = [...escolhidas].map((a) => ROTULO_CURTO[a]);
  const textoResumo =
    semanasEscolhidas.size === 0
      ? "Escolha ao menos uma semana."
      : `${rotuloCurtoSemanas} · ${nomesAreas.join(", ") || "nada escolhido"} · ${manter ? "mantendo o que já foi designado" : "refazendo tudo"}`;

  const semMontar = escolhidas.has("meio_semana") && base?.montadas.some((m) => !m);

  // Editar e aprovar: aparecem no topo da prévia e de novo ao final dela.
  const botoesPrevia = (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={() => setEditando((e) => !e)}
        disabled={trabalhando}
        className="btn-secondary py-1.5 text-sm"
      >
        <Pencil className="size-4" />
        {editando ? "Concluir edição" : "Editar"}
      </button>
      <button
        type="button"
        onClick={() => setConfirmando(true)}
        disabled={trabalhando || semanasComReuniao.length === 0}
        className="btn-primary py-1.5 text-sm"
      >
        {trabalhando ? <LoaderCircle className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
        {trabalhando
          ? "Aplicando…"
          : `Aprovar ${semanasComReuniao.length} ${semanasComReuniao.length === 1 ? "semana" : "semanas"}`}
      </button>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold tracking-tight">Sorteio das designações</h1>
          <p className="mt-1 text-sm text-slate-500">
            Escolha as semanas e o que sortear. Você vê uma prévia antes: nada é aplicado até aprovar.
          </p>
        </div>
        {voz.suporte && !voz.ouvindo && (
          <button
            type="button"
            onClick={voz.falar}
            className="btn-secondary h-12 w-full gap-2 px-5 text-base lg:w-auto"
          >
            <Mic className="size-4" />
            Falar o que sortear
          </button>
        )}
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
          <p className="text-sm text-slate-600">
            {voz.texto || "Ouvindo… diga, por exemplo: “meio de semana e campo, próximas quatro semanas”."}
          </p>
        </div>
      )}
      {(mensagemVoz || voz.erro) && !voz.ouvindo && (
        <p role="status" className={`text-sm ${voz.erro ? "text-red-600" : "text-slate-600"}`}>
          {voz.erro ?? mensagemVoz}
        </p>
      )}

      {/* Desktop: Semanas à esquerda; Resumo, O que sortear e Opções à direita. Celular: tudo em coluna, com a barra fixa embaixo. */}
      <div className="grid gap-6 pb-24 lg:grid-cols-[minmax(0,1fr)_23rem] lg:items-start lg:gap-8 lg:pb-0">
        <section className="space-y-3">
          <h2 className="text-sm font-semibold tracking-widest text-primaria-700/80 uppercase">Semanas</h2>
          <SorteioSemanas
            atual={atual}
            selecionadas={semanasEscolhidas}
            comDesignacoes={comDesignacoes}
            aoMudar={(novas) => {
              setSemanasEscolhidas(novas);
              descartarPrevia();
            }}
            maximo={MAXIMO_SEMANAS}
          />
        </section>

        <div className="space-y-6 lg:col-start-2 lg:row-start-1">
          {/* Resumo: só no desktop (no celular, a barra fixa de baixo faz esse papel). */}
          <section className="hidden rounded-3xl bg-primaria-600 p-6 text-white shadow-sm lg:block" aria-label="Resumo">
            <p className="text-sm font-semibold tracking-widest text-white/80 uppercase">Resumo</p>
            <p className="mt-2 text-4xl font-semibold tracking-tight">
              {semanasEscolhidas.size} {semanasEscolhidas.size === 1 ? "semana" : "semanas"}
            </p>
            <p className="mt-3 text-base leading-relaxed text-white/90">{textoResumo}</p>
            <button
              type="button"
              onClick={fazerSorteio}
              disabled={escolhidas.size === 0 || semanasEscolhidas.size === 0 || trabalhando}
              className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-white text-base font-semibold text-primaria-800 transition hover:bg-primaria-50 disabled:opacity-60"
            >
              {trabalhando && !proposta ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <Dices className="size-4" />
              )}
              {proposta ? "Sortear de novo" : "Ver prévia do sorteio"}
            </button>
          </section>

          <SorteioOpcoes
            areas={areas}
            escolhidas={escolhidas}
            aoAlternar={(a) => {
              alternarArea(a);
              descartarPrevia();
            }}
            manter={manter}
            aoManter={(v) => {
              setManter(v);
              descartarPrevia();
            }}
            incluirIrmas={incluirIrmas}
            aoIncluirIrmas={(v) => {
              setIncluirIrmas(v);
              descartarPrevia();
            }}
          />
          {voz.suporte && <p className="text-xs text-slate-500">{motorDeVoz().aviso}</p>}
          {erro && (
            <p role="alert" className="flex items-start gap-1.5 text-sm text-red-700">
              <CircleAlert className="mt-0.5 size-4 shrink-0" />
              {erro}
            </p>
          )}
        </div>
      </div>

      {/* Celular e tablet: barra fixa com o resumo e o botão. */}
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 flex items-center gap-4 border-t border-slate-200 bg-white px-4 py-3 lg:hidden">
        <div className="min-w-0 shrink-0">
          <p className="text-lg font-semibold leading-tight">
            {semanasEscolhidas.size} {semanasEscolhidas.size === 1 ? "semana" : "semanas"}
          </p>
          <p className="text-sm text-slate-500">
            {semanasEscolhidas.size > 0 ? rotuloCurtoSemanas : "Escolha as semanas"}
          </p>
        </div>
        <button
          type="button"
          onClick={fazerSorteio}
          disabled={escolhidas.size === 0 || semanasEscolhidas.size === 0 || trabalhando}
          className="btn-primary h-12 min-w-0 flex-1 gap-2 text-base"
        >
          {trabalhando && !proposta ? <LoaderCircle className="size-4 animate-spin" /> : <Dices className="size-4" />}
          {proposta ? "Sortear de novo" : "Ver prévia"}
        </button>
      </div>

      {proposta && base && (
        <section ref={previaRef} className="scroll-mt-4 space-y-3" aria-label="Prévia do sorteio">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-bold">Prévia (nada foi aplicado)</h2>
            {botoesPrevia}
          </div>

          {semMontar && (
            <p className="flex items-start gap-2 rounded-lg border border-primaria-100 bg-primaria-50/60 px-3 py-2 text-xs text-primaria-800">
              <Info className="mt-0.5 size-4 shrink-0" />
              Semanas do meio de semana ainda não montadas usam a estrutura padrão (3 partes no ministério, 2 em Nossa
              vida cristã). Para seguir a apostila, monte as partes da semana antes (sem nomes) e depois sorteie.
            </p>
          )}

          <SorteioPrevia
            proposta={proposta}
            antes={base.semanas}
            areas={escolhidas}
            pessoas={pessoas}
            saidas={saidas}
            incluirIrmas={incluirIrmas}
            editando={editando}
            aoTrocar={trocar}
          />
          <p className="text-xs text-slate-500">Em verde: o que o sorteio mudou. O discurso público não é sorteado.</p>
          <div className="flex justify-end">{botoesPrevia}</div>
        </section>
      )}

      {resultado && (
        <ul className="card space-y-1 p-4 text-sm">
          {resultado.map((r) => (
            <li key={r.texto} className={`flex items-start gap-1.5 ${r.ok ? "text-emerald-700" : "text-red-700"}`}>
              {r.ok ? (
                <CircleCheck className="mt-0.5 size-4 shrink-0" />
              ) : (
                <CircleAlert className="mt-0.5 size-4 shrink-0" />
              )}
              {r.texto}
            </li>
          ))}
        </ul>
      )}

      {confirmando && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
          onClick={() => setConfirmando(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="titulo-conferiu"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.key === "Escape" && setConfirmando(false)}
            className="w-full max-w-md space-y-4 rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 id="titulo-conferiu" className="text-lg font-semibold">
                Você conferiu as designações?
              </h2>
              <button
                type="button"
                onClick={() => setConfirmando(false)}
                aria-label="Fechar"
                className="rounded p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="size-5" />
              </button>
            </div>
            <p className="text-sm text-slate-600">
              Ao aprovar, as designações das {semanasComReuniao.length}{" "}
              {semanasComReuniao.length === 1 ? "semana" : "semanas"} são gravadas na programação. Sua resposta fica
              registrada para auditoria.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row-reverse">
              <button type="button" autoFocus onClick={aprovar} className="btn-primary flex-1">
                <CircleCheck className="size-4" />
                Sim, conferi
              </button>
              <button type="button" onClick={precisaEditar} className="btn-secondary flex-1">
                <Pencil className="size-4" />
                Não, preciso editar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const ROTULO_CURTO: Record<AreaSorteio, string> = {
  meio_semana: "meio de semana",
  fim_semana: "fim de semana",
  indicadores: "indicadores e som",
  campo: "campo",
};
