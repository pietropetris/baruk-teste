"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { CircleAlert, CircleCheck, LoaderCircle, MapPin, Search } from "lucide-react";
import { definirLocalizacao, type LocalizacaoState } from "./actions";

// Localização da congregação (migração 029): busca de lugares com sugestões
// enquanto se digita (API do Photon, MAPA_BUSCA_URL). Só salva um lugar
// escolhido da lista, para não gravar nome ou ponto errado.

type Lugar = {
  id: string;
  nome: string;
  detalhe: string;
  lat: number;
  lon: number;
  /** [oeste, sul, leste, norte] */
  caixa: [number, number, number, number] | null;
};

type FeaturePhoton = {
  geometry: { coordinates: [number, number] };
  properties: {
    osm_type?: string;
    osm_id?: number;
    name?: string;
    city?: string;
    county?: string;
    state?: string;
    country?: string;
    type?: string;
    extent?: [number, number, number, number];
  };
};

function lugarDe(f: FeaturePhoton): Lugar | null {
  const p = f.properties;
  if (!p.name) return null;
  const [lon, lat] = f.geometry.coordinates;
  const detalhe = [p.type !== "city" ? p.city : null, p.state, p.country].filter(Boolean).join(", ");
  // O Photon devolve a extensão como [oeste, norte, leste, sul].
  const e = p.extent;
  return {
    id: `${p.osm_type}${p.osm_id}`,
    nome: p.name,
    detalhe,
    lat,
    lon,
    caixa: e ? [e[0], Math.min(e[1], e[3]), e[2], Math.max(e[1], e[3])] : null,
  };
}

const INICIAL: LocalizacaoState = { status: "idle" };

export function LocalizacaoCongregacao({
  congregacao,
  atual,
  urlBusca,
  podeEditar,
  compacto = false,
}: {
  congregacao: number;
  atual: string | null;
  urlBusca: string;
  podeEditar: boolean;
  /** Na Instalação: só o formulário, sem título. */
  compacto?: boolean;
}) {
  const [editando, setEditando] = useState(false);
  const [estado, acao, salvando] = useActionState(async (prev: LocalizacaoState, dados: FormData) => {
    const r = await definirLocalizacao(prev, dados);
    if (r.status === "sucesso") setEditando(false);
    return r;
  }, INICIAL);

  return (
    <div className={compacto ? "space-y-3" : "card space-y-4 p-5 sm:p-6"}>
      {!compacto && (
        <div>
          <h3 className="text-xl font-bold">Localização da congregação</h3>
          <p className="mt-1 text-sm text-slate-500">
            Município (ou bairro) onde fica a congregação. O mapa de Territórios abre nele.
          </p>
        </div>
      )}

      <div className={compacto ? "flex flex-wrap items-center justify-between gap-x-3 gap-y-2" : "space-y-4"}>
        <p className="flex items-center gap-3 text-sm">
          {compacto && (
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primaria-100 text-primaria-800">
              <MapPin className="size-5" />
            </span>
          )}
          {!compacto && <MapPin className="size-4 shrink-0 text-slate-400" />}
          <span>
            {compacto && <span className="block text-xs text-slate-500">Localização</span>}
            {atual ? (
              <span className="font-medium text-slate-800">{atual}</span>
            ) : (
              <span className="text-amber-700">Não definida</span>
            )}
          </span>
        </p>
        {podeEditar && !editando && (
          <button
            type="button"
            onClick={() => setEditando(true)}
            className={compacto ? "btn-secondary px-3 py-1.5 text-xs" : "btn-secondary"}
          >
            <Search className={compacto ? "size-3.5" : "size-4"} />
            {atual ? "Trocar" : "Definir"}
            {!compacto && " localização"}
          </button>
        )}
      </div>

      {estado.status !== "idle" && !editando && <Aviso estado={estado} />}

      {podeEditar && editando && (
        <FormularioBusca
          congregacao={congregacao}
          urlBusca={urlBusca}
          acao={acao}
          salvando={salvando}
          estado={estado}
          temAtual={Boolean(atual)}
          fechar={() => setEditando(false)}
        />
      )}
    </div>
  );
}

function FormularioBusca({
  congregacao,
  urlBusca,
  acao,
  salvando,
  estado,
  temAtual,
  fechar,
}: {
  congregacao: number;
  urlBusca: string;
  acao: (dados: FormData) => void;
  salvando: boolean;
  estado: LocalizacaoState;
  temAtual: boolean;
  fechar: () => void;
}) {
  const id = useId();
  const [texto, setTexto] = useState("");
  const [sugestoes, setSugestoes] = useState<Lugar[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [falhaBusca, setFalhaBusca] = useState(false);
  const [destaque, setDestaque] = useState(-1);
  const [escolhido, setEscolhido] = useState<Lugar | null>(null);
  const [aberta, setAberta] = useState(false);
  const campo = useRef<HTMLInputElement>(null);

  // Busca com espera de 300 ms após a última tecla; cancela a anterior.
  useEffect(() => {
    const termo = texto.trim();
    if (escolhido || termo.length < 3) return;
    const controle = new AbortController();
    const espera = setTimeout(async () => {
      setBuscando(true);
      setFalhaBusca(false);
      try {
        const params = new URLSearchParams({ q: termo, limit: "8" });
        for (const camada of ["city", "district", "locality", "county"]) params.append("layer", camada);
        const r = await fetch(`${urlBusca}/api/?${params}`, {
          signal: controle.signal,
        });
        if (!r.ok) throw new Error(String(r.status));
        const dados = (await r.json()) as { features: FeaturePhoton[] };
        const vistos = new Set<string>();
        const lista = dados.features
          .map(lugarDe)
          .filter((l): l is Lugar => l !== null && !vistos.has(l.id) && Boolean(vistos.add(l.id)));
        setSugestoes(lista);
        setDestaque(lista.length ? 0 : -1);
        setAberta(true);
      } catch (e) {
        if ((e as Error).name !== "AbortError") {
          setFalhaBusca(true);
          setSugestoes([]);
        }
      } finally {
        if (!controle.signal.aborted) setBuscando(false);
      }
    }, 300);
    return () => {
      clearTimeout(espera);
      controle.abort();
    };
  }, [texto, escolhido, urlBusca]);

  function escolher(l: Lugar) {
    setEscolhido(l);
    setTexto(l.detalhe ? `${l.nome}, ${l.detalhe}` : l.nome);
    setAberta(false);
    setSugestoes([]);
  }

  function teclas(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!aberta || sugestoes.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setDestaque((d) => (d + 1) % sugestoes.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setDestaque((d) => (d - 1 + sugestoes.length) % sugestoes.length);
    } else if (e.key === "Enter" && destaque >= 0) {
      e.preventDefault();
      escolher(sugestoes[destaque]);
    } else if (e.key === "Escape") {
      setAberta(false);
    }
  }

  const termoCurto = texto.trim().length < 3;
  const listaId = `${id}-lista`;

  return (
    <form action={acao} className="space-y-3">
      <input type="hidden" name="congregacao" value={congregacao} />
      <input type="hidden" name="nome" value={escolhido ? texto : ""} />
      <input type="hidden" name="lat" value={escolhido?.lat ?? ""} />
      <input type="hidden" name="lon" value={escolhido?.lon ?? ""} />
      <input type="hidden" name="caixa" value={escolhido?.caixa ? JSON.stringify(escolhido.caixa) : ""} />

      <div className="relative">
        <label htmlFor={`${id}-busca`} className="label">
          Município ou bairro
        </label>
        <div className="relative mt-1.5">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input
            ref={campo}
            id={`${id}-busca`}
            role="combobox"
            aria-expanded={aberta && sugestoes.length > 0}
            aria-controls={listaId}
            aria-autocomplete="list"
            autoComplete="off"
            autoFocus
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              setEscolhido(null);
              if (e.target.value.trim().length < 3) {
                setSugestoes([]);
                setAberta(false);
              }
            }}
            onKeyDown={teclas}
            onFocus={() => sugestoes.length && setAberta(true)}
            onBlur={() => setTimeout(() => setAberta(false), 150)}
            placeholder="Digite o nome da cidade"
            className="input pl-9"
          />
          {buscando && (
            <LoaderCircle className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-slate-400" />
          )}
        </div>

        {aberta && !escolhido && !termoCurto && (
          <ul
            id={listaId}
            role="listbox"
            className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
          >
            {sugestoes.length === 0 ? (
              <li className="px-3 py-2 text-sm text-slate-500">Nenhum lugar encontrado.</li>
            ) : (
              sugestoes.map((l, i) => (
                <li
                  key={l.id}
                  role="option"
                  aria-selected={i === destaque}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => escolher(l)}
                  onMouseEnter={() => setDestaque(i)}
                  className={`cursor-pointer px-3 py-2 text-sm ${i === destaque ? "bg-primaria-50" : ""}`}
                >
                  <span className="font-medium text-slate-900">{l.nome}</span>
                  {l.detalhe && <span className="block text-xs text-slate-500">{l.detalhe}</span>}
                </li>
              ))
            )}
          </ul>
        )}
      </div>

      <p className="text-xs text-slate-500">
        {falhaBusca
          ? "Não foi possível buscar agora. Confira a internet e tente de novo."
          : escolhido
            ? "Lugar escolhido. Toque em Salvar."
            : "Digite pelo menos 3 letras e escolha um lugar da lista."}
      </p>

      {estado.status === "erro" && <Aviso estado={estado} />}

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={!escolhido || salvando} className="btn-primary">
          {salvando && <LoaderCircle className="size-4 animate-spin" />}
          Salvar
        </button>
        <button type="button" onClick={fechar} disabled={salvando} className="btn-secondary">
          Cancelar
        </button>
        {temAtual && (
          <button
            type="submit"
            name="remover"
            value="1"
            formNoValidate
            disabled={salvando}
            className="btn-danger ml-auto"
          >
            Remover
          </button>
        )}
      </div>
    </form>
  );
}

function Aviso({ estado }: { estado: LocalizacaoState }) {
  const ok = estado.status === "sucesso";
  return (
    <p className={`flex items-center gap-2 text-sm ${ok ? "text-primaria-700" : "text-red-600"}`}>
      {ok ? <CircleCheck className="size-4" /> : <CircleAlert className="size-4" />}
      {estado.mensagem}
    </p>
  );
}
