import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { deslocarMes, diaAtual, horaAtual, mesAtual, mesValido } from "@/lib/mes";
import { segredoNotificacoes } from "@/lib/notificacoes/config";
import { enviarAgenda } from "@/lib/notificacoes/agenda";
import { enviarLembretes } from "@/lib/notificacoes/lembretes";
import { enviarLembretesFuncoes } from "@/lib/notificacoes/lembretes-funcoes";
import { enviarManutencao } from "@/lib/notificacoes/manutencao";

// Rota chamada pelo pg_cron de hora em hora (migrações 017 e 018,
// agendar_notificacoes). Protegida por NOTIFICACOES_SEGREDO (cabeçalho
// "Authorization: Bearer <segredo>"); fica fora do login (proxy).
//   ?dia=1 ou ?dia=5   simula o dia do mês (testes; exige o mesmo segredo)
//   ?hora=22           simula a hora (22 = todos que escolheram até as 22h)
//   ?referencia=AAAA-MM  simula o mês do relatório (padrão: o mês que fechou)
//   ?agora=AAAA-MM-DDTHH  simula a hora de Brasília dos lembretes das funções
//                         (migrações 022 e 023; os do relatório seguem ?dia e ?hora)
//                         e dos eventos e designações (migração 036)

function autorizado(request: NextRequest, segredo: string): boolean {
  const recebido = Buffer.from(request.headers.get("authorization") ?? "");
  const esperado = Buffer.from(`Bearer ${segredo}`);
  return recebido.length === esperado.length && timingSafeEqual(recebido, esperado);
}

export async function POST(request: NextRequest) {
  const segredo = segredoNotificacoes();
  if (!segredo) return Response.json({ erro: "Notificações não configuradas." }, { status: 503 });
  if (!autorizado(request, segredo)) return Response.json({ erro: "Não autorizado." }, { status: 401 });

  const simulado = Number(request.nextUrl.searchParams.get("dia"));
  const dia = Number.isInteger(simulado) && simulado >= 1 && simulado <= 31 ? simulado : diaAtual();
  const horaSimulada = Number(request.nextUrl.searchParams.get("hora") ?? "x");
  const hora = Number.isInteger(horaSimulada) && horaSimulada >= 0 && horaSimulada <= 23 ? horaSimulada : horaAtual();

  try {
    const referencia = request.nextUrl.searchParams.get("referencia");
    const atual = mesValido(referencia) ? deslocarMes(referencia, 1) : mesAtual();
    const resultado = await enviarLembretes(dia, hora, atual, request.nextUrl.origin);
    const agora = request.nextUrl.searchParams.get("agora");
    const simulada = agora && /^\d{4}-\d{2}-\d{2}T\d{2}$/.test(agora) ? new Date(`${agora}:00:00-03:00`) : null;
    const instante = simulada && !Number.isNaN(simulada.getTime()) ? simulada : new Date();
    const funcoes = await enviarLembretesFuncoes(instante, request.nextUrl.origin);
    // Eventos da congregação e resumo das designações (migração 036).
    const agenda = await enviarAgenda(instante, request.nextUrl.origin);
    // Lembretes de manutenção do Contato de Manutenção (migração 039).
    const manutencao = await enviarManutencao(instante, request.nextUrl.origin);
    return Response.json({ ...resultado, funcoes, agenda, manutencao });
  } catch (e) {
    console.error("[notificações] Erro no envio:", e);
    return Response.json({ erro: "Falha ao enviar as notificações." }, { status: 500 });
  }
}
