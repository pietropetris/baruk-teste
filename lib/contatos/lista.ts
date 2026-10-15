import type { Contato } from "@/lib/types";

// Lista de contatos (aba Pessoas da Congregação): formatação comum à tela, à
// cópia e às exportações (PDF, planilha e Word).

export type PessoaContato = {
  id: string;
  nome: string;
  grupo: string | null;
  contato: Contato | null;
};

/** Colunas lidas de `contatos` pela lista e pelas exportações. */
export const SELECT_CONTATO =
  "telefone, cep, logradouro, numero, complemento, bairro, cidade, uf, endereco_atualizado_em, emergencia_nome, emergencia_telefone, emergencia_parentesco, emergencia_testemunha";

/** Endereço em até duas linhas: "Rua X, 100 – Apto 2" e "Centro – Cidade/UF – CEP". */
export function linhasEndereco(c: Contato | null): string[] {
  if (!c) return [];
  const rua = [c.logradouro, c.numero].filter(Boolean).join(", ");
  const linha1 = [rua, c.complemento].filter(Boolean).join(" – ");
  const cidade = [c.cidade, c.uf].filter(Boolean).join("/");
  const linha2 = [c.bairro, cidade, c.cep].filter(Boolean).join(" – ");
  return [linha1, linha2].filter(Boolean);
}

export function temEmergencia(c: Contato | null): c is Contato & { emergencia_nome: string } {
  return Boolean(c?.emergencia_nome);
}

/** "Fulano (Cônjuge) – (47) 99999-9999 – Testemunha de Jeová" */
export function linhaEmergencia(c: Contato & { emergencia_nome: string }): string {
  const nome = c.emergencia_parentesco ? `${c.emergencia_nome} (${c.emergencia_parentesco})` : c.emergencia_nome;
  return [nome, c.emergencia_telefone, c.emergencia_testemunha ? "Testemunha de Jeová" : null]
    .filter(Boolean)
    .join(" – ");
}

/** Linhas de uma pessoa (sem o nome), na ordem da tela e das exportações. */
export function linhasPessoa(p: PessoaContato, comEmergencia: boolean): string[] {
  const c = p.contato;
  const linhas: string[] = [];
  if (c?.telefone) linhas.push(`Tel.: ${c.telefone}`);
  linhas.push(...linhasEndereco(c));
  if (comEmergencia && temEmergencia(c)) linhas.push(`Emergência: ${linhaEmergencia(c)}`);
  return linhas;
}

/** Texto copiado: nome e contatos, uma informação por linha. */
export function textoPessoa(p: PessoaContato, comEmergencia: boolean): string {
  const linhas = linhasPessoa(p, comEmergencia);
  return [p.nome, ...(linhas.length > 0 ? linhas : ["Sem contatos cadastrados"])].join("\n");
}
