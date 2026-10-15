import type { NextRequest } from "next/server";
import { anoDeServico, mesAtual, paraData } from "@/lib/mes";
import { secretarioDaAcao } from "@/lib/permissoes";
import { gerarS21, type PaginaS21, type RelatorioS21 } from "@/lib/s21/gerar";
import { servicoIntegral, type DadosS21, type Designacao } from "@/lib/types";

// Exporta o Registro de Publicador (S-21) em PDF: uma página por pessoa e ano
// de serviço, num único arquivo.
//   ?pessoas=todas            → todas as pessoas ativas da congregação
//   ?pessoas=<id>,<id>,…      → as pessoas escolhidas (inclui desativadas)
//   &de=2024&ate=2026         → anos de serviço (início; 2026 = set/2026–ago/2027)

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Limite de páginas por arquivo (evita gerações muito longas). */
const MAX_PAGINAS = 600;

type PessoaBanco = DadosS21 & {
  id: string;
  nome: string;
  designacao: Designacao;
  pioneiro_regular: boolean;
  pioneiro_especial: boolean;
  missionario_campo: boolean;
};

function erro(status: number, mensagem: string) {
  return new Response(mensagem, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

export async function GET(request: NextRequest) {
  const ctx = await secretarioDaAcao();
  if (!ctx) return erro(403, "Apenas o secretário pode exportar registros.");
  const { supabase, pessoa: secretario } = ctx;

  const params = request.nextUrl.searchParams;
  const anoAtual = anoDeServico(mesAtual());
  const de = Number(params.get("de"));
  const ate = Number(params.get("ate"));
  if (!Number.isInteger(de) || !Number.isInteger(ate) || de < 1990 || de > ate || ate > anoAtual) {
    return erro(400, "Período inválido.");
  }

  const pessoasParam = params.get("pessoas") ?? "";
  const todas = pessoasParam === "todas";
  const ids = todas ? [] : pessoasParam.split(",").filter(Boolean);
  if (!todas && (ids.length === 0 || ids.some((id) => !UUID.test(id)))) {
    return erro(400, "Escolha ao menos uma pessoa.");
  }

  let consulta = supabase
    .from("pessoas")
    .select(
      "id, nome, designacao, pioneiro_regular, pioneiro_especial, missionario_campo, sexo, esperanca, data_nascimento, data_batismo",
    )
    .eq("congregacao_id", secretario.congregacao_id)
    .order("nome");
  consulta = todas ? consulta.eq("ativo", true) : consulta.in("id", ids);
  const { data: pessoas, error: erroPessoas } = await consulta.overrideTypes<PessoaBanco[], { merge: false }>();
  if (erroPessoas) return erro(500, "Não foi possível carregar as pessoas.");
  if (!pessoas || pessoas.length === 0) return erro(404, "Nenhuma pessoa encontrada.");

  const anos = Array.from({ length: ate - de + 1 }, (_, i) => de + i);
  if (pessoas.length * anos.length > MAX_PAGINAS) {
    return erro(400, `O arquivo teria mais de ${MAX_PAGINAS} páginas. Reduza o período ou as pessoas.`);
  }

  const inicio = paraData(`${de}-09`);
  const fim = paraData(`${ate + 1}-08`);
  const idsPessoas = pessoas.map((p) => p.id);

  const [relatoriosRes, observacoesRes] = await Promise.all([
    supabase
      .from("relatorios")
      .select("publicador_id, mes, tipo_servico, horas, horas_abono, estudos, participou_ministerio")
      .in("publicador_id", idsPessoas)
      .gte("mes", inicio)
      .lte("mes", fim)
      .overrideTypes<(RelatorioS21 & { publicador_id: string })[], { merge: false }>(),
    supabase
      .from("observacoes_registro")
      .select("publicador_id, mes, texto")
      .in("publicador_id", idsPessoas)
      .gte("mes", inicio)
      .lte("mes", fim)
      .overrideTypes<{ publicador_id: string; mes: string; texto: string }[], { merge: false }>(),
  ]);
  if (relatoriosRes.error || observacoesRes.error) {
    return erro(500, "Não foi possível carregar os relatórios.");
  }

  const relatoriosPor = Map.groupBy(relatoriosRes.data ?? [], (r) => r.publicador_id);
  const observacoesPor = Map.groupBy(observacoesRes.data ?? [], (o) => o.publicador_id);

  const paginas: PaginaS21[] = pessoas.flatMap((p) =>
    anos.map((ano) => ({
      pessoa: { ...p, servicoIntegral: servicoIntegral(p) },
      ano,
      relatorios: (relatoriosPor.get(p.id) ?? []).filter((r) => anoDeServico(r.mes.slice(0, 7)) === ano),
      observacoes: new Map(
        (observacoesPor.get(p.id) ?? [])
          .filter((o) => anoDeServico(o.mes.slice(0, 7)) === ano)
          .map((o) => [o.mes.slice(0, 7), o.texto]),
      ),
    })),
  );

  const pdf = await gerarS21(paginas);

  const periodo = de === ate ? `${de}-${de + 1}` : `${de}-${ate + 1}`;
  let quem = pessoas[0].nome;
  if (pessoas.length > 1) {
    const { data: congregacao } = await supabase
      .from("congregacoes")
      .select("nome")
      .eq("id", secretario.congregacao_id)
      .maybeSingle<{ nome: string }>();
    quem = congregacao?.nome ?? "Congregação";
  }
  const nomeArquivo = `S-21 - ${quem} - ${periodo}.pdf`;
  const ascii = nomeArquivo.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/"/g, "");

  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nomeArquivo)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
