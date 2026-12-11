"use client";

import { createContext, useContext, useState } from "react";
import { PencilLine } from "lucide-react";

// Estado "editando" de uma semana nas páginas das reuniões: a programação (que
// abre o editor) e os controles da semana (evento e horários, no fim da página)
// compartilham a mesma chave, para os controles só aparecerem com a edição ativa.

const Contexto = createContext<[boolean, (v: boolean) => void] | null>(null);

export function EdicaoSemana({ children }: { children: React.ReactNode }) {
  const estado = useState(false);
  return <Contexto value={estado}>{children}</Contexto>;
}

/** Fora de um `EdicaoSemana` cai num estado próprio, como era antes. */
export function useEditando(): [boolean, (v: boolean) => void] {
  const compartilhado = useContext(Contexto);
  const local = useState(false);
  return compartilhado ?? local;
}

/** Mostra o conteúdo só com a edição ativa (ou sempre, se `sempre`). */
export function SoEditando({ sempre = false, children }: { sempre?: boolean; children: React.ReactNode }) {
  const [editando] = useEditando();
  return editando || sempre ? children : null;
}

/** Provedor só quando `ativo` (várias semanas: cada uma com a sua edição). */
export function EdicaoSemanaSe({ ativo, children }: { ativo: boolean; children: React.ReactNode }) {
  return ativo ? <EdicaoSemana>{children}</EdicaoSemana> : <>{children}</>;
}

/** "Editar designações" na base da página (semana que já tem designações); some durante a edição. */
export function BotaoEditarSemana() {
  const [editando, setEditando] = useEditando();
  if (editando) return null;
  return (
    <button
      type="button"
      onClick={() => setEditando(true)}
      className="btn-secondary h-11 shrink-0 gap-1.5 px-3 text-sm"
    >
      <PencilLine className="size-4" />
      Editar designações
    </button>
  );
}
