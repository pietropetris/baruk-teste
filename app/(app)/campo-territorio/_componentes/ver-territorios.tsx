"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Eye, Info, Loader2, Radio } from "lucide-react";
import type { ConfigMapa } from "@/lib/territorios/config";
import {
  carregarTerritorioLeitura,
  type LimiteTerritorio,
  type SaidaEmCurso,
  type TerritorioCampo,
  type TerritorioLista,
} from "../actions";
import type { PontoTP } from "@/lib/tp/tipos";
import { MapaCampo } from "./mapa-campo";
import { MapaGeral } from "./mapa-geral";

/**
 * Todos os publicadores veem os territórios, só para ler. Abre no mapa geral (todos os territórios só com
 * o contorno, nenhum selecionado); com uma saída em curso, o território dela já entra selecionado.
 * Marcar casas como feitas é do dirigente da saída e dos capitães.
 */
export function VerTerritorios({
  territorios,
  limites,
  emCurso,
  meuGrupoId,
  pontosTp,
  config,
}: {
  territorios: TerritorioLista[];
  limites: LimiteTerritorio[];
  emCurso: SaidaEmCurso | null;
  /** Grupo de campo de quem vê (nulo = sem grupo). */
  meuGrupoId: number | null;
  /** Pontos de testemunho público (azuis). */
  pontosTp: PontoTP[];
  config: ConfigMapa;
}) {
  const [aberto, setAberto] = useState<string | null>(null);
  const [dados, setDados] = useState<TerritorioCampo | null>(null);
  const [carregando, setCarregando] = useState(Boolean(emCurso));
  const [erro, setErro] = useState<string | null>(null);

  async function abrir(id: string) {
    if (id === aberto && dados) return;
    setAberto(id);
    setDados(null);
    setErro(null);
    setCarregando(true);
    const r = await carregarTerritorioLeitura(id);
    setCarregando(false);
    if (r.erro || !r.territorio) setErro(r.erro ?? "Não foi possível carregar o território.");
    else setDados(r.territorio);
  }

  function voltar() {
    setAberto(null);
    setDados(null);
    setErro(null);
  }

  // Saída em curso: o território dela já entra selecionado.
  const territorioEmCurso = emCurso?.territorio_id ?? null;
  useEffect(() => {
    if (!territorioEmCurso) return;
    const t = setTimeout(() => void abrir(territorioEmCurso), 0);
    return () => clearTimeout(t);
    // Só ao entrar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [territorioEmCurso]);

  const quadraEmCurso = emCurso && aberto === emCurso.territorio_id ? emCurso.divisao_id : null;
  const nomeQuadra = quadraEmCurso ? dados?.divisoes.find((d) => d.id === quadraEmCurso)?.nome : null;
  // Território de outro grupo de campo: pode ver, com um aviso discreto.
  const territorioAberto = limites.find((t) => t.id === aberto) ?? null;
  const deOutroGrupo =
    territorioAberto && territorioAberto.grupo_id !== null && territorioAberto.grupo_id !== meuGrupoId ? territorioAberto.grupo_nome : null;

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5" aria-label="Territórios da congregação">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primaria-100 text-primaria-700">
          <Eye className="size-5" />
        </span>
        <div>
          <h2 className="text-base font-semibold text-slate-900">Territórios da congregação</h2>
          <p className="text-xs text-slate-500">Só para ver. Marcar casas como feitas é com o dirigente da saída e os capitães.</p>
        </div>
      </div>

      {emCurso && (
        <p className="flex items-center gap-2 rounded-xl bg-primaria-50 px-3 py-2 text-sm text-primaria-800">
          <Radio className="size-4 shrink-0" />
          Saída em andamento agora
          {dados && aberto === emCurso.territorio_id ? `: território ${dados.numero}${nomeQuadra ? ` · ${nomeQuadra}` : ""}` : "."}
        </p>
      )}

      {territorios.length === 0 ? (
        <p className="text-sm text-slate-500">Ainda não há territórios cadastrados.</p>
      ) : (
        <>
          <ul className="flex flex-wrap gap-2" aria-label="Escolha um território">
            {territorios.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => abrir(t.id)}
                  aria-pressed={aberto === t.id}
                  title={t.nome ?? undefined}
                  className={`min-w-12 rounded-xl border px-3 py-2 text-sm font-semibold tabular-nums transition focus-visible:outline-2 focus-visible:outline-primaria-600 ${
                    aberto === t.id
                      ? "border-primaria-600 bg-primaria-50 text-primaria-800 ring-1 ring-primaria-600"
                      : "border-slate-200 bg-white text-slate-700 hover:border-primaria-300"
                  }`}
                >
                  {t.numero}
                </button>
              </li>
            ))}
          </ul>

          {carregando && (
            <p className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="size-4 animate-spin" /> Carregando o território…
            </p>
          )}
          {erro && <p className="text-sm text-red-600">{erro}</p>}

          {dados && aberto ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-slate-700">
                  <span className="font-medium">Território {dados.numero}</span>
                  {dados.nome ? ` · ${dados.nome}` : ""}
                  {dados.divisoes.length > 0 ? ` · ${dados.divisoes.length} ${dados.tipo === "rural" ? "partes" : "quadras"}` : ""}
                </p>
                <button type="button" onClick={voltar} className="btn-secondary py-1.5 text-sm">
                  <ArrowLeft className="size-4" />
                  Todos os territórios
                </button>
              </div>
              {deOutroGrupo && (
                <p className="flex items-center gap-1.5 text-xs text-slate-500">
                  <Info className="size-3.5 shrink-0" />
                  Este território é do {deOutroGrupo}. Você pode vê-lo, mas ele não é do seu grupo de campo.
                </p>
              )}
              <MapaCampo config={config} territorio={dados} divisaoId={quadraEmCurso} estados={{}} onTocar={() => {}} leitura pontosTp={pontosTp} />
            </>
          ) : (
            !carregando && <MapaGeral config={config} territorios={limites} onSelecionar={abrir} pontosTp={pontosTp} />
          )}
        </>
      )}
    </section>
  );
}
