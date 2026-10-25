// Tema claro ou escuro (Configurações → Aparência). A escolha fica no
// aparelho (localStorage), como as outras preferências de exibição; o
// <html data-tema="escuro"> troca a paleta (app/globals.css).

export type PreferenciaTema = "claro" | "escuro" | "automatico";

export const CHAVE_TEMA = "baruk-tema";

/** Evento disparado nesta aba quando a preferência muda. */
export const EVENTO_TEMA = "baruk-tema";

/**
 * Roda no <head> antes da página aparecer (app/layout.tsx), para não piscar
 * o tema claro. Sem escolha salva, fica o claro.
 */
export const SCRIPT_TEMA = `(function(){try{var p=localStorage.getItem("${CHAVE_TEMA}");var e=p==="escuro"||(p==="automatico"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.tema=e?"escuro":"claro";}catch(_){}})();`;

export function lerPreferencia(): PreferenciaTema {
  try {
    const p = localStorage.getItem(CHAVE_TEMA);
    if (p === "escuro" || p === "automatico") return p;
  } catch {
    // Sem acesso ao armazenamento (navegação privada etc.): fica o claro.
  }
  return "claro";
}

function sistemaEscuro(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/** Aplica a preferência no <html>. */
export function aplicarTema(preferencia: PreferenciaTema = lerPreferencia()) {
  const escuro = preferencia === "escuro" || (preferencia === "automatico" && sistemaEscuro());
  document.documentElement.dataset.tema = escuro ? "escuro" : "claro";
}

export function salvarPreferencia(preferencia: PreferenciaTema) {
  try {
    localStorage.setItem(CHAVE_TEMA, preferencia);
  } catch {
    // Vale só até recarregar a página.
  }
  aplicarTema(preferencia);
  window.dispatchEvent(new Event(EVENTO_TEMA));
}
