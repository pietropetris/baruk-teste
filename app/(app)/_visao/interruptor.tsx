"use client";

/**
 * Interruptor liga/desliga no estilo do iPhone: trilho verde da primária
 * quando ligado e botão branco que desliza. Use no lugar de caixas de
 * marcação em preferências que valem na hora.
 */
export function Interruptor({
  ligado,
  aoMudar,
  rotulo,
  desativado,
  id,
}: {
  ligado: boolean;
  aoMudar: (ligado: boolean) => void;
  /** Nome lido pelos leitores de tela (quando não há <label htmlFor>). */
  rotulo?: string;
  desativado?: boolean;
  id?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={ligado}
      aria-label={rotulo}
      disabled={desativado}
      onClick={() => aoMudar(!ligado)}
      className={`relative inline-flex h-[31px] w-[51px] shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 focus-visible:ring-4 focus-visible:ring-primaria-500/30 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 ${
        ligado ? "bg-primaria-600" : "bg-slate-200"
      }`}
    >
      {/* Botão sempre branco, também no modo escuro. */}
      <span
        aria-hidden
        className={`size-[27px] rounded-full bg-[#fff] shadow-[0_2px_4px_rgb(0_0_0/0.2),0_0_1px_rgb(0_0_0/0.15)] transition-transform duration-200 ease-out ${
          ligado ? "translate-x-5" : "translate-x-0"
        }`}
      />
    </button>
  );
}
