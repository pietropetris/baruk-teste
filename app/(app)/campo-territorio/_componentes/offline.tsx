"use client";

import { useCallback, useEffect, useState } from "react";
import { CloudDownload, Loader2, RefreshCw, Trash2, WifiOff } from "lucide-react";
import {
  baixarMapa,
  chaveTerritorio,
  filaPendente,
  guardarTerritorio,
  removerCopias,
  removerDaFila,
  copiaDoTerritorio,
} from "@/lib/territorios/offline";
import type { ConfigMapa } from "@/lib/territorios/config";
import { registrarCasasCapitao, registrarTrabalho, type TerritorioCampo } from "../actions";

// Uso sem internet (docs/territorios.md): copia o território da saída e o
// mapa da região para o aparelho, e envia depois os registros feitos sem sinal.

function caixaDoLimite(t: TerritorioCampo): [number, number, number, number] {
  let [o, s, l, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const poligono of t.limite.coordinates)
    for (const anel of poligono)
      for (const [x, y] of anel) {
        o = Math.min(o, x);
        s = Math.min(s, y);
        l = Math.max(l, x);
        n = Math.max(n, y);
      }
  return [o, s, l, n];
}

const quando = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

/** Pede ao service worker que guarde a página /campo-territorio (e os arquivos dela). */
async function guardarPagina() {
  const registro = await navigator.serviceWorker?.getRegistration();
  registro?.active?.postMessage({
    tipo: "guardar-pagina",
    caminho: "/campo-territorio",
  });
}

export function BaixarOffline({
  saida,
  semana,
  territorioId,
  dados,
  config,
}: {
  saida: number;
  semana: string;
  territorioId: string;
  dados: TerritorioCampo;
  config: ConfigMapa;
}) {
  const chave = chaveTerritorio(saida, semana, territorioId);
  const [guardadoEm, setGuardadoEm] = useState<string | null>(null);
  const [progresso, setProgresso] = useState<{
    feito: number;
    total: number;
  } | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    copiaDoTerritorio(chave).then((c) => ativo && setGuardadoEm(c?.salvoEm ?? null));
    return () => {
      ativo = false;
    };
  }, [chave]);

  async function baixar() {
    setErro(null);
    setProgresso({ feito: 0, total: 0 });
    try {
      await guardarTerritorio(chave, dados);
      await guardarPagina();
      await baixarMapa(config.estilo, config.satelite?.url ?? null, caixaDoLimite(dados), (feito, total) =>
        setProgresso({ feito, total }),
      );
      setGuardadoEm((await copiaDoTerritorio(chave))?.salvoEm ?? new Date().toISOString());
    } catch (e) {
      console.error("Erro ao guardar o território no aparelho:", e);
      setErro("Não foi possível guardar tudo. Confira a internet e tente de novo.");
    } finally {
      setProgresso(null);
    }
  }

  async function remover() {
    await removerCopias();
    setGuardadoEm(null);
  }

  return (
    <div className="card space-y-2 p-4">
      <p className="flex items-center gap-2 text-sm font-medium text-slate-900">
        <WifiOff className="size-4 text-primaria-700" /> Sem internet no campo
      </p>
      <p className="text-xs text-slate-500">
        Guarda no aparelho este território e o mapa da região. Sem sinal, abra o Baruk, marque as casas e registre: o
        envio acontece sozinho quando a internet voltar.
        {guardadoEm && ` Guardado em ${quando(guardadoEm)}.`}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={baixar} disabled={progresso !== null} className="btn-secondary py-1.5">
          {progresso ? (
            <Loader2 className="size-4 animate-spin" />
          ) : guardadoEm ? (
            <RefreshCw className="size-4" />
          ) : (
            <CloudDownload className="size-4" />
          )}
          {progresso
            ? progresso.total > 0
              ? `Baixando o mapa… ${progresso.feito}/${progresso.total}`
              : "Guardando…"
            : guardadoEm
              ? "Atualizar a cópia"
              : "Baixar para usar sem internet"}
        </button>
        {guardadoEm && !progresso && (
          <button type="button" onClick={remover} className="btn-secondary py-1.5">
            <Trash2 className="size-4" /> Remover do aparelho
          </button>
        )}
      </div>
      {erro && <p className="text-xs text-red-600">{erro}</p>}
    </div>
  );
}

/** Envia os registros feitos sem internet; mostra quantos estão esperando. */
export function FilaOffline() {
  const [pendentes, setPendentes] = useState(0);
  const [aviso, setAviso] = useState<string | null>(null);

  const enviar = useCallback(async () => {
    let itens = await filaPendente().catch(() => []);
    setPendentes(itens.length);
    if (itens.length === 0 || !navigator.onLine) return;
    const recusados: string[] = [];
    for (const { chave, registro } of itens) {
      const r =
        registro.tipo === "trabalho"
          ? await registrarTrabalho(registro.dados).catch(() => null)
          : await registrarCasasCapitao(registro.compartilhamento, registro.casas).catch(() => null);
      if (r === null) break; // sem conexão de novo: tenta depois
      await removerDaFila(chave);
      if (!r.ok) recusados.push(r.mensagem);
    }
    itens = await filaPendente().catch(() => []);
    setPendentes(itens.length);
    setAviso(
      recusados.length > 0
        ? `Um registro feito sem internet foi recusado: ${recusados[0]}`
        : itens.length === 0
          ? "Registros feitos sem internet foram enviados."
          : null,
    );
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sincroniza com o IndexedDB ao abrir
    void enviar();
    window.addEventListener("online", enviar);
    return () => window.removeEventListener("online", enviar);
  }, [enviar]);

  if (pendentes === 0 && !aviso) return null;
  return (
    <p className="rounded-lg bg-primaria-50 p-3 text-sm text-primaria-800">
      {pendentes > 0
        ? `${pendentes} ${pendentes === 1 ? "registro aguarda" : "registros aguardam"} a internet para ser enviado.`
        : aviso}
    </p>
  );
}
