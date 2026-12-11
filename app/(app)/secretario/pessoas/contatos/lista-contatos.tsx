"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Copy, CopyCheck, FileUp, MapPin, Phone, Search, Siren } from "lucide-react";
import { linhaEmergencia, linhasEndereco, temEmergencia, textoPessoa, type PessoaContato } from "@/lib/contatos/lista";
import { CopiarBotao } from "../../../_visao/copiar-botao";
import { Interruptor } from "../../../_visao/interruptor";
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
  const [busca, setBusca] = useState("");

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

  const termo = busca.trim().toLowerCase();
  const visiveis = termo ? pessoas.filter((p) => p.nome.toLowerCase().includes(termo)) : pessoas;
  const comContato = pessoas.filter((p) => p.contato?.telefone || linhasEndereco(p.contato).length > 0).length;

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Lista de contatos</h1>
          <p className="mt-1 text-base text-slate-500">
            {pessoas.length} {pessoas.length === 1 ? "pessoa ativa" : "pessoas ativas"} · {comContato} com telefone ou
            endereço
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setExportando(true)}
            className="hidden h-12 items-center gap-2 rounded-xl border-2 border-primaria-700 bg-white px-5 text-base font-bold text-primaria-900 transition hover:bg-primaria-50 sm:inline-flex"
          >
            <FileUp className="size-5" />
            Exportar lista
          </button>
          <MenuAcoes
            rotulo="Ações da lista de contatos"
            itens={[
              {
                rotulo: "Copiar múltiplos",
                icone: CopyCheck,
                onSelect: () => setSelecionando(true),
              },
            ]}
          />
        </div>
      </div>
      <button
        type="button"
        onClick={() => setExportando(true)}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-primaria-700 bg-white text-base font-bold text-primaria-900 transition hover:bg-primaria-50 sm:hidden"
      >
        <FileUp className="size-5" />
        Exportar lista
      </button>

      {exportando && (
        <ExportarContatos
          pessoas={pessoas.map((p) => ({ id: p.id, nome: p.nome }))}
          emergenciaInicial={!ocultarEmergencia}
          onFechar={() => setExportando(false)}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <label className="flex cursor-pointer items-center gap-3 text-base font-medium text-slate-800 select-none">
          <Interruptor ligado={ocultarEmergencia} aoMudar={alternarOcultar} rotulo="Ocultar contatos de emergência" />
          Ocultar contatos de emergência
        </label>
        <div className="relative w-full sm:w-72 lg:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-slate-500" />
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar pessoa"
            aria-label="Buscar pessoa"
            className="input h-12 rounded-xl pl-12 text-base"
          />
        </div>
      </div>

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
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visiveis.length === 0 && (
            <li className="card p-8 text-center text-sm text-slate-500 md:col-span-2 xl:col-span-3">
              Ninguém encontrado.
            </li>
          )}
          {visiveis.map((p) => (
            <li
              key={p.id}
              className={`card overflow-hidden rounded-3xl ${
                p.contato?.telefone || linhasEndereco(p.contato).length > 0 ? "md:col-span-2 xl:col-span-3" : ""
              }`}
            >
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
    <div className="min-w-0 flex-1 space-y-2 text-base">
      <p className="text-lg leading-tight font-bold text-slate-900">
        {selecionando ? (
          p.nome
        ) : (
          <Link href={`/secretario/pessoas/${p.id}`} className="hover:text-primaria-700 hover:underline">
            {p.nome}
          </Link>
        )}
      </p>
      {p.grupo && <p className="text-base text-slate-500">{p.grupo}</p>}
      {c?.telefone && (
        <p className="flex items-center gap-3 text-slate-800">
          <Phone className="size-5 shrink-0 text-slate-600" />
          <a href={`tel:${c.telefone.replace(/[^\d+]/g, "")}`} className="hover:underline">
            {c.telefone}
          </a>
        </p>
      )}
      {endereco.length > 0 && (
        <p className="flex items-start gap-3 text-slate-800">
          <MapPin className="mt-0.5 size-5 shrink-0 text-slate-600" />
          <span>
            {endereco.map((l) => (
              <span key={l} className="block">
                {l}
              </span>
            ))}
          </span>
        </p>
      )}
      {vazio && <p className="pt-1 text-slate-400">Sem telefone nem endereço cadastrados.</p>}
      {comEmergencia && temEmergencia(c) && (
        <p className="flex items-start gap-3 rounded-xl bg-rose-100 px-4 py-3 text-rose-900">
          <Siren className="mt-0.5 size-5 shrink-0 text-rose-600" />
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
        className={`flex cursor-pointer items-start gap-3 p-5 transition ${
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
    <div className="flex items-start gap-3 p-5">
      {conteudo}
      <span>
        <CopiarBotao caixa valor={textoPessoa(p, comEmergencia)} rotulo={`contatos de ${p.nome}`} />
      </span>
    </div>
  );
}
