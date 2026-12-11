"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { LocateFixed, Monitor, Moon, Sun, SunMoon, type LucideIcon } from "lucide-react";
import {
  calcularSol,
  EVENTO_TEMA,
  lerAlternado,
  lerAlternadoBruto,
  lerPreferencia,
  salvarAlternado,
  salvarPreferencia,
  type ConfigAlternado,
  type PreferenciaTema,
} from "@/lib/tema";

/** Localização da congregação (Territórios), usada para o nascer e o pôr do sol. */
export type LocalDoSol = { nome: string; lat: number; lon: number };

const OPCOES: {
  valor: PreferenciaTema;
  rotulo: string;
  descricao: string;
  icone: LucideIcon;
}[] = [
  { valor: "claro", rotulo: "Claro", descricao: "Fundo marfim", icone: Sun },
  {
    valor: "escuro",
    rotulo: "Escuro",
    descricao: "Mais confortável à noite",
    icone: Moon,
  },
  {
    valor: "automatico",
    rotulo: "Automático",
    descricao: "Segue o aparelho",
    icone: Monitor,
  },
  {
    valor: "alternado",
    rotulo: "Alternado",
    descricao: "Claro de dia, escuro à noite",
    icone: SunMoon,
  },
];

function assinar(aoMudar: () => void) {
  window.addEventListener(EVENTO_TEMA, aoMudar);
  window.addEventListener("storage", aoMudar);
  return () => {
    window.removeEventListener(EVENTO_TEMA, aoMudar);
    window.removeEventListener("storage", aoMudar);
  };
}

const paraTexto = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const deTexto = (t: string) => {
  const m = /^(\d{2}):(\d{2})$/.exec(t);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** Escolha entre tema claro, escuro, o do aparelho ou alternado (por horários ou pelo sol). */
export function Aparencia({ local }: { local: LocalDoSol | null }) {
  const atual = useSyncExternalStore(assinar, lerPreferencia, () => null);

  return (
    <section className="card rounded-3xl p-6">
      <h2 className="text-xl font-bold">Aparência</h2>
      <p className="mt-1 text-base text-slate-500">Vale para este aparelho.</p>
      <div role="radiogroup" aria-label="Tema" className="mt-4 grid gap-3">
        {OPCOES.map((o) => {
          const marcado = atual === o.valor;
          const Icone = o.icone;
          return (
            <button
              key={o.valor}
              type="button"
              role="radio"
              aria-checked={marcado}
              onClick={() => salvarPreferencia(o.valor)}
              className={`flex items-center gap-4 rounded-xl border-2 px-5 py-4 text-left transition ${
                marcado
                  ? "border-primaria-700 bg-primaria-100"
                  : "border-slate-200 hover:border-slate-300 hover:bg-slate-50"
              }`}
            >
              <Icone className={`size-6 shrink-0 ${marcado ? "text-primaria-800" : "text-slate-600"}`} />
              <span>
                <span className="block text-base font-bold text-slate-900">{o.rotulo}</span>
                <span className="block text-sm text-slate-500">{o.descricao}</span>
              </span>
            </button>
          );
        })}
      </div>
      {atual === "alternado" && <AjusteAlternado local={local} />}
    </section>
  );
}

/** Como o "alternado" decide: horários escolhidos ou nascer e pôr do sol do lugar. */
function AjusteAlternado({ local }: { local: LocalDoSol | null }) {
  // Texto guardado (estável entre renders) → configuração.
  const bruto = useSyncExternalStore(assinar, lerAlternadoBruto, () => null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const config = useMemo(() => lerAlternado(), [bruto]);
  const [erroLocal, setErroLocal] = useState<string | null>(null);
  const [buscando, setBuscando] = useState(false);

  const mudar = (parte: Partial<ConfigAlternado>) => salvarAlternado({ ...config, ...parte });

  // O sol precisa de um lugar: o da congregação, se houver, ou o do aparelho.
  const lat = config.lat ?? local?.lat ?? null;
  const lon = config.lon ?? local?.lon ?? null;
  const doAparelho = config.lat != null && !(local && config.lat === local.lat && config.lon === local.lon);
  const sol = useMemo(() => (lat != null && lon != null ? calcularSol(lat, lon) : null), [lat, lon]);

  function escolherSol() {
    // Sem lugar guardado, parte do da congregação (se houver).
    mudar({
      modo: "sol",
      lat: config.lat ?? local?.lat ?? null,
      lon: config.lon ?? local?.lon ?? null,
    });
  }

  function usarAparelho() {
    setErroLocal(null);
    if (!("geolocation" in navigator)) {
      setErroLocal("Este aparelho não informa a localização.");
      return;
    }
    setBuscando(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setBuscando(false);
        mudar({ modo: "sol", lat: p.coords.latitude, lon: p.coords.longitude });
      },
      () => {
        setBuscando(false);
        setErroLocal("Não foi possível obter a localização. Confira a permissão do navegador.");
      },
      { timeout: 15_000, maximumAge: 3_600_000 },
    );
  }

  const modoSol = config.modo === "sol";
  const opcao = (marcado: boolean) =>
    `rounded-xl border px-4 py-3 text-left text-sm transition ${
      marcado ? "border-primaria-400 bg-primaria-50" : "border-slate-200 hover:bg-slate-50"
    }`;

  return (
    <div className="mt-4 space-y-3 border-t border-slate-200 pt-4">
      <p className="text-sm font-medium text-slate-900">Quando fica escuro</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div
          role="radio"
          aria-checked={!modoSol}
          tabIndex={0}
          onClick={() => mudar({ modo: "horarios" })}
          className={`${opcao(!modoSol)} cursor-pointer`}
        >
          <span className="block font-medium text-slate-900">Nos horários que eu escolher</span>
          <span className="mt-2 flex flex-wrap items-center gap-2 text-slate-600" onClick={(e) => e.stopPropagation()}>
            Escuro das
            <input
              type="time"
              value={paraTexto(config.de)}
              onChange={(e) => {
                const m = deTexto(e.target.value);
                if (m !== null) mudar({ modo: "horarios", de: m });
              }}
              aria-label="Começa o escuro às"
              className="input w-auto py-1"
            />
            às
            <input
              type="time"
              value={paraTexto(config.ate)}
              onChange={(e) => {
                const m = deTexto(e.target.value);
                if (m !== null) mudar({ modo: "horarios", ate: m });
              }}
              aria-label="Termina o escuro às"
              className="input w-auto py-1"
            />
          </span>
        </div>
        <div
          role="radio"
          aria-checked={modoSol}
          tabIndex={0}
          onClick={escolherSol}
          className={`${opcao(modoSol)} cursor-pointer`}
        >
          <span className="block font-medium text-slate-900">Pelo nascer e pôr do sol</span>
          <span className="mt-1 block text-slate-600">
            {sol ? (
              <>
                Hoje: nasce às {paraTexto(sol.nascer)} e se põe às {paraTexto(sol.por)}.
              </>
            ) : lat != null ? (
              "Hoje não há nascer ou pôr do sol neste lugar; vale o horário escolhido."
            ) : (
              "Precisa de um lugar para calcular."
            )}
          </span>
          <span className="mt-0.5 block text-xs text-slate-500">
            {lat == null
              ? "A congregação ainda não tem localização cadastrada."
              : doAparelho
                ? "Lugar: localização deste aparelho."
                : `Lugar: ${local?.nome ?? "congregação"}.`}
          </span>
        </div>
      </div>
      {modoSol && (
        <div className="space-y-1">
          <button type="button" onClick={usarAparelho} disabled={buscando} className="btn-secondary py-1.5 text-sm">
            <LocateFixed className="size-4" />
            {buscando ? "Buscando…" : "Usar a localização deste aparelho"}
          </button>
          {local && doAparelho && (
            <button
              type="button"
              onClick={() => mudar({ lat: local.lat, lon: local.lon })}
              className="ml-3 text-sm font-medium text-primaria-700 hover:underline"
            >
              Voltar para {local.nome}
            </button>
          )}
          {erroLocal && <p className="text-xs text-red-600">{erroLocal}</p>}
          <p className="text-xs text-slate-500">O lugar e os horários ficam só neste aparelho; nada é enviado.</p>
        </div>
      )}
    </div>
  );
}
