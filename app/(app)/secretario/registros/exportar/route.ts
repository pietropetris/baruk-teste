import type { NextRequest } from "next/server";
import { carregarDadosExportacao, type Selecao } from "@/lib/exportacao/dados";
import { gerarCsv } from "@/lib/exportacao/csv";
import { gerarJson } from "@/lib/exportacao/json";
import { anoDeServico, mesAtual } from "@/lib/mes";
import { secretarioDaAcao } from "@/lib/permissoes";
import { gerarS21, type PaginaS21 } from "@/lib/s21/gerar";
import { servicoIntegral } from "@/lib/types";

// Exporta os Registros de Publicador:
//   ?formato=pdf              → S-21 em PDF, uma página por pessoa e ano de serviço (padrão)
//   ?formato=csv              → planilha (Excel), uma linha por pessoa e mês
//   ?formato=json             → migração para outra instalação do Baruk
//   &pessoas=todas            → todas as pessoas ativas da congregação
//   &pessoas=<id>,<id>,…      → as pessoas escolhidas (inclui desativadas)
//   &de=2024&ate=2026         → anos de serviço (início; 2026 = set/2026–ago/2027)

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Limite de páginas do PDF (evita gerações muito longas). */
const MAX_PAGINAS = 600;

const FORMATOS = {
  pdf: "application/pdf",
  csv: "text/csv; charset=utf-8",
  json: "application/json; charset=utf-8",
} as const;
type Formato = keyof typeof FORMATOS;

function erro(status: number, mensagem: string) {
  return new Response(mensagem, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

export async function GET(request: NextRequest) {
  const ctx = await secretarioDaAcao();
  if (!ctx) return erro(403, "Apenas o secretário pode exportar registros.");
  const { supabase, pessoa: secretario } = ctx;

  const params = request.nextUrl.searchParams;
  const formato = (params.get("formato") ?? "pdf") as Formato;
  if (!(formato in FORMATOS)) return erro(400, "Formato inválido.");

  const anoAtual = anoDeServico(mesAtual());
  const de = Number(params.get("de"));
  const ate = Number(params.get("ate"));
  if (!Number.isInteger(de) || !Number.isInteger(ate) || de < 1990 || de > ate || ate > anoAtual) {
    return erro(400, "Período inválido.");
  }

  const pessoasParam = params.get("pessoas") ?? "";
  const selecao: Selecao =
    pessoasParam === "todas" ? { todas: true } : { todas: false, ids: pessoasParam.split(",").filter(Boolean) };
  if (!selecao.todas && (selecao.ids.length === 0 || selecao.ids.some((id) => !UUID.test(id)))) {
    return erro(400, "Escolha ao menos uma pessoa.");
  }

  const anos = Array.from({ length: ate - de + 1 }, (_, i) => de + i);
  const dados = await carregarDadosExportacao(supabase, secretario.congregacao_id, selecao, de, ate);
  if (typeof dados === "string") return erro(dados.startsWith("Nenhuma") ? 404 : 500, dados);
  const { pessoas } = dados;

  let conteudo: Uint8Array<ArrayBuffer> | string;
  if (formato === "pdf") {
    if (pessoas.length * anos.length > MAX_PAGINAS) {
      return erro(400, `O arquivo teria mais de ${MAX_PAGINAS} páginas. Reduza o período ou as pessoas.`);
    }
    const paginas: PaginaS21[] = pessoas.flatMap((p) =>
      anos.map((ano) => ({
        pessoa: { ...p, servicoIntegral: servicoIntegral(p) },
        ano,
        relatorios: p.relatorios.filter((r) => anoDeServico(r.mes) === ano),
        observacoes: new Map([...p.observacoes].filter(([mes]) => anoDeServico(mes) === ano)),
      })),
    );
    conteudo = new Uint8Array(await gerarS21(paginas));
  } else {
    conteudo = formato === "csv" ? gerarCsv(dados) : gerarJson(dados);
  }

  const periodo = de === ate ? `${de}-${de + 1}` : `${de}-${ate + 1}`;
  const quem = pessoas.length === 1 ? pessoas[0].nome : dados.congregacao.nome;
  const titulo = formato === "pdf" ? "S-21" : "Registros";
  const nomeArquivo = `${titulo} - ${quem} - ${periodo}.${formato}`;
  const ascii = nomeArquivo
    .normalize("NFD")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/"/g, "");

  return new Response(conteudo, {
    headers: {
      "Content-Type": FORMATOS[formato],
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nomeArquivo)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
