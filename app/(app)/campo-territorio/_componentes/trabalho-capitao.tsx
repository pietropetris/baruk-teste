"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { CircleAlert, CircleCheck, Loader2, MapPin, Save } from "lucide-react";
import { horaCurta } from "@/lib/designacoes/campo";
import { rotuloDia } from "@/lib/designacoes/semana";
import type { ConfigMapa } from "@/lib/territorios/config";
import { rotuloUnidade } from "@/lib/territorios/tipos";
import {
  carregarTerritorioCapitao,
  registrarCasasCapitao,
  type CasaCampo,
  type EstadoCasa,
  type TerritorioCampo,
} from "../actions";
import { enfileirar, semConexao } from "@/lib/territorios/offline";
import { MapaCampo } from "./mapa-campo";
import { ehMarcavel, ehPredioComUnidades, PainelPredio } from "./painel-predio";

// O capitão vê só a parte compartilhada pelo dirigente e marca as casas
// (1 toque = feito (verde), 2 = não encontrado, 3 = limpa). Migração 038.

export type CompartilhamentoCapitao = {
  id: string;
  saida_id: number;
  semana: string;
  dia_semana: number;
  horario: string;
  territorio_numero: string;
  territorio_nome: string | null;
  divisao_id: string | null;
  divisao_nome: string | null;
  dirigente: string | null;
  casas: number;
  marcadas: number;
};

const PROXIMO: Record<string, EstadoCasa | null> = {
  "": "feito",
  feito: "nao_encontrado",
  nao_encontrado: null,
};

export function TrabalhoCapitao({ itens, config }: { itens: CompartilhamentoCapitao[]; config: ConfigMapa }) {
  const [aberto, setAberto] = useState<string | null>(null);
  const atual = itens.find((i) => i.id === aberto) ?? null;
  if (itens.length === 0) return null;
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold tracking-tight">Como capitão</h2>
      <ul className="card divide-y divide-slate-200">
        {itens.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
            <span>
              <span className="font-medium text-slate-900">
                {rotuloDia(i.semana, i.dia_semana)} · {horaCurta(i.horario)}
              </span>
              <span className="mt-0.5 flex items-center gap-1.5 text-slate-500">
                <MapPin className="size-3.5" />
                {rotuloUnidade(i.territorio_numero, i.territorio_nome, i.divisao_nome)}
                {i.divisao_nome ? "" : " · conjunto de casas"}
              </span>
              <span className="block text-xs text-slate-500">
                {i.marcadas} de {i.casas} marcadas
                {i.dirigente ? ` · dirigente: ${i.dirigente}` : ""}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setAberto(aberto === i.id ? null : i.id)}
              className={aberto === i.id ? "btn-secondary py-1.5" : "btn-primary py-1.5"}
            >
              {aberto === i.id ? "Fechar" : "Marcar casas"}
            </button>
          </li>
        ))}
      </ul>
      {atual && <Painel key={atual.id} item={atual} config={config} />}
    </section>
  );
}

function Painel({ item, config }: { item: CompartilhamentoCapitao; config: ConfigMapa }) {
  const [dados, setDados] = useState<TerritorioCampo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [estados, setEstados] = useState<Record<string, EstadoCasa | null>>({});
  const [mensagem, setMensagem] = useState<{
    ok: boolean;
    texto: string;
  } | null>(null);
  const [salvando, iniciar] = useTransition();
  const [predioAberto, setPredioAberto] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    (async () => {
      const r = await carregarTerritorioCapitao(item.id);
      if (!ativo) return;
      if (r.erro || !r.territorio) {
        setErro(r.erro ?? "Não foi possível carregar.");
        return;
      }
      setDados(r.territorio);
      setEstados(Object.fromEntries(r.territorio.casas.filter((c) => c.estado).map((c) => [c.id, c.estado])));
    })();
    return () => {
      ativo = false;
    };
  }, [item.id]);

  const marcaveis = useMemo(() => (dados?.casas ?? []).filter((c) => ehMarcavel(c) && !c.nao_visitar), [dados]);
  const feitas = marcaveis.filter((c) => estados[c.id] === "feito").length;
  const naoEncontradas = marcaveis.filter((c) => estados[c.id] === "nao_encontrado").length;

  function tocar(casa: CasaCampo) {
    if (casa.nao_visitar) return;
    if (ehPredioComUnidades(casa)) {
      setPredioAberto(casa.id);
      return;
    }
    setMensagem(null);
    setEstados((e) => ({ ...e, [casa.id]: PROXIMO[e[casa.id] ?? ""] }));
  }

  function salvar() {
    setMensagem(null);
    iniciar(async () => {
      const casas = marcaveis.flatMap((c) =>
        estados[c.id] ? [{ imovel: c.id, estado: estados[c.id] as EstadoCasa }] : [],
      );
      try {
        const r = await registrarCasasCapitao(item.id, casas);
        setMensagem({ ok: r.ok, texto: r.mensagem });
      } catch (e) {
        if (!semConexao(e)) throw e;
        await enfileirar({ tipo: "capitao", compartilhamento: item.id, casas });
        setMensagem({
          ok: true,
          texto: "Sem internet: as marcações ficaram guardadas no aparelho e serão enviadas quando a conexão voltar.",
        });
      }
    });
  }

  if (erro) return <p className="text-sm text-red-600">{erro}</p>;
  if (!dados) {
    return (
      <p className="flex items-center gap-2 text-sm text-slate-500">
        <Loader2 className="size-4 animate-spin" /> Carregando a parte compartilhada…
      </p>
    );
  }
  return (
    <div className="space-y-3">
      <MapaCampo config={config} territorio={dados} divisaoId={item.divisao_id} estados={estados} onTocar={tocar} />
      {predioAberto && dados.casas.find((c) => c.id === predioAberto) && (
        <PainelPredio
          predio={dados.casas.find((c) => c.id === predioAberto)!}
          casas={dados.casas}
          estados={estados}
          onTocar={tocar}
          onFechar={() => setPredioAberto(null)}
        />
      )}
      <div className="card space-y-3 p-4">
        <p className="text-sm text-slate-700">
          <span className="font-medium">{feitas}</span> feitas · <span className="font-medium">{naoEncontradas}</span>{" "}
          não encontradas · <span className="font-medium">{marcaveis.length - feitas - naoEncontradas}</span> sem marcar
        </p>
        <p className="text-xs text-slate-500">
          Toque numa casa: 1 toque = feito, 2 = não encontrado, 3 = limpa. Casas vermelhas são “não visitar”. Quem
          encerra o registro é o dirigente da saída.
        </p>
        {mensagem && (
          <p
            role="alert"
            className={`flex items-start gap-1.5 text-sm ${mensagem.ok ? "text-primaria-700" : "text-red-700"}`}
          >
            {mensagem.ok ? (
              <CircleCheck className="mt-0.5 size-4 shrink-0" />
            ) : (
              <CircleAlert className="mt-0.5 size-4 shrink-0" />
            )}
            {mensagem.texto}
          </p>
        )}
        <button type="button" onClick={salvar} disabled={salvando} className="btn-primary w-full sm:w-auto">
          {salvando ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          Salvar marcações
        </button>
      </div>
    </div>
  );
}
