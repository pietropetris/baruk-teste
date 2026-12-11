"use client";

import { useActionState, useId, useRef, useState } from "react";
import { CircleAlert, CircleCheck, LoaderCircle, MapPin, Save, Search, Siren, UserRoundSearch, X } from "lucide-react";
import { chaveNome } from "@/lib/importacao/tipos";
import { UFS, type Contato } from "@/lib/types";
import { salvarContato, type ContatoState } from "./contato-actions";

const initialState: ContatoState = { status: "idle" };

/** Pessoa ativa da congregação que pode ser escolhida como contato de emergência. */
export type MembroContato = {
  id: string;
  nome: string;
  telefone: string | null;
};

const PARENTESCOS = ["Cônjuge", "Pai", "Mãe", "Filho(a)", "Irmão(ã)", "Avô(ó)", "Tio(a)", "Amigo(a)"];

/**
 * Card de telefone, endereço e contato de emergência na ficha da pessoa.
 * `ultimaAlteracao` vem pronta do servidor ("15/04/2026 – 6 meses atrás").
 */
export function ContatoForm({
  pessoaId,
  contato,
  membros,
  ultimaAlteracao,
}: {
  pessoaId: string;
  contato: Contato | null;
  membros: MembroContato[];
  ultimaAlteracao: string | null;
}) {
  const nomeEmergencia = useRef<HTMLInputElement>(null);
  const telefoneEmergencia = useRef<HTMLInputElement>(null);
  const testemunha = useRef<HTMLInputElement>(null);
  const [semTelefone, setSemTelefone] = useState<string | null>(null);

  /** Preenche nome, telefone e "É Testemunha de Jeová"; o parentesco fica como está. */
  function escolherMembro(m: MembroContato) {
    if (nomeEmergencia.current) nomeEmergencia.current.value = m.nome;
    if (telefoneEmergencia.current) telefoneEmergencia.current.value = m.telefone ?? "";
    if (testemunha.current) testemunha.current.checked = true;
    setSemTelefone(m.telefone ? null : m.nome);
    if (!m.telefone) telefoneEmergencia.current?.focus();
  }

  const [state, formAction, pending] = useActionState(salvarContato, initialState);
  // Após um erro, o formulário volta com o que foi enviado (não com o salvo).
  const v = state.status === "erro" ? state.valores : undefined;
  const inicial = (campo: Exclude<keyof Contato, "endereco_atualizado_em" | "emergencia_testemunha">) =>
    v ? v[campo] : (contato?.[campo] ?? "");
  // Remonta os campos ao voltar um erro ou ao salvar (valores novos do servidor).
  const chave = JSON.stringify(v ?? contato);

  return (
    <form action={formAction} className="space-y-6" key={chave}>
      <input type="hidden" name="pessoa_id" value={pessoaId} />

      <div role="group" aria-labelledby="titulo-endereco" className="space-y-4">
        <div className="flex items-start gap-3">
          <MapPin className="mt-0.5 size-5 shrink-0 text-primaria-600" />
          <span className="text-sm">
            <span id="titulo-endereco" className="block font-medium text-slate-900">
              Telefone e endereço
            </span>
            <span className="block text-slate-500">
              {ultimaAlteracao
                ? `Última alteração do endereço feita em ${ultimaAlteracao}`
                : "Endereço ainda não informado."}
            </span>
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-6">
          <Campo id="telefone" rotulo="Telefone ou celular" classe="sm:col-span-3">
            <input
              id="telefone"
              name="telefone"
              type="tel"
              inputMode="tel"
              maxLength={30}
              placeholder="(47) 99999-9999"
              defaultValue={inicial("telefone")}
              className="input"
            />
          </Campo>
          <Campo id="cep" rotulo="CEP" classe="sm:col-span-3">
            <input
              id="cep"
              name="cep"
              inputMode="numeric"
              maxLength={9}
              placeholder="00000-000"
              defaultValue={inicial("cep")}
              className="input"
            />
          </Campo>
          <Campo id="logradouro" rotulo="Rua / avenida" classe="sm:col-span-4">
            <input
              id="logradouro"
              name="logradouro"
              maxLength={200}
              defaultValue={inicial("logradouro")}
              className="input"
            />
          </Campo>
          <Campo id="numero" rotulo="Número" classe="sm:col-span-2">
            <input id="numero" name="numero" maxLength={20} defaultValue={inicial("numero")} className="input" />
          </Campo>
          <Campo id="complemento" rotulo="Complemento" classe="sm:col-span-3">
            <input
              id="complemento"
              name="complemento"
              maxLength={100}
              placeholder="Apto, bloco, referência"
              defaultValue={inicial("complemento")}
              className="input"
            />
          </Campo>
          <Campo id="bairro" rotulo="Bairro" classe="sm:col-span-3">
            <input id="bairro" name="bairro" maxLength={100} defaultValue={inicial("bairro")} className="input" />
          </Campo>
          <Campo id="cidade" rotulo="Cidade" classe="sm:col-span-4">
            <input id="cidade" name="cidade" maxLength={100} defaultValue={inicial("cidade")} className="input" />
          </Campo>
          <Campo id="uf" rotulo="Estado" classe="sm:col-span-2">
            <select id="uf" name="uf" defaultValue={inicial("uf")} className="input">
              <option value="">—</option>
              {UFS.map((uf) => (
                <option key={uf} value={uf}>
                  {uf}
                </option>
              ))}
            </select>
          </Campo>
        </div>
      </div>

      <div role="group" aria-labelledby="titulo-emergencia" className="space-y-4 border-t border-slate-200 pt-5">
        <div className="flex items-start gap-3">
          <Siren className="mt-0.5 size-5 shrink-0 text-rose-600" />
          <span className="text-sm">
            <span id="titulo-emergencia" className="block font-medium text-slate-900">
              Contato de emergência
            </span>
            <span className="block text-slate-500">Quem avisar em caso de necessidade.</span>
          </span>
        </div>

        <SeletorMembro membros={membros} onEscolher={escolherMembro} />

        <div className="grid gap-4 sm:grid-cols-6">
          <Campo id="emergencia_nome" rotulo="Nome completo" classe="sm:col-span-6">
            <input
              ref={nomeEmergencia}
              id="emergencia_nome"
              name="emergencia_nome"
              maxLength={120}
              autoComplete="off"
              defaultValue={inicial("emergencia_nome")}
              className="input"
            />
          </Campo>
          <Campo id="emergencia_telefone" rotulo="Telefone" classe="sm:col-span-3">
            <input
              ref={telefoneEmergencia}
              id="emergencia_telefone"
              name="emergencia_telefone"
              type="tel"
              inputMode="tel"
              maxLength={30}
              placeholder="(47) 99999-9999"
              defaultValue={inicial("emergencia_telefone")}
              onChange={() => setSemTelefone(null)}
              className="input"
            />
            {semTelefone && (
              <p className="text-xs text-amber-700">{semTelefone} não tem telefone cadastrado. Informe aqui.</p>
            )}
          </Campo>
          <Campo id="emergencia_parentesco" rotulo="Parentesco" classe="sm:col-span-3">
            <input
              id="emergencia_parentesco"
              name="emergencia_parentesco"
              list="parentescos"
              maxLength={50}
              placeholder="Ex.: Cônjuge"
              defaultValue={inicial("emergencia_parentesco")}
              className="input"
            />
            <datalist id="parentescos">
              {PARENTESCOS.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </Campo>
        </div>

        <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm text-slate-700 select-none">
          <input
            ref={testemunha}
            type="checkbox"
            name="emergencia_testemunha"
            defaultChecked={v ? v.emergencia_testemunha : (contato?.emergencia_testemunha ?? false)}
            className="size-4 accent-primaria-600"
          />
          É Testemunha de Jeová
        </label>
      </div>

      {state.status !== "idle" && state.mensagem && (
        <p
          role={state.status === "erro" ? "alert" : "status"}
          className={`flex items-center gap-2 text-sm ${state.status === "erro" ? "text-red-700" : "text-emerald-700"}`}
        >
          {state.status === "erro" ? (
            <CircleAlert className="size-4 shrink-0" />
          ) : (
            <CircleCheck className="size-4 shrink-0" />
          )}
          {state.mensagem}
        </p>
      )}

      <button type="submit" disabled={pending} className="btn-primary">
        {pending ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
        {pending ? "Salvando…" : "Salvar contatos"}
      </button>
    </form>
  );
}

/** Botão "Selecionar pessoa da congregação" com busca pelo nome. */
function SeletorMembro({ membros, onEscolher }: { membros: MembroContato[]; onEscolher: (m: MembroContato) => void }) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const id = useId();
  const filtrados = membros.filter((m) => chaveNome(m.nome).includes(chaveNome(busca)));

  if (!aberto) {
    return (
      <button type="button" onClick={() => setAberto(true)} className="btn-secondary">
        <UserRoundSearch className="size-4" />
        Selecionar pessoa da congregação
      </button>
    );
  }

  return (
    <div className="rounded-lg border border-slate-200">
      <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2">
        <Search className="size-4 shrink-0 text-slate-400" />
        <input
          id={`${id}-busca`}
          type="text"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => {
            // Enter na busca não envia o formulário.
            if (e.key === "Enter") e.preventDefault();
            if (e.key === "Escape") setAberto(false);
          }}
          placeholder="Buscar pelo nome"
          aria-label="Buscar pessoa da congregação"
          autoFocus
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent py-1 text-sm outline-none placeholder:text-slate-400"
        />
        <button
          type="button"
          onClick={() => setAberto(false)}
          aria-label="Fechar"
          className="flex size-7 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="size-4" />
        </button>
      </div>
      <ul className="max-h-60 overflow-y-auto p-1">
        {filtrados.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">Ninguém encontrado.</li>}
        {filtrados.map((m) => (
          <li key={m.id}>
            <button
              type="button"
              onClick={() => {
                onEscolher(m);
                setAberto(false);
                setBusca("");
              }}
              className="flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm transition hover:bg-slate-50"
            >
              <span className="text-slate-800">{m.nome}</span>
              <span className="shrink-0 text-xs text-slate-500">{m.telefone ?? "sem telefone"}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Campo({
  id,
  rotulo,
  classe,
  children,
}: {
  id: string;
  rotulo: string;
  classe?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`space-y-1.5 ${classe ?? ""}`}>
      <label htmlFor={id} className="label">
        {rotulo}
      </label>
      {children}
    </div>
  );
}
