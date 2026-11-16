import { motorNavegador } from "./motor-navegador";
import type { IdMotorVoz, MotorVoz } from "./tipos";

// Escolha do motor de transcrição. O padrão é o do navegador. Para trocar:
//   NEXT_PUBLIC_VOZ_MOTOR=ia | whisper   (variável pública: o motor roda no navegador)
// e implemente o motor correspondente abaixo. O resto do app não muda.
//
// - "ia": gravar o áudio (MediaRecorder) e enviá-lo a uma Server Action/rota que
//   transcreve pela camada `lib/ia/` (nunca chamar um provedor direto) e devolve
//   o texto. Opcional: sem credencial de IA configurada, `disponivel()` é falso e
//   o app volta ao motor do navegador.
// - "whisper": modelo instalado no aparelho ou no servidor da instalação
//   (ex.: whisper.cpp / transformers.js), sem enviar áudio a terceiros.
//
// Um motor novo implementa `MotorVoz` (tipos.ts): `iniciar()` devolve
// { parar, cancelar } e chama `onTexto` (parcial) e `onFim` (final).

const motorIndisponivel = (id: IdMotorVoz, rotulo: string, aviso: string): MotorVoz => ({
  id,
  rotulo,
  aviso,
  disponivel: () => false,
  iniciar: (_opcoes, retornos) => {
    queueMicrotask(() => retornos.onFim("", `O motor de voz "${rotulo}" ainda não está disponível.`));
    return { parar: () => {}, cancelar: () => {} };
  },
});

const MOTORES: Record<IdMotorVoz, MotorVoz> = {
  navegador: motorNavegador,
  ia: motorIndisponivel("ia", "Transcrição por IA", "A fala é enviada ao serviço de IA da instalação para ser transcrita."),
  whisper: motorIndisponivel("whisper", "Whisper local", "A fala é transcrita por um modelo instalado, sem sair da instalação."),
};

const configurado = process.env.NEXT_PUBLIC_VOZ_MOTOR as IdMotorVoz | undefined;

/** O motor em uso: o configurado, se estiver disponível; senão o do navegador. */
export function motorDeVoz(): MotorVoz {
  const escolhido = configurado && MOTORES[configurado];
  return escolhido && escolhido.disponivel() ? escolhido : motorNavegador;
}
