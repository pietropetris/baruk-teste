"use client";

import { apta, ROTULO_REGRA, type PessoaDesignavel, type Regra } from "@/lib/designacoes/tipos";

/**
 * Lista de pessoas para uma designação: só quem pode (regra), na ordem dada.
 * A pessoa já escolhida continua na lista mesmo que não possa mais (ex.:
 * cadastro desativado), marcada, para não sumir sem aviso.
 */
export function EscolherPessoa({
  pessoas,
  regra,
  valor,
  aoMudar,
  rotulo,
  vazio = "A designar",
  detalhe,
  className = "",
}: {
  pessoas: PessoaDesignavel[];
  regra: Regra;
  valor: string | null;
  aoMudar: (id: string | null) => void;
  /** Para leitores de tela. */
  rotulo: string;
  vazio?: string;
  /** Texto extra por pessoa (ex.: "1 parte, 10 min"). */
  detalhe?: (p: PessoaDesignavel) => string | undefined;
  className?: string;
}) {
  const opcoes = pessoas.filter((p) => apta(p, regra) || p.id === valor);
  return (
    <select
      value={valor ?? ""}
      onChange={(e) => aoMudar(e.target.value || null)}
      aria-label={rotulo}
      title={`Só ${ROTULO_REGRA[regra]}`}
      className={`input px-2.5 py-1.5 ${className}`}
    >
      <option value="">{vazio}</option>
      {opcoes.map((p) => {
        const extra = apta(p, regra) ? detalhe?.(p) : "não pode esta parte";
        return (
          <option key={p.id} value={p.id}>
            {p.nome}
            {extra ? ` — ${extra}` : ""}
          </option>
        );
      })}
    </select>
  );
}

/** Nome de quem foi designado (ou "A designar"). */
export function nomeDe(pessoas: PessoaDesignavel[], id: string | null | undefined): string | null {
  if (!id) return null;
  return pessoas.find((p) => p.id === id)?.nome ?? "Cadastro indisponível";
}
