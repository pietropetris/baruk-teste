import type { AssistenciaFalada } from "./entrega";

// Respostas do assistente de voz (servidor → navegador). O servidor já
// resolveu nomes, datas e permissões; o navegador só mostra e executa.

export type Execucao =
  | { tipo: "navegar"; href: string }
  /** Abre Meu relatório e entrega a fala para o microfone de lá preencher. */
  | { tipo: "relatorio"; href: string; mes: string }
  /** Abre Reuniões com a semana preenchida (a pessoa toca em Salvar mês). */
  | { tipo: "assistencia"; href: string; dados: AssistenciaFalada }
  | { tipo: "baixar"; href: string }
  /** Lançamento no diário deste aparelho (Registrar horas). */
  | {
      tipo: "diario";
      pessoaId: string;
      /** Publicador sem serviço integral: só lança no mês marcado como pioneiro auxiliar. */
      exigeAuxiliar: boolean;
      lancamento: { data: string; minutos: number; ldc: boolean; nota: string };
    };

export type Opcao = { rotulo: string; detalhe?: string; resposta: RespostaAssistente };

export type RespostaAssistente =
  /** Executa direto (só navegar ou abrir tela preenchida). */
  | { tipo: "executar"; mensagem: string; execucao: Execucao }
  /** Grava ou baixa: mostra o resumo e espera "Confirmar". */
  | { tipo: "confirmar"; titulo: string; detalhes: string[]; botao: string; execucao: Execucao }
  /** "Qual delas?" (nomes parecidos). */
  | { tipo: "escolher"; pergunta: string; opcoes: Opcao[] }
  /** Falta informação: a próxima fala responde a esta pergunta. */
  | { tipo: "pergunta"; texto: string }
  | { tipo: "erro"; mensagem: string; link?: { href: string; rotulo: string } };
