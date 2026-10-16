"use client";

import { useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CircleAlert,
  CircleCheck,
  Download,
  FileDown,
  LoaderCircle,
  TriangleAlert,
} from "lucide-react";
import { modeloCsv } from "@/lib/exportacao/csv";
import {
  montarDadosImportacao,
  sugerirDestinos,
  type Motivo,
  type PessoaExistente,
} from "@/lib/importacao/casamento";
import { lerCsv } from "@/lib/importacao/csv";
import { lerJson } from "@/lib/importacao/json";
import type { ArquivoImportado } from "@/lib/importacao/tipos";
import { mesAtual } from "@/lib/mes";
import { createClient } from "@/lib/supabase/client";

/** Tamanho máximo do arquivo (cobre dezenas de anos de uma congregação grande). */
const MAX_BYTES = 10 * 1024 * 1024;

type Resultado = {
  pessoas_novas: number;
  pessoas_existentes: number;
  relatorios_novos: number;
  relatorios_sobrescritos: number;
  relatorios_mantidos: number;
  observacoes_novas: number;
  observacoes_sobrescritas: number;
  observacoes_mantidas: number;
};

/** Meses já registrados no banco, por pessoa de destino. */
type Registrados = Map<string, { relatorios: Set<string>; observacoes: Set<string> }>;

const ROTULO_MOTIVO: Record<Motivo, { texto: string; classe: string }> = {
  id: { texto: "Mesmo cadastro", classe: "bg-emerald-50 text-emerald-700 ring-emerald-600/20" },
  nome_nascimento: {
    texto: "Nome e nascimento",
    classe: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  },
  nome: { texto: "Só o nome — confira", classe: "bg-amber-50 text-amber-800 ring-amber-600/20" },
};

const mesCurto = (mes: string) => `${mes.slice(5, 7)}/${mes.slice(0, 4)}`;

function plural(n: number, um: string, varios: string) {
  return `${n} ${n === 1 ? um : varios}`;
}

/** Mensagem legível para erros da RPC (as do banco escritas por nós vêm em P0001). */
function mensagemErro(error: { code?: string; message: string }): string {
  if (error.code === "P0001") return error.message;
  if (error.code === "42501") return "Você não tem permissão para importar registros.";
  if (error.code === "PGRST202") return "A importação ainda não está disponível no banco (migração 014).";
  if (error.code === "23514") return "Algum dado do arquivo foi recusado pelo banco. Nada foi importado.";
  return "Não foi possível importar. Nada foi gravado.";
}

function baixarModelo() {
  const blob = new Blob([modeloCsv()], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "Modelo de importação - Baruk.csv";
  a.click();
  URL.revokeObjectURL(url);
}

export function Importador({ existentes }: { existentes: PessoaExistente[] }) {
  const router = useRouter();
  const id = useId();
  const [nomeArquivo, setNomeArquivo] = useState("");
  const [arquivo, setArquivo] = useState<ArquivoImportado | null>(null);
  const [erros, setErros] = useState<string[]>([]);
  const [destinos, setDestinos] = useState<(string | null)[]>([]);
  const [motivos, setMotivos] = useState<(Motivo | null)[]>([]);
  const [sobrescrever, setSobrescrever] = useState(false);
  const [registrados, setRegistrados] = useState<Registrados>(new Map());
  const [salvando, setSalvando] = useState(false);
  const [erroImportacao, setErroImportacao] = useState<string | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);

  const ativas = existentes.filter((p) => p.ativo);
  const desativadas = existentes.filter((p) => !p.ativo);

  async function escolherArquivo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // permite escolher o mesmo arquivo de novo
    if (!file) return;
    setResultado(null);
    setErroImportacao(null);
    setArquivo(null);
    setNomeArquivo(file.name);
    if (file.size > MAX_BYTES) {
      setErros(["O arquivo passa de 10 MB."]);
      return;
    }
    const texto = await file.text();
    const json = /\.json$/i.test(file.name) || (!/\.csv$/i.test(file.name) && texto.trimStart().startsWith("{"));
    const leitura = json ? lerJson(texto, mesAtual()) : lerCsv(texto, mesAtual());
    if (!leitura.ok) {
      setErros(leitura.erros);
      return;
    }
    const sugestoes = sugerirDestinos(leitura.arquivo.pessoas, existentes);
    setErros([]);
    setArquivo(leitura.arquivo);
    setDestinos(sugestoes.map((s) => s.pessoa_id));
    setMotivos(sugestoes.map((s) => s.motivo));
    setSobrescrever(false);
  }

  // Meses que as pessoas de destino já têm no banco (conflitos da prévia).
  const idsDestino = useMemo(
    () => [...new Set(destinos.filter((d): d is string => d !== null))].sort(),
    [destinos],
  );
  const chaveIds = idsDestino.join(",");
  useEffect(() => {
    let cancelado = false;
    const ids = chaveIds ? chaveIds.split(",") : [];
    (async () => {
      const mapa: Registrados = new Map(ids.map((i) => [i, { relatorios: new Set(), observacoes: new Set() }]));
      if (ids.length > 0) {
        const supabase = createClient();
        const [rel, obs] = await Promise.all([
          supabase.from("relatorios").select("publicador_id, mes").in("publicador_id", ids),
          supabase.from("observacoes_registro").select("publicador_id, mes").in("publicador_id", ids),
        ]);
        for (const r of (rel.data ?? []) as { publicador_id: string; mes: string }[]) {
          mapa.get(r.publicador_id)?.relatorios.add(r.mes.slice(0, 7));
        }
        for (const o of (obs.data ?? []) as { publicador_id: string; mes: string }[]) {
          mapa.get(o.publicador_id)?.observacoes.add(o.mes.slice(0, 7));
        }
      }
      if (!cancelado) setRegistrados(mapa);
    })();
    return () => {
      cancelado = true;
    };
  }, [chaveIds]);

  const linhas = useMemo(() => {
    if (!arquivo) return [];
    const contagem = new Map<string, number>();
    for (const d of destinos) if (d) contagem.set(d, (contagem.get(d) ?? 0) + 1);
    return arquivo.pessoas.map((p, i) => {
      const destino = destinos[i];
      const reg = destino ? registrados.get(destino) : undefined;
      const meses = p.relatorios.map((r) => r.mes).sort();
      return {
        pessoa: p,
        destino,
        repetido: destino !== null && (contagem.get(destino) ?? 0) > 1,
        periodo: meses.length > 0 ? `${mesCurto(meses[0])} a ${mesCurto(meses.at(-1)!)}` : null,
        // Meses distintos com relatório ou observação já gravados.
        conflitos: new Set([
          ...p.relatorios.filter((r) => reg?.relatorios.has(r.mes)).map((r) => r.mes),
          ...p.observacoes.filter((o) => reg?.observacoes.has(o.mes)).map((o) => o.mes),
        ]).size,
      };
    });
  }, [arquivo, destinos, registrados]);

  const totalMeses = arquivo?.pessoas.reduce((s, p) => s + p.relatorios.length, 0) ?? 0;
  const totalObs = arquivo?.pessoas.reduce((s, p) => s + p.observacoes.length, 0) ?? 0;
  const totalConflitos = linhas.reduce((s, l) => s + l.conflitos, 0);
  const novas = linhas.filter((l) => l.destino === null).length;
  const repetidos = linhas.some((l) => l.repetido);

  async function importar() {
    if (!arquivo || repetidos) return;
    const resumo = [
      plural(arquivo.pessoas.length, "pessoa", "pessoas"),
      novas > 0 ? `${plural(novas, "cadastro novo", "cadastros novos")}` : null,
      plural(totalMeses, "mês", "meses"),
    ]
      .filter(Boolean)
      .join(", ");
    if (!window.confirm(`Importar ${resumo}?`)) return;

    setSalvando(true);
    setErroImportacao(null);
    const { data, error } = await createClient().rpc(
      "importar_registros",
      { dados: montarDadosImportacao(arquivo, destinos, sobrescrever, nomeArquivo) },
    );
    setSalvando(false);
    if (error) {
      console.error("Erro ao importar registros:", error);
      setErroImportacao(mensagemErro(error));
      return;
    }
    setResultado(data as Resultado);
    setArquivo(null);
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <section className="card space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor={`${id}-arquivo`} className="btn-primary cursor-pointer has-focus-visible:ring-4">
            <FileDown className="size-4" />
            Escolher arquivo
            <input
              id={`${id}-arquivo`}
              type="file"
              accept=".json,.csv,application/json,text/csv"
              onChange={escolherArquivo}
              className="sr-only"
            />
          </label>
          <button type="button" onClick={baixarModelo} className="btn-secondary">
            <Download className="size-4" />
            Baixar modelo CSV
          </button>
          {nomeArquivo && <span className="text-sm text-slate-500">{nomeArquivo}</span>}
        </div>
        <p className="text-xs text-slate-500">
          CSV: uma linha por pessoa e mês, com as colunas da exportação (a ordem não importa; ID da
          pessoa pode ficar vazio). Abre e salva no Excel normalmente.
        </p>
      </section>

      {erros.length > 0 && (
        <section role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
          <p className="flex items-center gap-2 font-semibold">
            <CircleAlert className="size-4 shrink-0" />
            O arquivo não pode ser importado. Corrija e escolha de novo:
          </p>
          <ul className="mt-2 list-disc space-y-0.5 pl-6">
            {erros.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </section>
      )}

      {resultado && (
        <section
          role="status"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-800"
        >
          <p className="flex items-center gap-2 font-semibold">
            <CircleCheck className="size-4 shrink-0" />
            Importação concluída.
          </p>
          <ul className="mt-2 list-disc space-y-0.5 pl-6">
            <li>
              {plural(resultado.pessoas_novas, "pessoa cadastrada", "pessoas cadastradas")},{" "}
              {plural(resultado.pessoas_existentes, "já existente", "já existentes")}.
            </li>
            <li>
              {plural(resultado.relatorios_novos, "mês importado", "meses importados")}
              {resultado.relatorios_sobrescritos > 0 &&
                `, ${plural(resultado.relatorios_sobrescritos, "substituído", "substituídos")}`}
              {resultado.relatorios_mantidos > 0 &&
                `, ${plural(resultado.relatorios_mantidos, "mantido como estava", "mantidos como estavam")}`}
              .
            </li>
            {resultado.observacoes_novas + resultado.observacoes_sobrescritas + resultado.observacoes_mantidas >
              0 && (
              <li>
                {plural(
                  resultado.observacoes_novas,
                  "observação do secretário importada",
                  "observações do secretário importadas",
                )}
                {resultado.observacoes_sobrescritas > 0 &&
                  `, ${plural(resultado.observacoes_sobrescritas, "substituída", "substituídas")}`}
                {resultado.observacoes_mantidas > 0 &&
                  `, ${plural(resultado.observacoes_mantidas, "mantida", "mantidas")}`}
                .
              </li>
            )}
          </ul>
          <Link href="/secretario/registros" className="mt-3 inline-block font-medium hover:underline">
            Ver os Registros de Publicador
          </Link>
        </section>
      )}

      {arquivo && (
        <section className="card overflow-hidden">
          <div className="space-y-3 border-b border-slate-100 p-5 sm:p-6">
            <h2 className="font-semibold text-slate-900">Prévia</h2>
            <p className="text-sm text-slate-600">
              {arquivo.formato === "json" ? "JSON do Baruk" : "CSV"}
              {arquivo.origem && ` · origem: ${arquivo.origem}`} ·{" "}
              {plural(arquivo.pessoas.length, "pessoa", "pessoas")} ·{" "}
              {plural(totalMeses, "mês", "meses")}
              {totalObs > 0 && ` · ${plural(totalObs, "observação do secretário", "observações do secretário")}`}
            </p>
            {arquivo.avisos.length > 0 && (
              <ul className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
                {arquivo.avisos.map((a, i) => (
                  <li key={i} className="flex gap-2">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                    {a}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
                  <th className="px-4 py-2.5 sm:px-5">No arquivo</th>
                  <th className="px-3 py-2.5">Importar para</th>
                  <th className="px-4 py-2.5 sm:px-5">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {linhas.map((l, i) => (
                  <tr key={i} className="align-top">
                    <td className="px-4 py-3 sm:px-5">
                      <div className="font-medium text-slate-900">{l.pessoa.nome}</div>
                      <div className="text-xs text-slate-500">
                        {plural(l.pessoa.relatorios.length, "mês", "meses")}
                        {l.periodo && ` · ${l.periodo}`}
                        {l.pessoa.observacoes.length > 0 &&
                          ` · ${plural(l.pessoa.observacoes.length, "observação", "observações")}`}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <select
                        aria-label={`Destino de ${l.pessoa.nome}`}
                        value={l.destino ?? ""}
                        onChange={(e) => {
                          const valor = e.target.value || null;
                          setDestinos((d) => d.map((x, j) => (j === i ? valor : x)));
                          setMotivos((m) => m.map((x, j) => (j === i ? null : x)));
                        }}
                        className={`input py-2 ${l.repetido ? "border-red-400" : ""}`}
                      >
                        <option value="">Cadastrar nova pessoa</option>
                        <optgroup label="Pessoas da congregação">
                          {ativas.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.nome}
                            </option>
                          ))}
                        </optgroup>
                        {desativadas.length > 0 && (
                          <optgroup label="Desativados">
                            {desativadas.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.nome}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                      {l.repetido && (
                        <p className="mt-1 text-xs text-red-700">Escolhida para mais de uma pessoa do arquivo.</p>
                      )}
                    </td>
                    <td className="space-y-1 px-4 py-3 text-xs sm:px-5">
                      {l.destino === null ? (
                        <span className="inline-flex rounded-full bg-primaria-50 px-2 py-0.5 font-medium text-primaria-700 ring-1 ring-primaria-600/20">
                          Cadastro novo{l.pessoa.cadastro ? "" : " (só o nome)"}
                        </span>
                      ) : (
                        motivos[i] && (
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 font-medium ring-1 ${ROTULO_MOTIVO[motivos[i]].classe}`}
                          >
                            {ROTULO_MOTIVO[motivos[i]].texto}
                          </span>
                        )
                      )}
                      {l.conflitos > 0 && (
                        <p className="text-amber-800">
                          {plural(l.conflitos, "mês já registrado", "meses já registrados")}
                        </p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-4 border-t border-slate-100 p-5 sm:p-6">
            {totalConflitos > 0 ? (
              <label className="flex cursor-pointer items-start gap-2.5 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={sobrescrever}
                  onChange={(e) => setSobrescrever(e.target.checked)}
                  className="mt-0.5 size-4 accent-primaria-600"
                />
                <span>
                  Substituir pelo arquivo os {plural(totalConflitos, "mês que já tem", "meses que já têm")}{" "}
                  registro.
                  <span className="block text-xs text-slate-500">
                    Desmarcado, o que já está no Baruk é mantido e esses meses do arquivo são ignorados.
                  </span>
                </span>
              </label>
            ) : (
              <p className="text-sm text-slate-500">Nenhum mês do arquivo já está registrado.</p>
            )}

            {erroImportacao && (
              <p role="alert" className="flex items-center gap-2 text-sm text-red-700">
                <CircleAlert className="size-4 shrink-0" />
                {erroImportacao}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={importar}
                disabled={salvando || repetidos}
                className="btn-primary"
              >
                {salvando ? <LoaderCircle className="size-4 animate-spin" /> : <Download className="size-4" />}
                Importar
              </button>
              <button
                type="button"
                onClick={() => {
                  setArquivo(null);
                  setNomeArquivo("");
                }}
                disabled={salvando}
                className="btn-secondary"
              >
                Cancelar
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
