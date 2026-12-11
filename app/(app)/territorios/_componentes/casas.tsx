"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import type { Polygon } from "geojson";
import { Ban, Download, House, Loader2, Plus, Trash2, TriangleAlert } from "lucide-react";
import { buscarOsm, buscarVida, type Candidata, type FontesCasas } from "@/lib/territorios/importar";
import type { Territorio } from "@/lib/territorios/tipos";
import { EditorPredio, type ItemUnidade } from "./editor-predio";
import {
  definirNaoVisitar,
  excluirImoveis,
  importarLote,
  salvarImovel,
  salvarUnidades,
  terminarImportacao,
  type Imovel,
  type ImovelState,
  type ResultadoLote,
} from "../actions";

// Painéis das casas de um território (migração 030; ver docs/territorios.md).
// O mapa (mapa-territorios.tsx) desenha; aqui ficam os formulários.

/** Título de cada tipo de imóvel (migração 032) e a cor no mapa. */
export const ROTULO_TIPO: Record<Imovel["tipo"], string> = {
  casa: "Casa",
  moradia_irmao: "Moradia de irmão",
  salao: "Salão do Reino",
  predio: "Prédio",
  condominio: "Condomínio",
  unidade: "Unidade",
};

/** Tipos que se escolhem no formulário (a unidade nasce dentro do prédio). */
const TIPOS_ESCOLHA: Imovel["tipo"][] = ["casa", "predio", "condominio", "moradia_irmao", "salao"];

/** Como se desenha o imóvel: retângulo, retângulo inclinado ou polígono (formas complexas). */
export type TipoDesenhoCasa = "rectangle" | "angled-rectangle" | "polygon";

// Azul cheio = casa de irmão; roxo = Salão do Reino; prédio = borda azul e condomínio = borda verde-água, ambos com o interior normal.
export const COR_TIPO = {
  moradia_irmao: "#2563EB",
  salao: "#7C3AED",
  predio: "#2563EB",
  condominio: "#14B8A6",
} as const;

export const ROTULO_ORIGEM: Record<Imovel["origem"], string> = {
  manual: "Desenhada à mão",
  osm: "OpenStreetMap",
  vida_google: "VIDA (Google)",
  vida_microsoft: "VIDA (Microsoft)",
  vida_osm: "VIDA (OpenStreetMap)",
};

/** Resumo e botões das casas no cartão do território. */
export function ResumoCasas({
  imoveis,
  carregando,
  erro,
  onAdicionar,
  onImportar,
  somenteLeitura = false,
}: {
  imoveis: Imovel[];
  carregando: boolean;
  erro: string | null;
  onAdicionar: () => void;
  onImportar: () => void;
  somenteLeitura?: boolean;
}) {
  // Unidades e condomínios não contam como casas (o prédio conta como uma).
  const casas = imoveis.filter((i) => i.tipo !== "unidade" && i.tipo !== "condominio");
  const naoVisitar = casas.filter((i) => i.nao_visitar).length;
  const moradias = casas.filter((i) => i.tipo === "moradia_irmao").length;
  const saloes = casas.filter((i) => i.tipo === "salao").length;
  const predios = casas.filter((i) => i.tipo === "predio").length;
  const unidades = imoveis.filter((i) => i.tipo === "unidade").length;
  const condominios = imoveis.filter((i) => i.tipo === "condominio").length;
  return (
    <div className="space-y-2 border-t border-slate-200 pt-3">
      <p className="flex items-center gap-2 text-sm text-slate-700">
        <House className="size-4 text-slate-400" />
        {carregando ? (
          <span className="text-slate-500">Carregando as casas…</span>
        ) : (
          <span>
            {casas.length} {casas.length === 1 ? "casa" : "casas"}
            {naoVisitar > 0 && <span className="text-red-600"> · {naoVisitar} não visitar</span>}
          </span>
        )}
      </p>
      {(predios > 0 || condominios > 0) && (
        <p className="text-xs text-slate-600">
          {predios > 0 &&
            `${predios} ${predios === 1 ? "prédio" : "prédios"} (${unidades} ${unidades === 1 ? "unidade" : "unidades"})`}
          {predios > 0 && condominios > 0 && " · "}
          {condominios > 0 && `${condominios} ${condominios === 1 ? "condomínio" : "condomínios"}`}
        </p>
      )}
      {(moradias > 0 || saloes > 0) && (
        <p className="flex flex-wrap gap-x-3 text-xs text-slate-600">
          {moradias > 0 && (
            <span className="flex items-center gap-1">
              <span className="inline-block size-2.5 rounded-sm" style={{ background: COR_TIPO.moradia_irmao }} />
              {moradias} {moradias === 1 ? "moradia de irmão" : "moradias de irmãos"}
            </span>
          )}
          {saloes > 0 && (
            <span className="flex items-center gap-1">
              <span className="inline-block size-2.5 rounded-sm" style={{ background: COR_TIPO.salao }} />
              {saloes === 1 ? "Salão do Reino" : `${saloes} Salões do Reino`}
            </span>
          )}
        </p>
      )}
      {erro && <p className="text-sm text-red-600">{erro}</p>}
      <div className={somenteLeitura ? "hidden" : "flex gap-2"}>
        <button type="button" onClick={onAdicionar} className="btn-secondary flex-1 px-3">
          <Plus className="size-4" /> Casa
        </button>
        <button type="button" onClick={onImportar} className="btn-secondary flex-1 px-3">
          <Download className="size-4" /> Importar
        </button>
      </div>
      {casas.length > 0 && (
        <p className="text-xs text-slate-500">Toque numa casa no mapa para {somenteLeitura ? "ver" : "editar"}.</p>
      )}
    </div>
  );
}

/**
 * Casa para quem só vê (dirigente de campo e SG, migração 034): título, número,
 * quadra e se é para não visitar; o SG (e SS e servo de territórios) também
 * marca ou tira o "não visitar".
 */
export function DetalheCasa({
  casa,
  divisao,
  podeNaoVisitar,
  onFechar,
  onAlterada,
}: {
  casa: Imovel | null;
  divisao: string | null;
  podeNaoVisitar: boolean;
  onFechar: () => void;
  onAlterada: () => void;
}) {
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  if (!casa) return null;

  function alternar() {
    if (!casa) return;
    setErro(null);
    iniciar(async () => {
      const r = await definirNaoVisitar(casa.id, !casa.nao_visitar);
      if (r.erro) setErro(r.erro);
      else onAlterada();
    });
  }

  return (
    <div className="card space-y-3 p-4">
      <h2 className="text-xl font-bold">{ROTULO_TIPO[casa.tipo]}</h2>
      <p className="text-sm text-slate-600">
        {casa.numero ? `Número ${casa.numero}` : "Sem número"}
        {divisao && ` · ${divisao}`}
      </p>
      {casa.nao_visitar && (
        <p className="flex items-center gap-1.5 text-sm font-medium text-red-600">
          <Ban className="size-4" /> Não visitar
        </p>
      )}
      {podeNaoVisitar && (
        <button type="button" onClick={alternar} disabled={pendente} className="btn-secondary w-full">
          {pendente && <Loader2 className="size-4 animate-spin" />}
          {casa.nao_visitar ? "Tirar “não visitar”" : "Marcar como “não visitar”"}
        </button>
      )}
      {erro && <p className="text-sm text-red-600">{erro}</p>}
      <button type="button" onClick={onFechar} className="btn-secondary w-full">
        Fechar
      </button>
    </div>
  );
}

/** Nova casa (contorno desenhado) ou dados de uma casa existente. */
export function FormCasa({
  territorio,
  casa,
  contorno,
  desenhando,
  podeNaoVisitar,
  divisao,
  tipoDesenho,
  onTipoDesenho,
  onCancelar,
  onSalvo,
  onExcluida,
  unidades,
}: {
  territorio: string;
  casa: Imovel | null;
  /** Unidades dos prédios do território (migração 041). */
  unidades: Imovel[];
  contorno: Polygon | null;
  desenhando: boolean;
  /** Só SS, servo de territórios e SGs criam ou alteram "não visitar" (migração 031). */
  podeNaoVisitar: boolean;
  /** Nome da quadra ou parte da casa, se houver. */
  divisao: string | null;
  tipoDesenho: TipoDesenhoCasa;
  onTipoDesenho: (t: TipoDesenhoCasa) => void;
  onCancelar: () => void;
  onSalvo: () => void;
  onExcluida: () => void;
}) {
  const [tipo, setTipo] = useState<Imovel["tipo"]>(casa?.tipo ?? "casa");
  const unidadesRef = useRef<{ itens: ItemUnidade[]; problema: string | null }>({ itens: [], problema: null });
  const [estado, acao, salvando] = useActionState(
    async (anterior: ImovelState, dados: FormData) => {
      const { itens, problema } = unidadesRef.current;
      const ehPredio = dados.get("tipo") === "predio";
      if (ehPredio && problema) return { status: "erro", mensagem: problema } as ImovelState;
      const r = await salvarImovel(anterior, dados);
      if (r.status !== "sucesso") return r;
      // Prédio: as unidades vão junto, sem precisar abrir o prédio de novo.
      if (ehPredio && r.id && (itens.length > 0 || unidades.some((u) => u.pai_id === r.id))) {
        const u = await salvarUnidades(r.id, itens);
        if (u.erro)
          return {
            status: "erro",
            mensagem: `Prédio salvo, mas as unidades não: ${u.erro}`,
          } as ImovelState;
      }
      onSalvo();
      return r;
    },
    { status: "idle" } as ImovelState,
  );
  const [excluindo, iniciar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  function excluir() {
    if (!casa || !confirm("Excluir esta casa?")) return;
    iniciar(async () => {
      const r = await excluirImoveis(territorio, [casa.id]);
      if (r.erro) setErro(r.erro);
      else onExcluida();
    });
  }

  return (
    <form action={acao} key={casa?.id ?? "nova"} className="card space-y-4 p-4">
      <h2 className="text-xl font-bold">{casa ? ROTULO_TIPO[casa.tipo] : "Nova casa"}</h2>
      <input type="hidden" name="territorio" value={territorio} />
      <input type="hidden" name="id" value={casa?.id ?? ""} />
      <input type="hidden" name="contorno" value={!casa && contorno ? JSON.stringify(contorno) : ""} />

      {casa ? (
        <p className="text-xs text-slate-500">
          {ROTULO_ORIGEM[casa.origem]}
          {divisao && ` · ${divisao}`}
        </p>
      ) : (
        <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
          <div className="flex gap-1 rounded-lg bg-white p-1 shadow-xs">
            {(
              [
                ["rectangle", "Retângulo"],
                ["angled-rectangle", "Inclinado"],
                ["polygon", "Polígono"],
              ] as const
            ).map(([valor, rotulo]) => (
              <button
                key={valor}
                type="button"
                onClick={() => onTipoDesenho(valor)}
                className={`flex-1 rounded-md px-2 py-1 font-medium ${
                  tipoDesenho === valor ? "bg-primaria-600 text-white" : "text-slate-600"
                }`}
              >
                {rotulo}
              </button>
            ))}
          </div>
          <p>
            {contorno && !desenhando
              ? "Casa desenhada. Para refazer, desenhe de novo no mapa."
              : tipoDesenho === "rectangle"
                ? "Toque num canto da casa e depois no canto oposto."
                : tipoDesenho === "polygon"
                  ? "Para formas complexas: toque nos cantos, um por um, e feche tocando de novo no primeiro ponto."
                  : "Toque em dois cantos da frente da casa e depois no fundo dela."}
          </p>
        </div>
      )}

      <label className="block space-y-1 text-sm">
        <span className="label">Tipo</span>
        <select name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value as Imovel["tipo"])} className="input">
          {TIPOS_ESCOLHA.map((t) => (
            <option key={t} value={t}>
              {ROTULO_TIPO[t]}
            </option>
          ))}
        </select>
      </label>
      {tipo === "condominio" && (
        <p className="-mt-2 text-xs text-slate-500">
          Condomínio: só o contorno; as casas dentro dele ficam ligadas a ele sozinhas.
        </p>
      )}
      {(tipo === "predio" || tipo === "condominio") && (
        <label className="block space-y-1 text-sm">
          <span className="label">
            {tipo === "predio" ? "Nome do prédio (opcional)" : "Nome do condomínio (opcional)"}
          </span>
          <input
            name="nome"
            maxLength={60}
            defaultValue={casa?.nome ?? ""}
            placeholder="Ex.: Residencial das Flores"
            className="input"
          />
        </label>
      )}
      <label className="block space-y-1 text-sm">
        <span className="label">Número (opcional)</span>
        <input name="numero" maxLength={30} defaultValue={casa?.numero ?? ""} className="input" />
      </label>
      <input type="hidden" name="nao_visitar_editavel" value={podeNaoVisitar ? "1" : "0"} />
      <label className={`flex items-center gap-2 text-sm ${podeNaoVisitar ? "" : "opacity-70"}`}>
        <input
          type="checkbox"
          name="nao_visitar"
          defaultChecked={casa?.nao_visitar ?? false}
          disabled={!podeNaoVisitar}
          className="size-4"
        />
        <Ban className="size-4 text-red-600" /> Não visitar
      </label>
      {!podeNaoVisitar && (
        <p className="-mt-2 text-xs text-slate-500">
          Só o superintendente de serviço, o servo de territórios e os superintendentes de grupo marcam “não visitar”.
        </p>
      )}

      {tipo === "predio" && (
        <EditorPredio
          unidades={unidades.filter((u) => u.pai_id === casa?.id)}
          aoMudar={(itens, problema) => {
            unidadesRef.current = { itens, problema };
          }}
        />
      )}
      {(estado.status === "erro" || erro) && <p className="text-sm text-red-600">{erro ?? estado.mensagem}</p>}

      <div className="flex gap-2">
        <button type="button" onClick={onCancelar} className="btn-secondary flex-1">
          {casa ? "Fechar" : "Cancelar"}
        </button>
        <button type="submit" disabled={salvando || (!casa && !contorno)} className="btn-primary flex-1">
          {salvando && <Loader2 className="size-4 animate-spin" />}
          Salvar
        </button>
        {casa && (
          <button type="button" onClick={excluir} disabled={excluindo} className="btn-danger" aria-label="Excluir casa">
            {excluindo ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
          </button>
        )}
      </div>
    </form>
  );
}

type Fase = "escolher" | "buscando" | "previa" | "gravando" | "feito";

/** Importar casas da VIDA ou do OpenStreetMap, com prévia no mapa. */
export function PainelImportar({
  territorio,
  fontes,
  onPrevia,
  onFechar,
}: {
  territorio: Territorio;
  fontes: FontesCasas;
  onPrevia: (candidatas: Candidata[] | null) => void;
  onFechar: (importou: boolean) => void;
}) {
  const [fonte, setFonte] = useState<"vida" | "osm">("vida");
  const [areaMinima, setAreaMinima] = useState(20);
  const [fase, setFase] = useState<Fase>("escolher");
  const [progresso, setProgresso] = useState("");
  const [candidatas, setCandidatas] = useState<Candidata[]>([]);
  const [total, setTotal] = useState<ResultadoLote | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function buscar() {
    setErro(null);
    setFase("buscando");
    onPrevia(null);
    try {
      const lista = await (fonte === "vida" ? buscarVida : buscarOsm)(
        territorio.limite,
        fontes,
        areaMinima,
        setProgresso,
      );
      setCandidatas(lista);
      onPrevia(lista);
      setFase("previa");
    } catch (e) {
      console.error("Erro ao buscar casas:", e);
      setErro(e instanceof Error ? e.message : "Não foi possível buscar as casas.");
      setFase("escolher");
    }
  }

  async function gravar() {
    setErro(null);
    setFase("gravando");
    const soma: ResultadoLote = {
      inseridos: 0,
      repetidos: 0,
      fora: 0,
      invalidos: 0,
    };
    const tamanho = 500;
    for (let i = 0; i < candidatas.length; i += tamanho) {
      setProgresso(`Gravando ${Math.min(i + tamanho, candidatas.length)} de ${candidatas.length}…`);
      const lote = candidatas.slice(i, i + tamanho).map((c) => ({ contorno: c.contorno, origem: c.origem }));
      const r = await importarLote(territorio.id, lote);
      if (r.erro || !r.resultado) {
        setErro(`${r.erro ?? "Erro ao gravar."} ${soma.inseridos} casas já foram gravadas.`);
        break;
      }
      for (const k of Object.keys(soma) as (keyof ResultadoLote)[]) soma[k] += r.resultado[k];
    }
    setTotal(soma);
    onPrevia(null);
    await terminarImportacao();
    setFase("feito");
  }

  const porOrigem = candidatas.reduce<Record<string, number>>((acc, c) => {
    acc[c.origem] = (acc[c.origem] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="card space-y-4 p-4">
      <h2 className="text-xl font-bold">Importar casas · Território {territorio.numero}</h2>

      {fase === "escolher" && (
        <>
          <fieldset className="space-y-2 text-sm">
            <legend className="label mb-1">Fonte</legend>
            <label className="flex items-start gap-2">
              <input type="radio" checked={fonte === "vida"} onChange={() => setFonte("vida")} className="mt-1" />
              <span>
                VIDA <span className="text-slate-500">(Google, Microsoft e OpenStreetMap; mais completa)</span>
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input type="radio" checked={fonte === "osm"} onChange={() => setFonte("osm")} className="mt-1" />
              <span>
                OpenStreetMap <span className="text-slate-500">(mais rápido; costuma faltar casas)</span>
              </span>
            </label>
          </fieldset>
          <label className="block space-y-1 text-sm">
            <span className="label">Ignorar construções menores que</span>
            <select value={areaMinima} onChange={(e) => setAreaMinima(Number(e.target.value))} className="input">
              <option value={0}>Nada (trazer todas)</option>
              <option value={10}>10 m²</option>
              <option value={20}>20 m² (galpões e anexos pequenos)</option>
              <option value={40}>40 m²</option>
            </select>
          </label>
          <p className="text-xs text-slate-500">
            A busca acontece no seu aparelho e pode levar alguns segundos. Nada é gravado antes de você confirmar.
          </p>
        </>
      )}

      {(fase === "buscando" || fase === "gravando") && (
        <p className="flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="size-4 animate-spin" /> {progresso}
        </p>
      )}

      {fase === "previa" && (
        <div className="space-y-2 text-sm">
          <p>
            <strong>{candidatas.length}</strong> construções encontradas dentro do território (tracejadas no mapa).
          </p>
          <ul className="text-xs text-slate-500">
            {Object.entries(porOrigem).map(([origem, n]) => (
              <li key={origem}>
                {ROTULO_ORIGEM[origem as Imovel["origem"]]}: {n}
              </li>
            ))}
          </ul>
          <p className="text-xs text-slate-500">Casas que já estão cadastradas no mesmo lugar não são repetidas.</p>
        </div>
      )}

      {fase === "feito" && total && (
        <div className="space-y-1 text-sm">
          <p className="text-primaria-700">{total.inseridos} casas importadas.</p>
          {total.repetidos > 0 && <p className="text-xs text-slate-500">{total.repetidos} já estavam cadastradas.</p>}
          {total.fora + total.invalidos > 0 && (
            <p className="text-xs text-slate-500">
              {total.fora + total.invalidos} ignoradas (fora do território ou inválidas).
            </p>
          )}
        </div>
      )}

      {erro && (
        <p className="flex gap-2 text-sm text-red-600">
          <TriangleAlert className="size-4 shrink-0" />
          {erro}
        </p>
      )}

      <div className="flex gap-2">
        {fase !== "gravando" && (
          <button
            type="button"
            onClick={() => {
              onPrevia(null);
              onFechar(fase === "feito");
            }}
            className="btn-secondary flex-1"
          >
            {fase === "feito" ? "Fechar" : "Cancelar"}
          </button>
        )}
        {fase === "escolher" && (
          <button type="button" onClick={buscar} className="btn-primary flex-1">
            Buscar
          </button>
        )}
        {fase === "previa" && (
          <button type="button" onClick={gravar} disabled={candidatas.length === 0} className="btn-primary flex-1">
            Importar {candidatas.length}
          </button>
        )}
      </div>
    </div>
  );
}
