"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Copy, CopyCheck, FileUp, MapPin, Phone, Siren } from "lucide-react";
import {
  linhaEmergencia,
  linhasEndereco,
  temEmergencia,
  textoPessoa,
  type PessoaContato,
} from "@/lib/contatos/lista";
import { CopiarBotao } from "../../../_visao/copiar-botao";
import { MenuAcoes } from "../../../_visao/menu-acoes";
import { ExportarContatos } from "./exportar-contatos";

const CHAVE_OCULTAR = "baruk:ocultar-emergencia";

/**
 * Lista de contatos: nome, telefone e endereço de cada pessoa ativa e, abaixo,
 * o contato de emergência. Copiar uma pessoa (botão) ou várias (menu ⋮).
 */
export function ListaContatos({ pessoas }: { pessoas: PessoaContato[] }) {
  const [ocultarEmergencia, setOcultarEmergencia] = useState(false);
  const [selecionando, setSelecionando] = useState(false);
  const [selecionadas, setSelecionadas] = useState<Set<string>>(new Set());
  const [copiadas, setCopiadas] = useState(false);
  const [exportando, setExportando] = useState(false);

  // Preferência do aparelho: lembra se os contatos de emergência ficam ocultos.
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- lê o localStorage só no navegador
      setOcultarEmergencia(localStorage.getItem(CHAVE_OCULTAR) === "1");
    } catch {}
  }, []);

  useEffect(() => {
    if (!copiadas) return;
    const t = setTimeout(() => setCopiadas(false), 1800);
    return () => clearTimeout(t);
  }, [copiadas]);

  function alternarOcultar(valor: boolean) {
    setOcultarEmergencia(valor);
    try {
      localStorage.setItem(CHAVE_OCULTAR, valor ? "1" : "0");
    } catch {}
  }

  function alternar(id: string) {
    setSelecionadas((s) => {
      const nova = new Set(s);
      if (nova.has(id)) nova.delete(id);
      else nova.add(id);
      return nova;
    });
  }

  async function copiarSelecionadas() {
    const texto = pessoas
      .filter((p) => selecionadas.has(p.id))
      .map((p) => textoPessoa(p, !ocultarEmergencia))
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(texto);
      setCopiadas(true);
    } catch {
      // Clipboard indisponível (ex.: HTTP fora do localhost).
    }
  }

  function sairDaSelecao() {
    setSelecionando(false);
    setSelecionadas(new Set());
  }

  const comContato = pessoas.filter((p) => p.contato?.telefone || linhasEndereco(p.contato).length > 0).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Lista de contatos</h1>
          <p className="mt-1 text-sm text-slate-500">
            {pessoas.length} {pessoas.length === 1 ? "pessoa ativa" : "pessoas ativas"} · {comContato} com
            telefone ou endereço
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setExportando(true)} className="btn-secondary">
            <FileUp className="size-4" />
            Exportar lista
          </button>
          <MenuAcoes
            rotulo="Ações da lista de contatos"
            itens={[{ rotulo: "Copiar múltiplos", icone: CopyCheck, onSelect: () => setSelecionando(true) }]}
          />
        </div>
      </div>

      {exportando && (
        <ExportarContatos
          pessoas={pessoas.map((p) => ({ id: p.id, nome: p.nome }))}
          emergenciaInicial={!ocultarEmergencia}
          onFechar={() => setExportando(false)}
        />
      )}

      <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm text-slate-700 select-none">
        <input
          type="checkbox"
          checked={ocultarEmergencia}
          onChange={(e) => alternarOcultar(e.target.checked)}
          className="size-4 accent-primaria-600"
        />
        Ocultar contatos de emergência
      </label>

      {selecionando && (
        <div className="sticky top-[4.25rem] z-10 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-primaria-200 bg-primaria-50 px-4 py-2.5 text-sm text-primaria-900 shadow-sm">
          <span className="font-medium">{selecionadas.size} selecionada(s)</span>
          <button
            type="button"
            onClick={() => setSelecionadas(new Set(pessoas.map((p) => p.id)))}
            className="font-medium text-primaria-700 hover:underline"
          >
            Marcar todas
          </button>
          <button
            type="button"
            onClick={() => setSelecionadas(new Set())}
            className="font-medium text-primaria-700 hover:underline"
          >
            Desmarcar
          </button>
          <span className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={copiarSelecionadas}
              disabled={selecionadas.size === 0}
              className="btn-primary py-2"
            >
              {copiadas ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copiadas ? "Copiado!" : "Copiar selecionadas"}
            </button>
            <button type="button" onClick={sairDaSelecao} className="btn-secondary py-2">
              Cancelar
            </button>
          </span>
        </div>
      )}

      {pessoas.length === 0 ? (
        <div className="card p-10 text-center text-sm text-slate-500">Nenhuma pessoa ativa.</div>
      ) : (
        <ul className="card divide-y divide-slate-100 overflow-hidden">
          {pessoas.map((p) => (
            <li key={p.id}>
              <Cartao
                pessoa={p}
                comEmergencia={!ocultarEmergencia}
                selecionando={selecionando}
                selecionada={selecionadas.has(p.id)}
                onAlternar={() => alternar(p.id)}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Cartao({
  pessoa: p,
  comEmergencia,
  selecionando,
  selecionada,
  onAlternar,
}: {
  pessoa: PessoaContato;
  comEmergencia: boolean;
  selecionando: boolean;
  selecionada: boolean;
  onAlternar: () => void;
}) {
  const c = p.contato;
  const endereco = linhasEndereco(c);
  const vazio = !c?.telefone && endereco.length === 0;

  const conteudo = (
    <div className="min-w-0 flex-1 space-y-1.5 text-sm">
      <p className="font-medium text-slate-900">
        {selecionando ? (
          p.nome
        ) : (
          <Link href={`/secretario/pessoas/${p.id}`} className="hover:text-primaria-700 hover:underline">
            {p.nome}
          </Link>
        )}
        {p.grupo && <span className="ml-2 text-xs font-normal text-slate-400">{p.grupo}</span>}
      </p>
      {c?.telefone && (
        <p className="flex items-center gap-2 text-slate-700">
          <Phone className="size-3.5 shrink-0 text-slate-400" />
          <a href={`tel:${c.telefone.replace(/[^\d+]/g, "")}`} className="hover:underline">
            {c.telefone}
          </a>
        </p>
      )}
      {endereco.length > 0 && (
        <p className="flex items-start gap-2 text-slate-700">
          <MapPin className="mt-0.5 size-3.5 shrink-0 text-slate-400" />
          <span>
            {endereco.map((l) => (
              <span key={l} className="block">
                {l}
              </span>
            ))}
          </span>
        </p>
      )}
      {vazio && <p className="text-slate-400">Sem telefone nem endereço cadastrados.</p>}
      {comEmergencia && temEmergencia(c) && (
        <p className="flex items-start gap-2 rounded-lg bg-rose-50/70 px-2.5 py-1.5 text-rose-900">
          <Siren className="mt-0.5 size-3.5 shrink-0 text-rose-500" />
          <span>
            <span className="font-medium">Emergência:</span> {linhaEmergencia(c)}
          </span>
        </p>
      )}
    </div>
  );

  if (selecionando) {
    return (
      <label
        className={`flex cursor-pointer items-start gap-3 px-4 py-3.5 transition sm:px-5 ${
          selecionada ? "bg-primaria-50/60" : "hover:bg-slate-50"
        }`}
      >
        <input
          type="checkbox"
          checked={selecionada}
          onChange={onAlternar}
          className="mt-0.5 size-4 shrink-0 accent-primaria-600"
        />
        {conteudo}
      </label>
    );
  }

  return (
    <div className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
      {conteudo}
      <span className="pt-0.5">
        <CopiarBotao valor={textoPessoa(p, comEmergencia)} rotulo={`contatos de ${p.nome}`} />
      </span>
    </div>
  );
}
