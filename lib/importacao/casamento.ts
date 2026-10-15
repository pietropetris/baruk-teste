import { paraData } from "@/lib/mes";
import { chaveNome, type ArquivoImportado, type PessoaImportada } from "./tipos";

// Liga cada pessoa do arquivo a uma pessoa da congregação (ou a um cadastro
// novo) e monta os dados da RPC importar_registros.

export type PessoaExistente = {
  id: string;
  nome: string;
  data_nascimento: string | null;
  ativo: boolean;
};

/** Como o destino foi sugerido: mesmo id (mesma instalação), nome e nascimento, ou só nome. */
export type Motivo = "id" | "nome_nascimento" | "nome";

export type Sugestao = { pessoa_id: string | null; motivo: Motivo | null };

export function sugerirDestinos(pessoas: PessoaImportada[], existentes: PessoaExistente[]): Sugestao[] {
  const usadas = new Set<string>();
  const porId = new Map(existentes.map((e) => [e.id, e]));
  const porNome = Map.groupBy(existentes, (e) => chaveNome(e.nome));

  // Primeiro os ids (casamento exato), depois os nomes.
  const sugestoes: Sugestao[] = pessoas.map((p) => {
    const e = p.id_origem ? porId.get(p.id_origem) : undefined;
    if (!e) return { pessoa_id: null, motivo: null };
    usadas.add(e.id);
    return { pessoa_id: e.id, motivo: "id" };
  });

  pessoas.forEach((p, i) => {
    if (sugestoes[i].pessoa_id) return;
    const nascimento = p.cadastro?.data_nascimento ?? null;
    const candidatas = (porNome.get(chaveNome(p.nome)) ?? []).filter((e) => !usadas.has(e.id));
    const mesma = nascimento ? candidatas.find((e) => e.data_nascimento === nascimento) : undefined;
    // Nascimentos diferentes indicam outra pessoa com o mesmo nome.
    const compativel = mesma ?? candidatas.find((e) => !nascimento || !e.data_nascimento);
    if (compativel) {
      usadas.add(compativel.id);
      sugestoes[i] = { pessoa_id: compativel.id, motivo: mesma ? "nome_nascimento" : "nome" };
    }
  });

  return sugestoes;
}

/** Dados para a RPC importar_registros (ver migração 014). */
export function montarDadosImportacao(
  arquivo: ArquivoImportado,
  destinos: (string | null)[],
  sobrescrever: boolean,
  nomeArquivo: string,
) {
  return {
    formato: arquivo.formato,
    arquivo: nomeArquivo,
    origem: arquivo.origem,
    sobrescrever,
    pessoas: arquivo.pessoas.map((p, i) => ({
      pessoa_id: destinos[i],
      nome: p.nome,
      cadastro: p.cadastro ?? {},
      relatorios: p.relatorios.map((r) => ({ ...r, mes: paraData(r.mes) })),
      observacoes: p.observacoes.map((o) => ({ ...o, mes: paraData(o.mes) })),
    })),
  };
}
