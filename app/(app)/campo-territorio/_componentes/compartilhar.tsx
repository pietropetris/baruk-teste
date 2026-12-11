"use client";

import { useEffect, useState, useTransition } from "react";
import { Loader2, Trash2, UsersRound } from "lucide-react";
import {
  compartilharTerritorio,
  listarCapitaesPossiveis,
  listarCompartilhamentos,
  removerCompartilhamento,
  type Capitao,
  type Compartilhamento,
} from "../actions";

// O dirigente compartilha uma quadra/parte ou as casas ainda sem marcar com um
// capitão (publicador com login). Migração 038.

const CASAS_SEM_MARCAR = "casas";

export function Compartilhar({
  saida,
  semana,
  divisoes,
  casasSemMarcar,
}: {
  saida: number;
  semana: string;
  /** Quadras/partes que podem ser compartilhadas (vazio se a saída já tem uma quadra só). */
  divisoes: { id: string; nome: string }[];
  /** Casas do território designado ainda sem marcação. */
  casasSemMarcar: string[];
}) {
  const [capitaes, setCapitaes] = useState<Capitao[]>([]);
  const [lista, setLista] = useState<Compartilhamento[]>([]);
  const [capitao, setCapitao] = useState("");
  const [parte, setParte] = useState(CASAS_SEM_MARCAR);
  const [mensagem, setMensagem] = useState<{
    ok: boolean;
    texto: string;
  } | null>(null);
  const [ocupado, iniciar] = useTransition();

  useEffect(() => {
    let ativo = true;
    (async () => {
      const [c, l] = await Promise.all([listarCapitaesPossiveis(), listarCompartilhamentos(saida, semana)]);
      if (!ativo) return;
      setCapitaes(c);
      setLista(l);
    })();
    return () => {
      ativo = false;
    };
  }, [saida, semana]);

  function compartilhar() {
    setMensagem(null);
    iniciar(async () => {
      const r = await compartilharTerritorio({
        saida,
        semana,
        capitao,
        divisao: parte === CASAS_SEM_MARCAR ? null : parte,
        casas: parte === CASAS_SEM_MARCAR ? casasSemMarcar : [],
      });
      setMensagem({ ok: r.ok, texto: r.mensagem });
      if (r.ok) setLista(await listarCompartilhamentos(saida, semana));
    });
  }

  function remover(id: string) {
    iniciar(async () => {
      const r = await removerCompartilhamento(id);
      setMensagem({ ok: r.ok, texto: r.mensagem });
      if (r.ok) setLista((l) => l.filter((x) => x.id !== id));
    });
  }

  return (
    <div className="card space-y-3 p-4">
      <p className="flex items-center gap-2 text-sm font-medium text-slate-900">
        <UsersRound className="size-4 text-primaria-700" /> Capitães
      </p>
      <p className="text-xs text-slate-500">
        Compartilhe uma parte do território com um publicador. Ele vê só essa parte e marca as casas; você vê as marcas
        dele no mapa e fecha o registro.
      </p>

      {lista.length > 0 && (
        <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 text-sm">
          {lista.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 px-3 py-2">
              <span>
                <span className="font-medium text-slate-900">{c.capitao_nome}</span>
                <span className="block text-xs text-slate-500">
                  {c.divisao_nome ?? "Conjunto de casas"} · {c.marcadas} de {c.casas} marcadas
                </span>
              </span>
              <button
                type="button"
                onClick={() => remover(c.id)}
                disabled={ocupado}
                aria-label={`Remover o compartilhamento com ${c.capitao_nome}`}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600"
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span className="label">Capitão</span>
          <select value={capitao} onChange={(e) => setCapitao(e.target.value)} className="input">
            <option value="">Escolha…</option>
            {capitaes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="label">O que compartilhar</span>
          <select value={parte} onChange={(e) => setParte(e.target.value)} className="input">
            <option value={CASAS_SEM_MARCAR}>As {casasSemMarcar.length} casas ainda sem marcar</option>
            {divisoes.map((v) => (
              <option key={v.id} value={v.id}>
                {v.nome}
              </option>
            ))}
          </select>
        </label>
      </div>

      {mensagem && (
        <p role="alert" className={`text-sm ${mensagem.ok ? "text-primaria-700" : "text-red-700"}`}>
          {mensagem.texto}
        </p>
      )}

      <button
        type="button"
        onClick={compartilhar}
        disabled={ocupado || !capitao || (parte === CASAS_SEM_MARCAR && casasSemMarcar.length === 0)}
        className="btn-secondary"
      >
        {ocupado && <Loader2 className="size-4 animate-spin" />}
        Compartilhar
      </button>
    </div>
  );
}
