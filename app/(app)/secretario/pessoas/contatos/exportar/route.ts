import type { NextRequest } from "next/server";
import { carregarListaContatos } from "@/lib/contatos/dados";
import { gerarCsvContatos, gerarDocxContatos, gerarPdfContatos } from "@/lib/contatos/exportar";
import { formatarData } from "@/lib/mes";
import { secretarioDaAcao } from "@/lib/permissoes";

// Exporta a lista de contatos (só o secretário):
//   ?formato=pdf | csv | docx
//   &pessoas=todas            → todas as pessoas ativas
//   &pessoas=<id>,<id>,…      → as pessoas escolhidas
//   &emergencia=1             → inclui os contatos de emergência

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TIPOS = {
  pdf: "application/pdf",
  csv: "text/csv; charset=utf-8",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const;
type Formato = keyof typeof TIPOS;

function erro(status: number, mensagem: string) {
  return new Response(mensagem, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

export async function GET(request: NextRequest) {
  const ctx = await secretarioDaAcao();
  if (!ctx) return erro(403, "Apenas o secretário pode exportar a lista de contatos.");
  const { supabase, pessoa: secretario } = ctx;

  const params = request.nextUrl.searchParams;
  const formato = params.get("formato") as Formato;
  if (!(formato in TIPOS)) return erro(400, "Formato inválido.");
  const comEmergencia = params.get("emergencia") === "1";

  const pessoasParam = params.get("pessoas") ?? "";
  const ids = pessoasParam === "todas" ? undefined : pessoasParam.split(",").filter(Boolean);
  if (ids && (ids.length === 0 || ids.some((id) => !UUID.test(id)))) {
    return erro(400, "Escolha ao menos uma pessoa.");
  }

  const { data: congregacao } = await supabase
    .from("congregacoes")
    .select("nome")
    .eq("id", secretario.congregacao_id)
    .maybeSingle<{ nome: string }>();
  const nomeCongregacao = congregacao?.nome ?? "Congregação";

  const pessoas = await carregarListaContatos(
    supabase,
    { id: secretario.congregacao_id, nome: congregacao?.nome ?? null },
    ids,
  );
  if (pessoas.length === 0) return erro(404, "Nenhuma pessoa encontrada.");

  const cabecalho = {
    congregacao: nomeCongregacao,
    data: formatarData(new Date().toISOString()),
  };
  const conteudo =
    formato === "pdf"
      ? await gerarPdfContatos(pessoas, comEmergencia, cabecalho)
      : formato === "docx"
        ? gerarDocxContatos(pessoas, comEmergencia, cabecalho)
        : gerarCsvContatos(pessoas, comEmergencia);

  const nomeArquivo = `Contatos - ${nomeCongregacao}.${formato}`;
  const ascii = nomeArquivo
    .normalize("NFD")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/"/g, "");

  return new Response(conteudo, {
    headers: {
      "Content-Type": TIPOS[formato],
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nomeArquivo)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
