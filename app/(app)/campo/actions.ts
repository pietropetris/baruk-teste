"use server";

import { refresh } from "next/cache";
import { semanaValida } from "@/lib/designacoes/semana";
import { mensagemDoBanco } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";
import { FERRAMENTAS, type TipoFerramenta } from "@/lib/tp/tipos";

// Testemunho público (migração 053). Quem pode e a conta de carrinhos, displays e mesas ficam
// no banco (tp_*); aqui só se confere o formato e se traduz o resultado.

export type Resposta = { ok: true; mensagem?: string; aviso?: string } | { ok: false; mensagem: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const falha = (mensagem: string): Resposta => ({ ok: false, mensagem });

async function chamar(nome: string, args: Record<string, unknown>, padrao: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(nome, args);
  if (error) {
    console.error(`Erro em ${nome}:`, error.code, error.message);
    return { erro: mensagemDoBanco(error, padrao), data: null };
  }
  refresh();
  return { erro: null, data };
}

export async function salvarEquipamento(dados: {
  id?: string;
  tipo: string;
  nome: string;
  grupo: number | null;
}): Promise<Resposta> {
  if (!FERRAMENTAS.includes(dados?.tipo as TipoFerramenta)) return falha("Escolha carrinho, display ou mesa.");
  const nome = String(dados.nome ?? "").trim();
  if (nome.length < 1 || nome.length > 40) return falha("Dê um nome ou número (até 40 caracteres).");
  if (dados.id && !UUID.test(dados.id)) return falha("Equipamento inválido.");
  if (dados.grupo !== null && !Number.isInteger(dados.grupo)) return falha("Grupo inválido.");
  const r = await chamar(
    "tp_salvar_equipamento",
    {
      equipamento: dados.id ?? null,
      tipo_novo: dados.tipo,
      nome_novo: nome,
      grupo_novo: dados.grupo,
    },
    "Não foi possível salvar.",
  );
  return r.erro ? falha(r.erro) : { ok: true, mensagem: "Salvo." };
}

export async function excluirEquipamento(id: string): Promise<Resposta> {
  if (!UUID.test(String(id))) return falha("Equipamento inválido.");
  const r = await chamar("tp_excluir_equipamento", { equipamento: id }, "Não foi possível excluir.");
  return r.erro ? falha(r.erro) : { ok: true };
}

export async function definirStatus(
  id: string,
  status: "disponivel" | "manutencao",
  motivo: string,
): Promise<Resposta> {
  if (!UUID.test(String(id)) || !["disponivel", "manutencao"].includes(status)) return falha("Dados inválidos.");
  const r = await chamar(
    "tp_definir_status",
    {
      equipamento: id,
      novo_status: status,
      motivo_novo: String(motivo ?? "").slice(0, 200),
    },
    "Não foi possível mudar o status.",
  );
  if (r.erro) return falha(r.erro);
  const faltas = (r.data as { faltas?: number } | null)?.faltas ?? 0;
  return {
    ok: true,
    aviso:
      faltas > 0
        ? `Atenção: em ${faltas} ${faltas === 1 ? "horário marcado" : "horários marcados"} vai faltar unidade. Revise as designações.`
        : undefined,
  };
}

export async function salvarPonto(dados: {
  id?: string;
  nome: string;
  lon: number;
  lat: number;
  observacoes: string;
  ferramentas: string[];
}): Promise<Resposta> {
  const nome = String(dados?.nome ?? "").trim();
  if (nome.length < 1 || nome.length > 60) return falha("Dê um nome ao ponto (até 60 caracteres).");
  if (!Number.isFinite(dados.lon) || !Number.isFinite(dados.lat)) return falha("Escolha a posição no mapa.");
  if (dados.id && !UUID.test(dados.id)) return falha("Ponto inválido.");
  const ferramentas = Array.isArray(dados.ferramentas) ? [...new Set(dados.ferramentas)] : [];
  if (ferramentas.length === 0 || !ferramentas.every((f) => FERRAMENTAS.includes(f as TipoFerramenta))) {
    return falha("Marque ao menos um tipo de trabalho do ponto: carrinho, display ou mesa.");
  }
  const r = await chamar(
    "tp_salvar_ponto",
    {
      ponto: dados.id ?? null,
      nome_novo: nome,
      lon_novo: dados.lon,
      lat_novo: dados.lat,
      obs_novas: String(dados.observacoes ?? "").slice(0, 300),
      ferramentas_novas: ferramentas,
    },
    "Não foi possível salvar o ponto.",
  );
  return r.erro ? falha(r.erro) : { ok: true, mensagem: "Ponto salvo." };
}

export async function excluirPonto(id: string): Promise<Resposta> {
  if (!UUID.test(String(id))) return falha("Ponto inválido.");
  const r = await chamar("tp_excluir_ponto", { ponto: id }, "Não foi possível excluir o ponto.");
  return r.erro ? falha(r.erro) : { ok: true };
}

export type TurnoEnviado = {
  id?: string;
  ponto: string;
  /** Equipamentos do horário (um por tipo). */
  itens: { tipo: string; quantidade: number }[];
  /** Ocasião do horário avulso (campanha, evento…). */
  ocasiao?: string | null;
  fixo: boolean;
  data: string | null;
  dia: number | null;
  inicio: string;
  fim: string;
  desde: string | null;
  ate: string | null;
  saida: number | null;
  semanaSaida: string | null;
  pessoas: string[];
};

export async function salvarTurno(t: TurnoEnviado): Promise<Resposta> {
  if (!UUID.test(String(t?.ponto))) return falha("Escolha o ponto de testemunho público.");
  const itens = Array.isArray(t?.itens)
    ? t.itens
        .filter(
          (i) => FERRAMENTAS.includes(i?.tipo as TipoFerramenta) && Number.isInteger(i?.quantidade) && i.quantidade > 0,
        )
        .map((i) => ({ tipo: i.tipo, quantidade: Math.min(i.quantidade, 20) }))
    : [];
  if (itens.length === 0 || new Set(itens.map((i) => i.tipo)).size !== itens.length)
    return falha("Escolha ao menos um equipamento.");
  if (!HORA.test(String(t.inicio)) || !HORA.test(String(t.fim))) return falha("Informe o início e o término.");
  if (t.id && !UUID.test(t.id)) return falha("Horário inválido.");
  if (t.fixo && (!Number.isInteger(t.dia) || t.dia! < 1 || t.dia! > 7)) return falha("Escolha o dia da semana.");
  if (!t.fixo && !t.saida && !DATA.test(String(t.data))) return falha("Informe a data.");
  if (t.desde !== null && !DATA.test(String(t.desde))) return falha("Data de início inválida.");
  if (t.ate !== null && !DATA.test(String(t.ate))) return falha("Data final inválida.");
  // Ligado a uma saída: a semana é opcional (sem ela, vale o modelo da saída: fixa toda semana, avulsa na data dela).
  if (t.saida !== null && (!Number.isInteger(t.saida) || (t.semanaSaida !== null && !semanaValida(t.semanaSaida)))) {
    return falha("Saída de campo inválida.");
  }
  if (!Array.isArray(t.pessoas) || t.pessoas.length > 2 || !t.pessoas.every((p) => UUID.test(String(p)))) {
    return falha("Escolha até duas pessoas.");
  }
  const r = await chamar(
    "tp_salvar_turno",
    {
      turno: t.id ?? null,
      ponto: t.ponto,
      itens_novos: itens,
      eh_fixo: t.fixo,
      data_turno: t.fixo ? null : t.data,
      dia: t.fixo ? t.dia : null,
      hora_ini: t.inicio,
      hora_fim: t.fim,
      desde: t.fixo ? t.desde : null,
      ate: t.fixo ? t.ate : null,
      saida: t.saida,
      semana_saida: t.saida ? t.semanaSaida : null,
      // (em saída fixa o banco usa o dia da própria saída)
      ocasiao_nova: typeof t.ocasiao === "string" ? t.ocasiao.trim().slice(0, 80) : null,
      pessoas: t.pessoas,
    },
    "Não foi possível salvar o horário.",
  );
  if (r.erro) return falha(r.erro);
  const res = r.data as {
    itens: { tipo: string; quantidade: number }[];
    ajustes: number;
  } | null;
  const avisos: string[] = [];
  if (res && itens.some((i) => (res.itens.find((x) => x.tipo === i.tipo)?.quantidade ?? 0) < i.quantidade)) {
    avisos.push("Só havia menos unidades disponíveis para esse horário; usamos as que sobravam.");
  }
  if (res && res.ajustes > 0)
    avisos.push("Tiramos unidades extras de outros horários que coincidem, para não faltar para ninguém.");
  return {
    ok: true,
    mensagem: "Horário salvo.",
    aviso: avisos.join(" ") || undefined,
  };
}

export async function excluirTurno(id: string): Promise<Resposta> {
  if (!UUID.test(String(id))) return falha("Horário inválido.");
  const r = await chamar("tp_excluir_turno", { turno: id }, "Não foi possível excluir o horário.");
  return r.erro ? falha(r.erro) : { ok: true };
}
