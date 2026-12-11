"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Check, Info, Loader2, PencilLine, Radio } from "lucide-react";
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
  lateral,
  semDesignacao = false,
}: {
  /** Coluna da direita (desktop), acima da lista de territórios: o aviso de quem não dirige saída. */
  lateral?: React.ReactNode;
  /** Sem saída designada nem capitania: mostra o botão "Registrar o que foi trabalhado" (desligado). */
  semDesignacao?: boolean;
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
    territorioAberto && territorioAberto.grupo_id !== null && territorioAberto.grupo_id !== meuGrupoId
      ? territorioAberto.grupo_nome
      : null;

  // Lista dos territórios: botões pequenos no celular; cartões na coluna da direita no desktop.
  const lista =
    territorios.length === 0 ? (
      <p className="text-sm text-slate-500">Ainda não há territórios cadastrados.</p>
    ) : (
      <>
        <div className="flex flex-wrap items-center gap-3 lg:hidden">
          <h2 className="text-sm font-semibold tracking-widest text-primaria-700/80 uppercase">Territórios</h2>
          <ul className="flex flex-wrap gap-2" aria-label="Escolha um território">
            {territorios.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => abrir(t.id)}
                  aria-pressed={aberto === t.id}
                  title={t.nome ?? undefined}
                  className={`min-w-14 rounded-xl border-2 px-4 py-2.5 text-lg font-bold tabular-nums transition focus-visible:outline-2 focus-visible:outline-primaria-600 ${
                    aberto === t.id
                      ? "border-primaria-600 bg-primaria-100 text-primaria-900"
                      : "border-transparent bg-white text-slate-700 shadow-sm hover:border-primaria-300"
                  }`}
                >
                  {t.numero}
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="hidden space-y-3 lg:block">
          <h2 className="text-sm font-semibold tracking-widest text-primaria-700/80 uppercase">
            Territórios da congregação
          </h2>
          <ul className="space-y-3" aria-label="Escolha um território">
            {territorios.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => abrir(t.id)}
                  aria-pressed={aberto === t.id}
                  className={`flex w-full items-center gap-3.5 rounded-2xl bg-white p-4 text-left shadow-sm transition focus-visible:outline-2 focus-visible:outline-primaria-600 ${
                    aberto === t.id
                      ? "border-2 border-primaria-600"
                      : "border-2 border-transparent hover:border-primaria-300"
                  }`}
                >
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primaria-100 text-lg font-bold text-primaria-800 tabular-nums">
                    {t.numero}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-semibold text-slate-900">Território {t.numero}</span>
                    {t.nome && <span className="block truncate text-sm text-slate-500">{t.nome}</span>}
                  </span>
                  {aberto === t.id && (
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primaria-600 text-white">
                      <Check className="size-5" />
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </>
    );

  return (
    <section
      className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-6"
      aria-label="Territórios da congregação"
    >
      <div className="space-y-3">
        {emCurso && (
          <p className="flex items-center gap-2 rounded-xl bg-primaria-50 px-3 py-2 text-sm text-primaria-800">
            <Radio className="size-4 shrink-0" />
            Saída em andamento agora
            {dados && aberto === emCurso.territorio_id
              ? `: território ${dados.numero}${nomeQuadra ? ` · ${nomeQuadra}` : ""}`
              : "."}
          </p>
        )}

        {territorios.length > 0 && (
          <>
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
                    {dados.divisoes.length > 0
                      ? ` · ${dados.divisoes.length} ${dados.tipo === "rural" ? "partes" : "quadras"}`
                      : ""}
                  </p>
                  <button
                    type="button"
                    onClick={voltar}
                    className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-semibold text-slate-900 shadow-sm hover:bg-primaria-50"
                  >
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
                <div className="overflow-hidden rounded-3xl shadow-sm">
                  <MapaCampo
                    config={config}
                    territorio={dados}
                    divisaoId={quadraEmCurso}
                    estados={{}}
                    onTocar={() => {}}
                    leitura
                    pontosTp={pontosTp}
                  />
                </div>
              </>
            ) : (
              !carregando && (
                <div className="overflow-hidden rounded-3xl shadow-sm">
                  <MapaGeral config={config} territorios={limites} onSelecionar={abrir} pontosTp={pontosTp} />
                </div>
              )
            )}
          </>
        )}
      </div>

      {/* Coluna da direita (no celular, abaixo do mapa): lista de territórios, o aviso e o botão de registrar. */}
      <div className="flex flex-col gap-4">
        <div className="order-1 lg:order-2">{lista}</div>
        {lateral && <div className="order-2 lg:order-1">{lateral}</div>}
        {semDesignacao && (
          <button
            type="button"
            disabled
            className="order-3 flex h-14 w-full cursor-not-allowed items-center justify-center gap-2 rounded-2xl bg-dourado/25 text-base font-semibold text-slate-500"
          >
            <PencilLine className="size-4" />
            Registrar o que foi trabalhado
          </button>
        )}
      </div>
    </section>
  );
}
