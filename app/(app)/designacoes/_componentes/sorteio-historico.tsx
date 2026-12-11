import { CircleAlert, CircleCheck, Pencil } from "lucide-react";
import { getBaseDesignacoes } from "@/lib/designacoes/dados";
import { rotuloSemana } from "@/lib/designacoes/semana";

type Linha = {
  id: number;
  pessoa_nome: string;
  decidido_em: string;
  semanas: string[];
  areas: string[];
  conferiu: boolean;
  editado: boolean;
  resultado: "aplicado" | "parcial" | "nao_aplicado";
};

const AREA: Record<string, string> = {
  meio_semana: "meio de semana",
  fim_semana: "fim de semana",
  indicadores: "indicadores e som",
  campo: "campo",
};

const QUANDO = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

/** Últimas decisões sobre prévias de sorteio (migração 047), para auditar e melhorar o processo. */
export async function HistoricoSorteio() {
  const base = await getBaseDesignacoes();
  if (!base) return null;
  const { data, error } = await base.supabase
    .from("aprovacoes_sorteio")
    .select("id, pessoa_nome, decidido_em, semanas, areas, conferiu, editado, resultado")
    .eq("congregacao_id", base.congregacaoId)
    .order("decidido_em", { ascending: false })
    .limit(20)
    .overrideTypes<Linha[], { merge: false }>();
  if (error) {
    console.error("Erro ao carregar o log do sorteio:", error);
    return null;
  }
  return (
    <section className="card space-y-2 p-4 sm:p-5" aria-label="Aprovações do sorteio">
      <h2 className="label">Aprovações recentes</h2>
      {data.length === 0 ? (
        <p className="text-sm text-slate-500">Nenhuma ainda. Cada decisão sobre uma prévia fica registrada aqui.</p>
      ) : (
        <ul className="divide-y divide-slate-200 text-sm">
          {data.map((l) => {
            const primeira = l.semanas[0];
            const ultima = l.semanas[l.semanas.length - 1];
            return (
              <li key={l.id} className="flex items-start gap-2 py-2">
                {l.resultado === "aplicado" ? (
                  <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                ) : l.resultado === "parcial" ? (
                  <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" />
                ) : (
                  <Pencil className="mt-0.5 size-4 shrink-0 text-slate-400" />
                )}
                <div className="min-w-0">
                  <p className="text-slate-900">
                    {l.pessoa_nome}{" "}
                    <span className="text-slate-500">
                      {l.conferiu ? "conferiu e aprovou" : "pediu para editar"}
                      {l.conferiu && l.resultado === "parcial" ? " (parte falhou)" : ""}
                      {l.conferiu && l.resultado === "nao_aplicado" ? " (não foi aplicado)" : ""}
                      {l.editado ? " · editou a prévia" : ""}
                    </span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {QUANDO.format(new Date(l.decidido_em))} · {l.semanas.length}{" "}
                    {l.semanas.length === 1 ? "semana" : "semanas"} ({rotuloSemana(primeira)}
                    {l.semanas.length > 1 ? ` … ${rotuloSemana(ultima)}` : ""}) ·{" "}
                    {l.areas.map((a) => AREA[a] ?? a).join(", ")}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
