import "server-only";
import { z } from "zod";
import { configIA } from "./config";
import { ErroIA, gerarObjetoComImagem, type TipoImagem } from "./provedor";

// Leitura da foto da folha "Relatório de Assistência às Reuniões" (S-3-T) com
// IA. Módulo opcional: só existe com a IA configurada (lib/ia/config.ts). A
// foto vai para o provedor de IA da instalação e não é guardada; nada é salvo
// sem conferência.
//
// O modelo principal lê primeiro; se a resposta vier inválida ou com alguma
// célula incerta, o modelo de reserva (se houver) lê de novo. Testado com
// folhas reais no Claude: o Haiku 5.5 acerta quase tudo e marca como incerto o
// que não tem certeza; o Opus 5.5 relê. Outro provedor ou modelo: rode o mesmo
// teste das folhas antes de recomendar.

export function leituraIaDisponivel(): boolean {
  return configIA() !== null;
}

const Celula = z.object({
  tipo: z.enum(["numero", "sem_reuniao", "vazio", "incerto"]),
  valor: z.number().int().nullable(),
  lido: z.string(),
});

const Leitura = z.object({
  mes_escrito: z.string().nullable(),
  semanas: z.array(
    z.object({
      semana: z.number().int(),
      meio_semana: Celula,
      fim_semana: Celula,
    }),
  ),
  avisos: z.array(z.string()),
});

export type CelulaLida = z.infer<typeof Celula>;
export type LeituraFolha = z.infer<typeof Leitura> & {
  /** O modelo de reserva precisou ler de novo (a primeira leitura teve dúvidas). */
  reserva: boolean;
};

const INSTRUCOES = `Você lê a foto de uma folha "Relatório de Assistência às Reuniões" (formulário S-3-T), preenchida à mão por uma congregação.

A folha tem o mês escrito à mão no topo e uma tabela com duas linhas — "Reunião do meio da semana" e "Reunião do fim de semana" — e as colunas "1.ª semana" a "5.ª semana", seguidas de "Total" e "Média".

Leia somente as 10 células das semanas 1 a 5 das duas reuniões. Para cada célula:
- tipo "numero": um número de assistência legível; ponha-o em "valor".
- tipo "sem_reuniao": um risco, traço, barra, "X" ou texto indicando que não houve reunião.
- tipo "vazio": a célula está em branco.
- tipo "incerto": não dá para ter certeza — algarismo ambíguo, número rasurado ou rabiscado, dois números concorrendo. Ponha em "valor" o melhor palpite (ou null se não houver) e explique em "avisos".
Em "lido", transcreva o que está escrito na célula, como você o vê.

Regras:
- O número principal da célula é o grande, escrito no centro. Números pequenos escritos num canto ou fora da tabela (por exemplo, uma média calculada à mão) não são a assistência: ignore-os, mas cite-os em "avisos".
- Ignore as colunas "Total" e "Média".
- Não invente valores. Na dúvida, use "incerto".
- "mes_escrito": o mês escrito à mão, por extenso e em minúsculas (por exemplo, "junho"); null se não houver.
- Devolva sempre as 5 semanas, na ordem.
- Os "avisos" são lidos pelo secretário: escreva em português, frases curtas, citando semana e reunião.`;

export class ErroLeitura extends Error {}

const temDuvida = (l: z.infer<typeof Leitura>) =>
  l.semanas.length !== 5 ||
  l.semanas.some((s) => s.meio_semana.tipo === "incerto" || s.fim_semana.tipo === "incerto");

/** Lê a folha; devolve as 5 semanas em ordem, ou lança ErroLeitura. */
export async function lerFolhaAssistencia(imagem: string, tipo: TipoImagem): Promise<LeituraFolha> {
  const config = configIA();
  if (!config) throw new ErroLeitura("A leitura por IA não está configurada.");

  const pedido = (modelo: string) =>
    gerarObjetoComImagem(config, { modelo, instrucoes: INSTRUCOES, imagem, tipo, texto: "Leia esta folha.", esquema: Leitura });

  try {
    let leitura = await pedido(config.modeloPrincipal);
    let reserva = false;
    if (config.modeloReserva && (!leitura || temDuvida(leitura))) {
      const segunda = await pedido(config.modeloReserva);
      if (segunda) {
        leitura = segunda;
        reserva = true;
      }
    }
    if (!leitura) throw new ErroLeitura("Não foi possível ler a folha. Tente uma foto mais nítida.");

    // Garante as 5 semanas, em ordem (o que faltar fica vazio).
    const lida = leitura;
    const vazia: CelulaLida = { tipo: "vazio", valor: null, lido: "" };
    const semanas = [1, 2, 3, 4, 5].map(
      (n) => lida.semanas.find((s) => s.semana === n) ?? { semana: n, meio_semana: vazia, fim_semana: vazia },
    );
    return { ...lida, semanas, reserva };
  } catch (e) {
    if (e instanceof ErroIA) throw new ErroLeitura(e.message);
    throw e;
  }
}
