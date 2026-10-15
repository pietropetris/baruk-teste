import { mesValido } from "@/lib/mes";
import { ROTULO_SERVICO, SIGLA_SERVICO, TIPOS_SERVICO, type TipoServico } from "@/lib/types";
import {
  avisosDosAjustes,
  chaveNome,
  MAX_ERROS,
  normalizarObservacao,
  normalizarRelatorio,
  novosAjustes,
  UUID,
  type Leitura,
  type PessoaImportada,
} from "./tipos";

// Lê o CSV no formato que o Baruk exporta (lib/exportacao/csv.ts), inclusive
// depois de editado no Excel: aceita ";", "," ou tabulação, com ou sem BOM;
// "Sim"/"Não"; tipo de serviço pelo rótulo, sigla ou código; e mês em colunas
// "Ano" e "Mês" ou numa só ("2025-09" ou "09/2025"). A ordem das colunas não
// importa (são reconhecidas pelo nome).

type Coluna =
  | "id"
  | "nome"
  | "ano"
  | "mes"
  | "tipo"
  | "participou"
  | "horas"
  | "abono"
  | "estudos"
  | "obsPublicador"
  | "obsSecretario";

const COLUNAS: Record<string, Coluna> = {
  "id da pessoa": "id",
  id: "id",
  nome: "nome",
  ano: "ano",
  mes: "mes",
  "tipo de servico": "tipo",
  tipo: "tipo",
  participou: "participou",
  horas: "horas",
  "horas ldc": "abono",
  ldc: "abono",
  abono: "abono",
  estudos: "estudos",
  "estudos biblicos": "estudos",
  "observacoes do publicador": "obsPublicador",
  "observacoes do secretario": "obsSecretario",
};

const TIPOS_POR_TEXTO = new Map<string, TipoServico>(
  TIPOS_SERVICO.flatMap((t) => {
    const nomes = [t, ROTULO_SERVICO[t], SIGLA_SERVICO[t]].filter((n): n is string => Boolean(n));
    return nomes.map((n) => [chaveNome(n.replace(/_/g, " ")), t] as const);
  }),
);

const SIM = new Set(["sim", "s", "x", "1", "true", "verdadeiro"]);
const NAO = new Set(["nao", "n", "0", "false", "falso", ""]);

/** Separa as linhas e campos (RFC 4180: aspas, aspas duplicadas, quebras dentro de aspas). */
function separar(texto: string, separador: string): string[][] {
  const linhas: string[][] = [];
  let linha: string[] = [];
  let campo = "";
  let aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (aspas) {
      if (ch === '"') {
        if (texto[i + 1] === '"') {
          campo += '"';
          i++;
        } else aspas = false;
      } else campo += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === separador) {
      linha.push(campo);
      campo = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && texto[i + 1] === "\n") i++;
      linha.push(campo);
      linhas.push(linha);
      linha = [];
      campo = "";
    } else campo += ch;
  }
  if (campo !== "" || linha.length > 0) {
    linha.push(campo);
    linhas.push(linha);
  }
  return linhas.filter((l) => l.some((c) => c.trim() !== ""));
}

/** Separador mais frequente na primeira linha. */
function detectarSeparador(texto: string): string {
  const primeira = texto.split(/\r?\n/, 1)[0];
  const contagem = [";", ",", "\t"].map((s) => [s, primeira.split(s).length] as const);
  return contagem.sort((a, b) => b[1] - a[1])[0][0];
}

/** Remove o apóstrofo que a exportação põe contra fórmulas (=, +, -, @). */
function texto(valor: string | undefined): string {
  const t = (valor ?? "").trim();
  return /^'[=+\-@]/.test(t) ? t.slice(1) : t;
}

/** Mês das colunas "Ano" e "Mês", ou só de "Mês" ("2025-09", "09/2025"). */
function lerMes(ano: string, mes: string): string | null {
  if (ano) {
    if (!/^\d{4}$/.test(ano) || !/^\d{1,2}$/.test(mes)) return null;
    const m = `${ano}-${mes.padStart(2, "0")}`;
    return mesValido(m) ? m : null;
  }
  let r = /^(\d{4})-(\d{1,2})$/.exec(mes);
  if (r) return mesValido(`${r[1]}-${r[2].padStart(2, "0")}`) ? `${r[1]}-${r[2].padStart(2, "0")}` : null;
  r = /^(\d{1,2})\/(\d{4})$/.exec(mes);
  if (r) return mesValido(`${r[2]}-${r[1].padStart(2, "0")}`) ? `${r[2]}-${r[1].padStart(2, "0")}` : null;
  return null;
}

export function lerCsv(conteudo: string, mesLimite: string): Leitura {
  const limpo = conteudo.replace(/^﻿/, "");
  const linhas = separar(limpo, detectarSeparador(limpo));
  if (linhas.length < 2) return { ok: false, erros: ["O arquivo não tem linhas de registros."] };

  const indice = new Map<Coluna, number>();
  linhas[0].forEach((titulo, i) => {
    const coluna = COLUNAS[chaveNome(titulo)];
    if (coluna && !indice.has(coluna)) indice.set(coluna, i);
  });
  const faltando = (["nome", "mes", "tipo"] as const).filter((c) => !indice.has(c));
  if (faltando.length > 0) {
    const nomes = { nome: "Nome", mes: "Mês", tipo: "Tipo de serviço" };
    return {
      ok: false,
      erros: [`Colunas obrigatórias ausentes: ${faltando.map((c) => nomes[c]).join(", ")}. Use o modelo.`],
    };
  }

  const erros: string[] = [];
  const ajustes = novosAjustes();
  const pessoas = new Map<string, PessoaImportada & { meses: Set<string>; mesesObs: Set<string> }>();

  for (let n = 1; n < linhas.length && erros.length < MAX_ERROS; n++) {
    const linha = linhas[n];
    const valor = (c: Coluna) => {
      const i = indice.get(c);
      return i === undefined ? "" : texto(linha[i]);
    };
    const rotulo = `Linha ${n + 1}`;

    const nome = valor("nome");
    if (!nome) {
      erros.push(`${rotulo}: sem nome.`);
      continue;
    }
    const mes = lerMes(valor("ano"), valor("mes"));
    if (!mes) {
      erros.push(`${rotulo}: ano ou mês inválido.`);
      continue;
    }

    const id = valor("id");
    const chave = UUID.test(id) ? id.toLowerCase() : chaveNome(nome);
    let pessoa = pessoas.get(chave);
    if (!pessoa) {
      pessoa = {
        id_origem: UUID.test(id) ? id.toLowerCase() : null,
        nome,
        cadastro: null,
        relatorios: [],
        observacoes: [],
        meses: new Set(),
        mesesObs: new Set(),
      };
      pessoas.set(chave, pessoa);
    }

    const tipoTexto = valor("tipo");
    const obsSecretario = valor("obsSecretario");
    if (tipoTexto) {
      const tipo = TIPOS_POR_TEXTO.get(chaveNome(tipoTexto.replace(/_/g, " ")));
      if (!tipo) {
        erros.push(`${rotulo}: tipo de serviço "${tipoTexto}" não reconhecido.`);
        continue;
      }
      const participouTexto = chaveNome(valor("participou"));
      if (!SIM.has(participouTexto) && !NAO.has(participouTexto)) {
        erros.push(`${rotulo}: "Participou" deve ser Sim ou Não.`);
        continue;
      }
      const resultado = normalizarRelatorio(
        {
          mes,
          tipo,
          horas: valor("horas"),
          abono: valor("abono"),
          estudos: valor("estudos"),
          participou: SIM.has(participouTexto),
          observacoes: valor("obsPublicador"),
        },
        mesLimite,
        ajustes,
      );
      if (typeof resultado === "string") {
        erros.push(`${rotulo}: ${resultado}.`);
        continue;
      }
      if (pessoa.meses.has(mes)) {
        erros.push(`${rotulo}: ${nome} já tem o mês ${mes} em outra linha.`);
        continue;
      }
      pessoa.meses.add(mes);
      pessoa.relatorios.push(resultado);
    } else if (!obsSecretario) {
      erros.push(`${rotulo}: sem tipo de serviço.`);
      continue;
    }

    if (obsSecretario) {
      if (mes > mesLimite) {
        erros.push(`${rotulo}: mês futuro.`);
        continue;
      }
      if (pessoa.mesesObs.has(mes)) {
        erros.push(`${rotulo}: ${nome} já tem observação do secretário em ${mes} em outra linha.`);
        continue;
      }
      pessoa.mesesObs.add(mes);
      pessoa.observacoes.push({ mes, texto: normalizarObservacao(obsSecretario, ajustes) });
    }
  }

  if (erros.length > 0) return { ok: false, erros };

  return {
    ok: true,
    arquivo: {
      formato: "csv",
      origem: null,
      pessoas: [...pessoas.values()].map((p) => ({
        id_origem: p.id_origem,
        nome: p.nome,
        cadastro: null,
        relatorios: p.relatorios,
        observacoes: p.observacoes,
      })),
      avisos: avisosDosAjustes(ajustes),
    },
  };
}
