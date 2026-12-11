"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bell,
  BookOpen,
  Check,
  CircleAlert,
  CircleCheck,
  Clock,
  Footprints,
  LoaderCircle,
  NotebookPen,
  TriangleAlert,
  Send,
} from "lucide-react";
import type { ServicoIntegral } from "@/lib/types";
import { lerDiario, totaisDoMes, type TotaisMes } from "@/lib/diario";
import type { InterpretacaoRelatorio } from "@/lib/ia/relatorio-falado";
import { rotuloMes } from "@/lib/mes";
import { MicrofoneRelatorio } from "./microfone-relatorio";
import { CampoAbono } from "../../_visao/campo-abono";
import { enviarRelatorio, type RelatorioState } from "./actions";

const initialState: RelatorioState = { status: "idle" };

type Props = {
  /** Mês do relatório, "YYYY-MM". */
  mes: string;
  /** Para ler o diário de Registrar horas deste aparelho. */
  pessoaId: string;
  /** Serviço de tempo integral do cadastro (PR, especial ou missionário), se houver. */
  servicoIntegral: ServicoIntegral | null;
  /** O relatório já enviado foi como pioneiro auxiliar. */
  auxiliar: boolean;
  horas?: number;
  /** Abono de horas (LDC) já registrado no mês. */
  abono?: number;
  estudos?: number;
  participou?: boolean;
  observacoes?: string | null;
  jaEnviado: boolean;
  /** Notificações disponíveis e ainda não ativadas: convida após o envio. */
  convidarLembretes?: boolean;
  /** IA configurada: mostra "Falar o relatório". */
  vozDisponivel?: boolean;
  /** Meses que podem ser enviados: [anterior, atual]. */
  abertos: [string, string];
};

/** Valores dos campos (iniciais ou preenchidos pela voz). */
type Valores = {
  horas?: number;
  abono?: number;
  estudos?: number;
  participou?: boolean;
  observacoes: string;
};

/** Resultado da voz mostrado acima do formulário. */
type AvisoVoz = {
  avisos: string[];
  /** Publicador falou em horas: marcado como PA, falta confirmar. */
  confirmarPA: number | null;
  /** Falou de outro mês: nada foi preenchido (null = mês que não pode ser enviado). */
  outroMes: string | null | undefined;
};

export function RelatorioForm({
  mes,
  pessoaId,
  servicoIntegral,
  auxiliar: auxiliarInicial,
  horas,
  abono,
  estudos,
  participou,
  observacoes,
  jaEnviado,
  convidarLembretes,
  vozDisponivel,
  abertos,
}: Props) {
  const [state, formAction, pending] = useActionState(enviarRelatorio, initialState);
  const [auxiliar, setAuxiliar] = useState(auxiliarInicial);
  const pioneiro = servicoIntegral !== null || auxiliar;
  const campoHoras = useRef<HTMLInputElement>(null);
  const formulario = useRef<HTMLFormElement>(null);

  // A voz troca os valores e remonta os campos (key), preservando o que a
  // pessoa já tinha digitado nos campos que a voz não mencionou.
  const [valores, setValores] = useState<Valores>({
    horas,
    abono,
    estudos,
    participou,
    observacoes: observacoes ?? "",
  });
  const [versao, setVersao] = useState(0);
  const [avisoVoz, setAvisoVoz] = useState<AvisoVoz | null>(null);
  /** O formulário foi preenchido pela voz: pede conferência antes de enviar. */
  const [porVoz, setPorVoz] = useState(false);
  const dadosPreenchidos = useRef<HTMLDivElement>(null);

  // No celular, rola até os campos preenchidos pela voz.
  useEffect(() => {
    if (versao === 0 || window.innerWidth >= 640) return;
    dadosPreenchidos.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, [versao]);

  function aplicarVoz(r: InterpretacaoRelatorio) {
    const mesFalado = r.mes === "anterior" ? abertos[0] : r.mes === "atual" ? abertos[1] : null;
    if (r.mes === "outro" || (mesFalado && mesFalado !== mes)) {
      setAvisoVoz({ avisos: [], confirmarPA: null, outroMes: mesFalado });
      return;
    }

    // Parte do que está no formulário agora (a pessoa pode ter digitado algo).
    const numero = (v: FormDataEntryValue | null) => (v === null || v === "" ? undefined : Number(v));
    const fd = formulario.current ? new FormData(formulario.current) : null;
    const novos: Valores = fd
      ? {
          horas: numero(fd.get("horas")) ?? valores.horas,
          abono: numero(fd.get("horas_abono")) ?? valores.abono,
          estudos: numero(fd.get("estudos")),
          participou: pioneiro ? valores.participou : fd.has("participou"),
          observacoes: String(fd.get("observacoes") ?? ""),
        }
      : { ...valores };
    const avisos: string[] = [];
    let confirmarPA: number | null = null;
    let auxiliarNovo = auxiliar;

    const horasFaladas = r.horas !== null ? Math.floor(r.horas) : null;
    if (r.horas !== null && r.horas % 1 !== 0) {
      avisos.push(`O relatório usa horas inteiras: ${String(r.horas).replace(".", ",")} h ficaram ${horasFaladas} h.`);
    }

    // Publicador que fala em horas: marca pioneiro auxiliar e pede confirmação.
    if (servicoIntegral === null) {
      if (r.pioneiro_auxiliar === "sim") auxiliarNovo = true;
      else if (r.pioneiro_auxiliar === "nao") auxiliarNovo = false;
      else if (horasFaladas && !auxiliar) {
        auxiliarNovo = true;
        confirmarPA = horasFaladas;
      }
      if (!auxiliarNovo && horasFaladas) {
        avisos.push("Publicadores não relatam horas (só como pioneiro auxiliar); marquei a participação.");
      }
    }

    if (horasFaladas !== null) novos.horas = horasFaladas;
    if (r.estudos !== null) novos.estudos = r.estudos;
    if (r.participou !== "nao_mencionado") novos.participou = r.participou === "sim";
    if (horasFaladas || r.estudos) novos.participou = true;
    if (r.horas_ldc !== null) {
      if (servicoIntegral === "pioneiro_regular") novos.abono = Math.floor(r.horas_ldc);
      else avisos.push("O abono (LDC) é só de pioneiros regulares; não foi incluído.");
    }
    if (r.observacoes) {
      const atual = novos.observacoes.trim();
      novos.observacoes = (atual && !atual.includes(r.observacoes) ? `${atual} ${r.observacoes}` : r.observacoes).slice(
        0,
        500,
      );
    }
    avisos.push(...r.duvidas);

    setAuxiliar(auxiliarNovo);
    setValores(novos);
    setVersao((v) => v + 1);
    setAvisoVoz({ avisos, confirmarPA, outroMes: undefined });
    setPorVoz(true);
  }

  // Diário de Registrar horas (só neste aparelho): sugere as horas do mês e, se o
  // mês foi marcado lá como pioneiro auxiliar, já marca aqui (antes do envio).
  const [diario, setDiario] = useState<TotaisMes | null>(null);
  useEffect(() => {
    const d = lerDiario(pessoaId);
    const totais = totaisDoMes(d.lancamentos, mes);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lê o localStorage só no navegador
    setDiario(totais.campo.minutos + totais.ldc.minutos > 0 ? totais : null);
    if (!jaEnviado && servicoIntegral === null && d.auxiliar.includes(mes)) setAuxiliar(true);
  }, [pessoaId, mes, jaEnviado, servicoIntegral]);

  return (
    <form ref={formulario} action={formAction} className="space-y-5">
      <input type="hidden" name="mes" value={mes} />

      {vozDisponivel && <MicrofoneRelatorio mes={mes} onInterpretado={aplicarVoz} />}

      <div ref={dadosPreenchidos} className="scroll-mt-20 space-y-5">
        {avisoVoz && (
          <AvisoDaVoz
            aviso={avisoVoz}
            mes={mes}
            onConfirmarPA={(foi) => {
              if (!foi) {
                setValores((v) => ({ ...v, participou: true }));
                setAuxiliar(false);
                setVersao((x) => x + 1);
              }
              setAvisoVoz((a) => (a ? { ...a, confirmarPA: null } : a));
            }}
            onFechar={() => setAvisoVoz(null)}
          />
        )}

        {servicoIntegral === null && (
          <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 px-4 py-3 text-sm transition select-none hover:bg-slate-50 has-checked:border-primaria-300 has-checked:bg-primaria-50/60">
            <input
              type="checkbox"
              name="auxiliar"
              checked={auxiliar}
              onChange={(e) => setAuxiliar(e.target.checked)}
              className="size-4 accent-primaria-600"
            />
            <span>
              <span className="font-medium text-slate-900">Fui pioneiro auxiliar neste mês</span>
              <span className="block text-xs text-slate-500">Marque para relatar horas</span>
            </span>
          </label>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          {pioneiro ? (
            <Campo
              key={`horas-${versao}`}
              id="horas"
              label="Horas"
              ajuda="Horas no ministério"
              icone={<Clock className="size-5" />}
              defaultValue={valores.horas}
              max={744}
              inputRef={campoHoras}
            />
          ) : (
            <Participacao key={`participou-${versao}`} defaultChecked={valores.participou} />
          )}
          <Campo
            key={`estudos-${versao}`}
            id="estudos"
            label="Estudos bíblicos"
            ajuda="Estudos diferentes dirigidos"
            icone={<BookOpen className="size-5" />}
            defaultValue={valores.estudos}
            max={999}
          />
        </div>
      </div>

      {pioneiro && diario && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primaria-100 bg-primaria-50/60 px-3 py-2.5 text-sm text-primaria-800">
          <span className="flex items-center gap-2">
            <NotebookPen className="size-4 shrink-0" />
            <span>
              Horas registradas: <strong>{diario.campo.horas} h</strong>
              {diario.ldc.horas > 0 && servicoIntegral === "pioneiro_regular" && <> + {diario.ldc.horas} h LDC</>}
              {diario.campo.sobra > 0 && (
                <span className="text-primaria-700"> ({diario.campo.sobra} min passam para o mês seguinte)</span>
              )}
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              if (campoHoras.current) campoHoras.current.value = String(diario.campo.horas);
            }}
            className="font-medium underline hover:text-primaria-950"
          >
            Usar
          </button>
        </div>
      )}

      {/* Abono (LDC) é só de pioneiros regulares. */}
      {servicoIntegral === "pioneiro_regular" && (
        <CampoAbono key={`abono-${versao}`} id="horas_abono" valorInicial={valores.abono} />
      )}

      <div className="space-y-1.5">
        <label htmlFor="observacoes" className="text-sm font-medium text-slate-700">
          Observações <span className="font-normal text-slate-400">(opcional)</span>
        </label>
        <textarea
          key={`observacoes-${versao}`}
          id="observacoes"
          name="observacoes"
          rows={3}
          maxLength={500}
          defaultValue={valores.observacoes}
          placeholder="Algum comentário para o secretário?"
          className="input resize-none"
        />
      </div>

      {state.status !== "idle" && (
        <div
          role={state.status === "erro" ? "alert" : "status"}
          className={
            state.status === "erro"
              ? "flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700"
              : "flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-700"
          }
        >
          {state.status === "erro" ? (
            <CircleAlert className="size-4 shrink-0" />
          ) : (
            <CircleCheck className="size-4 shrink-0" />
          )}
          {state.mensagem}
        </div>
      )}

      {state.status === "sucesso" && convidarLembretes && (
        <Link
          href="/lembretes"
          className="flex items-center gap-2 rounded-lg border border-primaria-100 bg-primaria-50/60 px-3 py-2.5 text-sm text-primaria-800 transition hover:bg-primaria-50"
        >
          <Bell className="size-4 shrink-0" />
          Quer ser lembrado no mês que vem? <span className="font-medium underline">Ativar lembretes</span>
        </Link>
      )}

      {porVoz && state.status !== "sucesso" && (
        <p className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm font-medium text-amber-800">
          <TriangleAlert className="size-4 shrink-0" />
          Confira se seu relatório está correto antes de enviar.
        </p>
      )}

      <button type="submit" disabled={pending} className="btn-primary w-full sm:w-auto">
        {pending ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />}
        {pending ? "Enviando…" : jaEnviado ? "Atualizar relatório" : "Enviar relatório"}
      </button>
    </form>
  );
}

function Campo({
  id,
  label,
  ajuda,
  icone,
  defaultValue,
  max,
  inputRef,
}: {
  id: string;
  label: string;
  ajuda: string;
  icone: React.ReactNode;
  defaultValue?: number;
  max: number;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  return (
    <label
      htmlFor={id}
      className="block cursor-text rounded-xl border border-slate-200 bg-slate-50/60 p-4 transition focus-within:border-primaria-400 focus-within:bg-white focus-within:ring-4 focus-within:ring-primaria-500/10"
    >
      <span className="flex items-center gap-2 text-sm font-medium text-slate-700">
        <span className="text-primaria-600">{icone}</span>
        {label}
      </span>
      <input
        ref={inputRef}
        id={id}
        name={id}
        type="number"
        inputMode="numeric"
        min={0}
        max={max}
        step={1}
        defaultValue={defaultValue}
        placeholder="0"
        className="mt-2 w-full bg-transparent text-4xl font-semibold tracking-tight text-slate-900 tabular-nums outline-none placeholder:text-slate-300"
      />
      <span className="mt-1 block text-xs text-slate-500">{ajuda}</span>
    </label>
  );
}

function Participacao({ defaultChecked }: { defaultChecked?: boolean }) {
  return (
    <label
      htmlFor="participou"
      className="group flex cursor-pointer flex-col justify-between rounded-xl border-2 border-slate-200 bg-slate-50/60 p-4 transition select-none hover:border-emerald-300 has-checked:border-emerald-500 has-checked:bg-emerald-50 has-focus-visible:ring-4 has-focus-visible:ring-emerald-500/20"
    >
      <span className="flex items-center gap-2 text-sm font-medium text-slate-700">
        <span className="text-emerald-600">
          <Footprints className="size-5" />
        </span>
        Ministério
      </span>
      <span className="mt-3 flex items-center gap-3">
        <input
          id="participou"
          name="participou"
          type="checkbox"
          defaultChecked={defaultChecked}
          className="peer sr-only"
        />
        <span className="flex size-7 shrink-0 items-center justify-center rounded-md border-2 border-slate-300 bg-white text-transparent transition peer-checked:border-emerald-600 peer-checked:bg-emerald-600 peer-checked:text-white">
          <Check className="size-4" strokeWidth={3} />
        </span>
        <span className="text-lg font-semibold text-slate-900">Participei no ministério</span>
      </span>
      <span className="mt-1 block text-xs text-slate-500">
        Marque se participou em alguma forma de pregação este mês
      </span>
    </label>
  );
}

/** Resultado do "Falar o relatório": confirmação de PA, avisos e dúvidas. */
function AvisoDaVoz({
  aviso,
  mes,
  onConfirmarPA,
  onFechar,
}: {
  aviso: AvisoVoz;
  mes: string;
  onConfirmarPA: (foi: boolean) => void;
  onFechar: () => void;
}) {
  if (aviso.outroMes !== undefined) {
    const outro = aviso.outroMes;
    return (
      <div
        role="alert"
        className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800"
      >
        <p className="flex items-start gap-2">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          <span>
            {outro
              ? `Você falou do relatório de ${rotuloMes(outro)}`
              : "Você falou de um mês que não pode mais ser enviado"}
            , mas este formulário é de {rotuloMes(mes)}. Nada foi preenchido.{" "}
            {outro && (
              <Link href={`/publicador?mes=${outro}`} className="font-medium underline">
                Abrir {rotuloMes(outro).split(" ")[0]}
              </Link>
            )}
          </span>
        </p>
        <button type="button" onClick={onFechar} className="text-xs underline">
          Fechar
        </button>
      </div>
    );
  }

  if (aviso.confirmarPA === null && aviso.avisos.length === 0) return null;

  return (
    <div role="status" className="space-y-2.5 text-sm">
      {aviso.confirmarPA !== null && (
        <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-amber-900">
          <p>
            Você falou em {aviso.confirmarPA} {aviso.confirmarPA === 1 ? "hora" : "horas"}. Publicadores relatam horas
            só como pioneiro auxiliar, então marquei <strong>Fui pioneiro auxiliar neste mês</strong>. Está certo?
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => onConfirmarPA(true)} className="btn-primary py-1.5">
              Sim, fui pioneiro auxiliar
            </button>
            <button type="button" onClick={() => onConfirmarPA(false)} className="btn-secondary py-1.5">
              Não, só participei
            </button>
          </div>
        </div>
      )}
      {aviso.avisos.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-slate-600">
          {aviso.avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
