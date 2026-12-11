import type { NextRequest } from "next/server";
import type { Assistencia } from "@/lib/assistencia";
import { anoDeServico, mesAtual, paraData, rotuloAnoDeServico } from "@/lib/mes";
import { secretarioDaAcao } from "@/lib/permissoes";
import { gerarS88 } from "@/lib/s88/gerar";
import { lerModelo } from "../modelo";

// Exporta o S-88 (assistência às reuniões) em PDF: ?ano=2026 (início do ano
// de serviço). A folha tem dois anos: o anterior (se tiver lançamentos) e o
// escolhido; sem lançamentos no anterior, o escolhido vai na 1ª coluna.

function erro(status: number, mensagem: string) {
  return new Response(mensagem, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

export async function GET(request: NextRequest) {
  const ctx = await secretarioDaAcao();
  if (!ctx) return erro(403, "Apenas o secretário pode exportar o S-88.");
  const { supabase, pessoa } = ctx;

  const ano = Number(request.nextUrl.searchParams.get("ano"));
  if (!Number.isInteger(ano) || ano < 2000 || ano > anoDeServico(mesAtual())) return erro(400, "Ano inválido.");

  const modelo = await lerModelo(supabase, pessoa.congregacao_id);
  if (!modelo) return erro(404, "Envie antes o modelo do S-88 (PDF) na aba Reuniões.");

  const { data, error } = await supabase
    .from("assistencias")
    .select("mes, reuniao, semana, assistencia, nota")
    .eq("congregacao_id", pessoa.congregacao_id)
    .gte("mes", paraData(`${ano - 1}-09`))
    .lte("mes", paraData(`${ano + 1}-08`))
    .overrideTypes<Assistencia[], { merge: false }>();
  if (error) return erro(500, "Não foi possível carregar a assistência.");
  const lista = (data ?? []).map((a) => ({ ...a, mes: a.mes.slice(0, 7) }));

  const anteriorTemDados = lista.some((a) => a.mes < `${ano}-09`);
  const pdf = await gerarS88(modelo, lista, anteriorTemDados ? [ano - 1, ano] : [ano, null]);

  const nome = `S-88 ${rotuloAnoDeServico(ano).replace("–", "-")}.pdf`;
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${nome}"; filename*=UTF-8''${encodeURIComponent(nome)}`,
      "Cache-Control": "no-store",
    },
  });
}
