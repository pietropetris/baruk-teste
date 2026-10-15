import { servicoIntegral } from "@/lib/types";
import type { DadosExportacao } from "./dados";

// Registros de Publicador em JSON: formato de migração entre instalações do
// Baruk (ex.: quem se muda para outra congregação). Leva o cadastro da pessoa
// (dados do S-21), os relatórios e as observações do secretário. Não leva o que
// é próprio da instalação: login (usuario_id), funções no app nem ids de grupo.
//
// Mudanças incompatíveis no formato exigem incrementar VERSAO; o importador
// deve recusar versões que não conhece.

export const FORMATO = "baruk-registros";
export const VERSAO = 1;

export function gerarJson(dados: DadosExportacao): string {
  const documento = {
    formato: FORMATO,
    versao: VERSAO,
    exportado_em: new Date().toISOString(),
    congregacao: dados.congregacao,
    /** Anos de serviço (início): 2026 = set/2026 a ago/2027. */
    periodo: { de: dados.de, ate: dados.ate },
    pessoas: dados.pessoas.map((p) => ({
      id: p.id,
      nome: p.nome,
      ativo: p.ativo,
      designacao: p.designacao,
      servico_integral: servicoIntegral(p),
      sexo: p.sexo,
      esperanca: p.esperanca,
      data_nascimento: p.data_nascimento,
      data_batismo: p.data_batismo,
      grupo: p.grupo_id === null ? null : (dados.grupos.get(p.grupo_id) ?? null),
      relatorios: p.relatorios.map((r) => ({
        mes: r.mes,
        tipo_servico: r.tipo_servico,
        participou_ministerio: r.participou_ministerio,
        horas: r.horas,
        horas_abono: r.horas_abono,
        estudos: r.estudos,
        observacoes: r.observacoes,
        enviado_em: r.enviado_em,
      })),
      observacoes_secretario: [...p.observacoes]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([mes, texto]) => ({ mes, texto })),
    })),
  };
  return JSON.stringify(documento, null, 2) + "\n";
}
