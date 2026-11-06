import Link from "next/link";
import { Mic2 } from "lucide-react";
import type { Parte, PessoaDesignavel, Reuniao } from "@/lib/designacoes/tipos";

/** Indicadores, som e microfone da reunião (área Indicadores e som), dentro da página da reunião. */
export function ResumoApoio({
  partes,
  pessoas,
  reuniao,
  semana,
}: {
  partes: Parte[];
  pessoas: PessoaDesignavel[];
  reuniao: Reuniao;
  semana: string;
}) {
  const nomes = (tipo: Parte["tipo"]) =>
    partes
      .filter((p) => p.reuniao === reuniao && p.secao === "apoio" && p.tipo === tipo)
      .map((p) => pessoas.find((x) => x.id === p.designado_id)?.nome ?? "—");
  const linhas: [string, string[]][] = [
    ["Indicadores", nomes("indicador")],
    ["Som", nomes("som")],
    ["Microfone volante", nomes("microfone")],
  ];

  return (
    <section className="card p-4 sm:p-5">
      <h2 className="flex items-center justify-between gap-2 text-sm font-semibold">
        <span className="flex items-center gap-2">
          <Mic2 className="size-4 text-primaria-600" />
          Indicadores e som
        </span>
        <Link href={`/designacoes/indicadores?semana=${semana}`} className="text-xs font-medium text-primaria-600 hover:underline">
          Ver área
        </Link>
      </h2>
      <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
        {linhas.map(([rotulo, lista]) => (
          <div key={rotulo}>
            <dt className="text-xs text-slate-500">{rotulo}</dt>
            <dd className={lista.length ? "font-medium text-slate-900" : "text-slate-400"}>
              {lista.length ? lista.join(", ") : "A designar"}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
