import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { lerConfigEmail, configPush } from "./config";
import { criarEntrega, type Contagem } from "./entrega";
import type { Aviso } from "./envio";
import { relogio } from "./funcoes";

// Lembretes de manutenção do Salão (migração 039) para o Contato de
// Manutenção, na mesma rota de hora em hora:
//  - antes de tudo, traz para cada congregação com contato as manutenções
//    nascidas dos congressos (gerar_manutencao_congresso: pós-congresso e 6
//    meses depois);
//  - avisa a partir das 9h (Brasília), em até três momentos por manutenção
//    ainda não concluída: no dia do lembrete, no vencimento e, 7 dias depois,
//    como atrasada. Se mais de um momento já passou, só o mais recente sai.
// Quem está em silêncio recebe depois (entrega.ts). notificacoes_enviadas
// (tipo "manutencao", referência "<id>@<momento>") impede repetição.

const HORA_AVISO = 9;
const MOMENTOS = ["atraso", "vencimento", "lembrete"] as const; // do mais recente ao mais antigo
type Momento = (typeof MOMENTOS)[number];

type Linha = {
  id: string;
  congregacao_id: number;
  objeto: string;
  servico: string;
  vencimento: string;
  lembrar_em: string;
};

const dataCurta = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");

const somarDias = (iso: string, dias: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);

export async function enviarManutencao(instante: Date, origem: string): Promise<Contagem> {
  const resultado: Contagem = { avisos: 0, push: 0, email: 0, falhas: 0, inscricoesExpiradas: 0 };
  const admin = createAdminClient();
  const agora = relogio(instante);
  const hoje = new Date(agora).toISOString().slice(0, 10);
  const hora = new Date(agora).getUTCHours();

  // Contatos de manutenção (um por congregação) com login.
  const { data: contatos, error: erroContatos } = await admin
    .from("servos_designados")
    .select("congregacao_id, pessoa_id, pessoas!inner(id, usuario_id, ativo)")
    .eq("funcao", "contato_manutencao");
  if (erroContatos) throw new Error(`Erro ao carregar os contatos de manutenção: ${erroContatos.message}`);
  const lista = (contatos ?? []).flatMap((c) => {
    const p = (Array.isArray(c.pessoas) ? c.pessoas[0] : c.pessoas) as
      | { id: string; usuario_id: string | null; ativo: boolean }
      | undefined;
    return p?.ativo ? [{ congregacao_id: c.congregacao_id as number, id: p.id, usuario_id: p.usuario_id }] : [];
  });
  if (lista.length === 0) return resultado;

  // As manutenções dos congressos existem mesmo sem canal de notificação.
  for (const c of lista) {
    const { error } = await admin.rpc("gerar_manutencao_congresso", { congregacao: c.congregacao_id });
    if (error) console.error("[notificações] Erro ao gerar a manutenção dos congressos:", error.message);
  }

  const push = configPush();
  const email = await lerConfigEmail();
  if ((!push && !email) || hora < HORA_AVISO) return resultado;

  const ids = lista.map((c) => c.id);
  const [linhasRes, inscricoesRes, preferenciasRes, enviadasRes] = await Promise.all([
    admin
      .from("manutencao_lembretes")
      .select("id, congregacao_id, objeto, servico, vencimento, lembrar_em")
      .is("concluido_em", null)
      .lte("lembrar_em", hoje)
      .in("congregacao_id", lista.map((c) => c.congregacao_id))
      .overrideTypes<Linha[], { merge: false }>(),
    admin.from("push_inscricoes").select("id, pessoa_id, endpoint, p256dh, auth").in("pessoa_id", ids),
    admin.from("notificacoes_preferencias").select("pessoa_id, email").in("pessoa_id", ids),
    admin
      .from("notificacoes_enviadas")
      .select("pessoa_id, tipo, referencia, canal")
      .eq("tipo", "manutencao")
      .in("pessoa_id", ids),
  ]);
  for (const r of [linhasRes, inscricoesRes, preferenciasRes, enviadasRes]) {
    if (r.error) throw new Error(`Erro ao carregar a manutenção: ${r.error.message}`);
  }

  const querEmail = new Set((preferenciasRes.data ?? []).filter((p) => p.email).map((p) => p.pessoa_id as string));
  const comAparelho = new Set((inscricoesRes.data ?? []).map((i) => i.pessoa_id as string));
  const jaEnviadas = new Set(
    (enviadasRes.data ?? []).map((e) => `${e.pessoa_id}|${e.tipo}|${e.referencia}|${e.canal}`),
  );
  const entrega = criarEntrega({
    admin,
    push,
    email,
    origem,
    inscricoes: inscricoesRes.data ?? [],
    querEmail: (id) => querEmail.has(id),
    jaEnviadas,
    contagem: resultado,
  });

  try {
    for (const c of lista) {
      const recebe = Boolean(push && comAparelho.has(c.id)) || Boolean(email && querEmail.has(c.id));
      if (!recebe) continue;
      for (const m of (linhasRes.data ?? []).filter((l) => l.congregacao_id === c.congregacao_id)) {
        const devidos: Record<Momento, boolean> = {
          lembrete: m.lembrar_em <= hoje,
          vencimento: m.vencimento <= hoje,
          atraso: somarDias(m.vencimento, 7) <= hoje,
        };
        const enviado = (momento: Momento) =>
          ["push", "email"].some((canal) => jaEnviadas.has(`${c.id}|manutencao|${m.id}@${momento}|${canal}`));
        // O mais recente que já passou; se ele (ou um mais recente) já saiu, nada.
        const momento = MOMENTOS.find((x) => devidos[x]);
        if (!momento || MOMENTOS.slice(0, MOMENTOS.indexOf(momento) + 1).some(enviado)) continue;

        const texto =
          momento === "lembrete"
            ? `${m.servico}. Vence em ${dataCurta(m.vencimento)}.`
            : momento === "vencimento"
              ? `Vence hoje: ${m.servico}.`
              : `Atrasada desde ${dataCurta(m.vencimento)}: ${m.servico}.`;
        const aviso: Aviso = {
          titulo: `Manutenção: ${m.objeto}`,
          texto,
          caminho: "/lembretes/manutencao",
          marca: `baruk-manutencao-${m.id}`,
        };
        await entrega.avisar(c, "manutencao", `${m.id}@${momento}`, aviso);
      }
    }
  } finally {
    entrega.fechar();
  }
  return resultado;
}
