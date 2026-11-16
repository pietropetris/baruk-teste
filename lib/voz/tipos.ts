// Motores de transcrição de voz. Quem usa a voz (Meu relatório, assistente,
// Registrar horas) fala só com esta interface; o motor decide como transformar
// áudio em texto. Hoje: o reconhecimento de fala do navegador (Web Speech).
// Pronto para plugar depois: transcrição por IA no servidor (`lib/ia/`) e um
// modelo instalado localmente (Whisper). Ver `motores.ts` e docs/voz.md.

export type IdMotorVoz = "navegador" | "ia" | "whisper";

export type OpcoesEscuta = {
  /** Idioma da fala (padrão: pt-BR). */
  idioma: string;
  /** Silêncio que encerra a escuta. */
  silencioMs: number;
  /** Tempo máximo de escuta. */
  maximoMs: number;
};

export type RetornosEscuta = {
  /** Texto reconhecido até agora (acumulado, com o trecho em andamento). Cada chamada indica que houve fala. */
  onTexto: (acumulado: string) => void;
  /** A escuta terminou: texto final (vazio = nada ouvido) e o erro, se houve. Não é chamado após `cancelar()`. */
  onFim: (texto: string, erro: string | null) => void;
};

/** Escuta em andamento. */
export type Escuta = {
  /** Encerra e entrega o que foi ouvido (via `onFim`). */
  parar: () => void;
  /** Encerra sem entregar nada. */
  cancelar: () => void;
};

export interface MotorVoz {
  id: IdMotorVoz;
  /** Nome para a pessoa (ex.: em avisos de privacidade). */
  rotulo: string;
  /** O motor pode ser usado neste aparelho e nesta instalação? */
  disponivel(): boolean;
  /** Frase para a pessoa saber para onde a fala vai. */
  aviso: string;
  iniciar(opcoes: OpcoesEscuta, retornos: RetornosEscuta): Escuta;
}
