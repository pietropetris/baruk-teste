"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { CircleAlert, CircleCheck, Loader2, MapPin, Save } from "lucide-react";
import { horaCurta, ROTULO_LOCAL, type Local } from "@/lib/designacoes/campo";
import { rotuloDia } from "@/lib/designacoes/semana";
import type { ConfigMapa } from "@/lib/territorios/config";
import { rotuloUnidade, type TerritorioOpcao } from "@/lib/territorios/tipos";
import { carregarTerritorioCampo, registrarTrabalho, type CasaCampo, type EstadoCasa, type TerritorioCampo } from "../actions";
import { chaveTerritorio, copiaDoTerritorio, enfileirar, guardarTerritorio, semConexao } from "@/lib/territorios/offline";
import { BaixarOffline } from "./offline";
import { BotaoCartao } from "./botao-cartao";
import { Compartilhar } from "./compartilhar";
import { MapaCampo } from "./mapa-campo";
import { ehMarcavel, ehPredioComUnidades, PainelPredio } from "./painel-predio";

// O dirigente vê o território designado à saída, marca as casas (feito /
// não encontrado) tocando nelas e registra. Se trabalhou outro território ou
// outra quadra, escolhe qual e escreve o motivo (migração 033).

export type DesignacaoCampo = {
  saida_id: number;
  semana: string;
  dia_semana: number;
  horario: string;
  local: Local;
  territorio_id: string;
  territorio_numero: string;
  territorio_nome: string | null;
  divisao_id: string | null;
  divisao_nome: string | null;
  trabalho: {
    territorio_id: string;
    divisao_id: string | null;
    concluida: boolean;
    diferente: boolean;
    motivo: string | null;
  } | null;
  /** O dirigente informou que não houve campo nesta saída (migração 040). */
  sem_campo?: boolean;
};

type Estados = Record<string, EstadoCasa | null>;

export function TrabalhoCampo({
  designacoes,
  territorios,
  config,
}: {
  designacoes: DesignacaoCampo[];
  territorios: TerritorioOpcao[];
  config: ConfigMapa;
}) {
  const [aberta, setAberta] = useState<string | null>(null);
  const chave = (d: DesignacaoCampo) => `${d.saida_id}-${d.semana}`;
  const atual = designacoes.find((d) => chave(d) === aberta) ?? null;

  if (designacoes.length === 0) {
    return (
      <p className="card p-5 text-sm text-slate-500">
        Você não tem saída de campo com território designado nesta semana nem na anterior.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <ul className="card divide-y divide-slate-100">
        {designacoes.map((d) => (
          <li key={chave(d)} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
            <span>
              <span className="font-medium text-slate-900">
                {rotuloDia(d.semana, d.dia_semana)} · {horaCurta(d.horario)}
              </span>
              <span className="mt-0.5 flex items-center gap-1.5 text-slate-500">
                <MapPin className="size-3.5" />
                {rotuloUnidade(d.territorio_numero, d.territorio_nome, d.divisao_nome)} · {ROTULO_LOCAL[d.local]}
              </span>
              {d.sem_campo && !d.trabalho && (
                <span className="mt-0.5 flex items-center gap-1 text-xs text-amber-700">
                  <CircleCheck className="size-3.5" />
                  Registrado: não houve campo
                </span>
              )}
              {d.trabalho && (
                <span className={`mt-0.5 flex items-center gap-1 text-xs ${d.trabalho.diferente ? "text-amber-700" : "text-primaria-700"}`}>
                  <CircleCheck className="size-3.5" />
                  {d.trabalho.diferente ? "Registrado: trabalhou outro território" : "Trabalho registrado"}
                </span>
              )}
            </span>
            <button
              type="button"
              onClick={() => setAberta(aberta === chave(d) ? null : chave(d))}
              className={aberta === chave(d) ? "btn-secondary py-1.5" : "btn-primary py-1.5"}
            >
              {aberta === chave(d) ? "Fechar" : d.trabalho ? "Ver ou alterar" : "Registrar trabalho"}
            </button>
          </li>
        ))}
      </ul>

      {atual && <Painel key={chave(atual)} d={atual} territorios={territorios} config={config} />}
    </div>
  );
}

const PROXIMO: Record<string, EstadoCasa | null> = { "": "feito", feito: "nao_encontrado", nao_encontrado: null };

function Painel({
  d,
  territorios,
  config,
}: {
  d: DesignacaoCampo;
  territorios: TerritorioOpcao[];
  config: ConfigMapa;
}) {
  const t0 = d.trabalho;
  const [outro, setOutro] = useState(t0?.diferente ?? false);
  const [territorioId, setTerritorioId] = useState(t0?.territorio_id ?? d.territorio_id);
  const [divisaoId, setDivisaoId] = useState<string | null>(t0 ? t0.divisao_id : d.divisao_id);
  const [dados, setDados] = useState<TerritorioCampo | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [estados, setEstados] = useState<Estados>({});
  const [concluida, setConcluida] = useState(t0?.concluida ?? false);
  const [motivo, setMotivo] = useState(t0?.motivo ?? "");
  const [mensagem, setMensagem] = useState<{ ok: boolean; texto: string } | null>(null);
  const [salvando, iniciar] = useTransition();
  const [semInternet, setSemInternet] = useState<string | null>(null);
  const [predioAberto, setPredioAberto] = useState<string | null>(null);

  // Casas do território escolhido (e o que já foi marcado nesta saída).
  useEffect(() => {
    let ativo = true;
    (async () => {
      setCarregando(true);
      setErroCarga(null);
      const chaveCopia = chaveTerritorio(d.saida_id, d.semana, territorioId);
      let r: Awaited<ReturnType<typeof carregarTerritorioCampo>>;
      try {
        r = await carregarTerritorioCampo(territorioId, d.saida_id, d.semana);
      } catch {
        // Sem internet: usa a cópia guardada no aparelho, se houver.
        const copia = await copiaDoTerritorio<TerritorioCampo>(chaveCopia);
        r = copia ? { territorio: copia.dados } : { erro: "Sem internet e sem cópia guardada deste território." };
        if (copia) setSemInternet(copia.salvoEm);
      }
      if (!ativo) return;
      setCarregando(false);
      if (r.erro || !r.territorio) {
        setErroCarga(r.erro ?? "Não foi possível carregar o território.");
        setDados(null);
        return;
      }
      // Há cópia guardada: mantém-na atualizada quando a internet permite.
      if (!r.erro && (await copiaDoTerritorio(chaveCopia))) void guardarTerritorio(chaveCopia, r.territorio);
      setDados(r.territorio);
      setEstados(Object.fromEntries(r.territorio.casas.filter((c) => c.estado).map((c) => [c.id, c.estado])));
    })();
    return () => {
      ativo = false;
    };
  }, [territorioId, d.saida_id, d.semana]);

  const diferente = territorioId !== d.territorio_id || divisaoId !== d.divisao_id;
  const opcao = territorios.find((o) => o.id === territorioId);
  const rotulo = opcao?.tipo === "rural" ? "Parte" : "Quadra";

  const marcaveis = useMemo(
    () => (dados?.casas ?? []).filter((c) => ehMarcavel(c) && !c.nao_visitar && (divisaoId === null || c.divisao_id === divisaoId)),
    [dados, divisaoId],
  );
  const feitas = marcaveis.filter((c) => estados[c.id] === "feito").length;
  const naoEncontradas = marcaveis.filter((c) => estados[c.id] === "nao_encontrado").length;
  const restantes = marcaveis.length - feitas - naoEncontradas;

  function tocar(casa: CasaCampo) {
    if (casa.nao_visitar || !(divisaoId === null || casa.divisao_id === divisaoId)) return;
    if (ehPredioComUnidades(casa)) {
      setPredioAberto(casa.id);
      return;
    }
    setMensagem(null);
    const proximo = PROXIMO[estados[casa.id] ?? ""];
    const novos = { ...estados, [casa.id]: proximo };
    setEstados(novos);
    if (marcaveis.every((c) => novos[c.id])) setConcluida(true);
  }

  function marcarTodas() {
    setMensagem(null);
    setEstados((e) => {
      const novos = { ...e };
      for (const c of marcaveis) if (!novos[c.id]) novos[c.id] = "feito";
      return novos;
    });
    setConcluida(true);
  }

  function escolherTerritorio(id: string) {
    setTerritorioId(id);
    setDivisaoId(null);
    setEstados({});
    setPredioAberto(null);
  }

  function voltarAoDesignado() {
    setOutro(false);
    setTerritorioId(d.territorio_id);
    setDivisaoId(d.divisao_id);
    setMotivo("");
  }

  function salvar() {
    setMensagem(null);
    iniciar(async () => {
      const casas = marcaveis.flatMap((c) => (estados[c.id] ? [{ imovel: c.id, estado: estados[c.id] as EstadoCasa }] : []));
      const enviado = {
        saida: d.saida_id,
        semana: d.semana,
        territorio: territorioId,
        divisao: divisaoId,
        concluida,
        motivo,
        casas,
      };
      try {
        const r = await registrarTrabalho(enviado);
        setMensagem({ ok: r.ok, texto: r.mensagem });
      } catch (e) {
        if (!semConexao(e)) throw e;
        await enfileirar({ tipo: "trabalho", dados: enviado });
        setMensagem({ ok: true, texto: "Sem internet: o registro ficou guardado no aparelho e será enviado quando a conexão voltar." });
      }
    });
  }

  return (
    <section className="space-y-4">
      <div className="card space-y-3 p-4">
        <p className="text-sm">
          <span className="text-slate-500">Designado: </span>
          <span className="font-medium">{rotuloUnidade(d.territorio_numero, d.territorio_nome, d.divisao_nome)}</span>
        </p>

        {!outro ? (
          <button type="button" onClick={() => setOutro(true)} className="btn-secondary w-full sm:w-auto">
            Trabalhei outro território
          </button>
        ) : (
          <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">
                <span className="label">Território trabalhado</span>
                <select value={territorioId} onChange={(e) => escolherTerritorio(e.target.value)} className="input">
                  {territorios.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.numero}
                      {o.nome ? ` · ${o.nome}` : ""} ({o.tipo === "rural" ? "rural" : "urbano"})
                    </option>
                  ))}
                </select>
              </label>
              {opcao && opcao.divisoes.length > 0 && (
                <label className="space-y-1 text-sm">
                  <span className="label">{rotulo}</span>
                  <select
                    value={divisaoId ?? ""}
                    onChange={(e) => {
                      setDivisaoId(e.target.value || null);
                      setMensagem(null);
                    }}
                    className="input"
                  >
                    <option value="">Território inteiro</option>
                    {opcao.divisoes.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.nome}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <label className="block space-y-1 text-sm">
              <span className="label">Motivo de ter mudado</span>
              <textarea
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                rows={2}
                maxLength={1000}
                required
                placeholder="Por que trabalhou outro território?"
                className="input"
              />
            </label>
            <button type="button" onClick={voltarAoDesignado} className="text-sm font-medium text-primaria-700 hover:underline">
              Voltar ao território designado
            </button>
          </div>
        )}
      </div>

      {erroCarga && <p className="text-sm text-red-600">{erroCarga}</p>}

      {dados && (
        <MapaCampo config={config} territorio={dados} divisaoId={divisaoId} estados={estados} onTocar={tocar} />
      )}
      {dados && predioAberto && dados.casas.find((c) => c.id === predioAberto) && (
        <PainelPredio
          predio={dados.casas.find((c) => c.id === predioAberto)!}
          casas={dados.casas}
          estados={estados}
          onTocar={tocar}
          onFechar={() => setPredioAberto(null)}
        />
      )}
      {carregando && (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="size-4 animate-spin" /> Carregando o território…
        </p>
      )}

      {semInternet && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          Sem internet: usando a cópia guardada neste aparelho.
        </p>
      )}

      {dados && !semInternet && (
        <BaixarOffline saida={d.saida_id} semana={d.semana} territorioId={territorioId} dados={dados} config={config} />
      )}

      {dados && <BotaoCartao territorioId={territorioId} config={config} dados={dados} divisaoId={divisaoId} />}

      {dados && !diferente && (
        <Compartilhar
          saida={d.saida_id}
          semana={d.semana}
          divisoes={(d.divisao_id === null ? dados.divisoes : []).map((v) => ({ id: v.id, nome: v.nome }))}
          casasSemMarcar={marcaveis.filter((c) => !estados[c.id]).map((c) => c.id)}
        />
      )}

      {dados && (
        <div className="card space-y-3 p-4">
          <p className="text-sm text-slate-700">
            <span className="font-medium">{feitas}</span> feitas · <span className="font-medium">{naoEncontradas}</span> não
            encontradas · <span className="font-medium">{restantes}</span> sem marcar
          </p>
          <p className="text-xs text-slate-500">
            Toque numa casa para marcar (num prédio, abra-o e toque nas unidades): 1 toque = feito (verde), 2 = não encontrado (âmbar), 3 = limpa. Casas vermelhas
            são “não visitar”.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={marcarTodas} disabled={restantes === 0} className="btn-secondary py-1.5">
              Marcar o restante como feito
            </button>
            <button
              type="button"
              onClick={() => setEstados({})}
              disabled={feitas + naoEncontradas === 0}
              className="btn-secondary py-1.5"
            >
              Limpar marcações
            </button>
          </div>

          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={concluida} onChange={(e) => setConcluida(e.target.checked)} className="mt-0.5 size-4" />
            <span>
              {divisaoId ? (rotulo === "Parte" ? "Parte concluída" : "Quadra concluída") : "Território concluído"}
              <span className="block text-xs text-slate-500">
                Sem marcar, esta unidade volta na próxima designação.
              </span>
            </span>
          </label>

          {mensagem && (
            <p
              role="alert"
              className={`flex items-start gap-1.5 text-sm ${mensagem.ok ? "text-primaria-700" : "text-red-700"}`}
            >
              {mensagem.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0" /> : <CircleAlert className="mt-0.5 size-4 shrink-0" />}
              {mensagem.texto}
            </p>
          )}

          <button
            type="button"
            onClick={salvar}
            disabled={salvando || (diferente && motivo.trim().length < 3)}
            className="btn-primary w-full sm:w-auto"
          >
            {salvando ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            Registrar trabalho
          </button>
          {diferente && motivo.trim().length < 3 && (
            <p className="text-xs text-amber-700">Escreva o motivo de ter trabalhado outro território ou outra quadra.</p>
          )}
        </div>
      )}
    </section>
  );
}
