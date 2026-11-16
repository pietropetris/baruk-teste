import type { Escuta, MotorVoz, OpcoesEscuta, RetornosEscuta } from "./tipos";

// Motor padrão: reconhecimento de fala do navegador (Chrome/Android, Safari/
// iPhone; precisa de HTTPS e, no Chrome, de internet: a transcrição é feita
// pelo serviço do Google ou da Apple).

// O TypeScript não traz os tipos; só o que é usado aqui.
type ResultadoFala = { 0: { transcript: string }; isFinal: boolean };
type EventoFala = { results: ArrayLike<ResultadoFala> };
type Reconhecimento = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: EventoFala) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};
type ConstrutorReconhecimento = new () => Reconhecimento;

function construtorReconhecimento(): ConstrutorReconhecimento | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: ConstrutorReconhecimento; webkitSpeechRecognition?: ConstrutorReconhecimento };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Junta os resultados de uma sessão. No Android cada resultado novo às vezes
 * repete o anterior por inteiro; nesse caso, o novo substitui o antigo.
 */
function juntarFala(resultados: ArrayLike<ResultadoFala>): string {
  const partes: string[] = [];
  for (let i = 0; i < resultados.length; i++) {
    const t = resultados[i][0].transcript.trim();
    if (!t) continue;
    const ultima = partes[partes.length - 1];
    if (ultima && t.toLowerCase().startsWith(ultima.toLowerCase())) partes[partes.length - 1] = t;
    else partes.push(t);
  }
  return partes.join(" ");
}

const juntar = (a: string, b: string) => [a, b].filter(Boolean).join(" ");

const MENSAGEM_ERRO: Record<string, string> = {
  "not-allowed": "O navegador não deixou usar o microfone. Permita o acesso ao microfone para este site.",
  "service-not-allowed": "O navegador não deixou usar o reconhecimento de fala.",
  "audio-capture": "Nenhum microfone encontrado.",
  network: "O reconhecimento de fala precisa de internet.",
};

export const motorNavegador: MotorVoz = {
  id: "navegador",
  rotulo: "Reconhecimento de fala do navegador",
  aviso: "A fala é transcrita pelo navegador (serviço do Google ou da Apple).",
  disponivel: () => construtorReconhecimento() !== null,

  iniciar(opcoes: OpcoesEscuta, retornos: RetornosEscuta): Escuta {
    const Construtor = construtorReconhecimento();
    // Estado da escuta fora do React (os eventos do navegador leem o atual).
    let ativo = true;
    let descartar = false;
    let acumulado = "";
    let sessao = "";
    let erro: string | null = null;
    let rec: Reconhecimento | null = null;
    const inicio = Date.now();
    let ultimaFala = Date.now();

    function finalizar() {
      ativo = false;
      if (!descartar) retornos.onFim(acumulado.trim(), erro);
    }

    function falhar(mensagem: string) {
      ativo = false;
      erro = mensagem;
    }

    function abrirSessao() {
      if (!Construtor) return;
      const r = new Construtor();
      r.lang = opcoes.idioma;
      r.continuous = true;
      r.interimResults = true;
      sessao = "";
      r.onresult = (e) => {
        sessao = juntarFala(e.results);
        ultimaFala = Date.now();
        retornos.onTexto(juntar(acumulado, sessao));
      };
      r.onerror = (e) => {
        // Silêncio e cancelamento só encerram a sessão (que é religada).
        if (e.error === "no-speech" || e.error === "aborted") return;
        falhar(MENSAGEM_ERRO[e.error] ?? "Não foi possível ouvir. Tente de novo.");
      };
      r.onend = () => {
        acumulado = juntar(acumulado, sessao);
        sessao = "";
        rec = null;
        const agora = Date.now();
        // O navegador encerra após uma pausa curta: religa enquanto a pessoa não parar.
        if (ativo && agora - ultimaFala <= opcoes.silencioMs && agora - inicio <= opcoes.maximoMs) {
          setTimeout(() => {
            if (ativo) abrirSessao();
          }, 120);
          return;
        }
        finalizar();
      };
      rec = r;
      try {
        r.start();
      } catch {
        rec = null;
        falhar("Não foi possível ligar o microfone.");
        finalizar();
      }
    }

    if (!Construtor) {
      // Não deveria acontecer (quem usa confere `disponivel()`), mas não quebra.
      queueMicrotask(() => retornos.onFim("", "Este navegador não tem reconhecimento de fala."));
      return { parar: () => {}, cancelar: () => {} };
    }
    abrirSessao();

    const parar = () => {
      if (!ativo) return;
      ativo = false;
      if (rec) rec.stop();
      else finalizar();
    };
    return {
      parar,
      cancelar: () => {
        descartar = true;
        parar();
      },
    };
  },
};
