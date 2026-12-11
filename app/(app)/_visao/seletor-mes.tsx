import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { rotuloMesTitulo } from "@/lib/mes";

/**
 * Seletor de mês (‹ Setembro de 2026 ›): largura total no celular, com as
 * setas nos cantos; compacto em telas maiores. `proximo` nulo = não há mês
 * seguinte (o mês em andamento é o último).
 */
export function SeletorMes({
  mes,
  anterior,
  proximo,
  solto = false,
}: {
  mes: string;
  anterior: string;
  proximo: string | null;
  /** Setas em botões brancos próprios, sem o cartão em volta. */
  solto?: boolean;
}) {
  const botao =
    "flex size-9 shrink-0 items-center justify-center rounded-lg text-primaria-600 transition hover:bg-primaria-50";
  const botaoSolto =
    "card flex size-11 shrink-0 items-center justify-center text-primaria-700 transition hover:bg-primaria-50";

  if (solto) {
    return (
      <div className="flex w-full items-center gap-2 sm:w-auto">
        <Link href={anterior} className={botaoSolto} aria-label="Mês anterior">
          <ChevronLeft className="size-5" />
        </Link>
        <span className="min-w-0 flex-1 text-center text-base font-semibold whitespace-nowrap sm:min-w-44 sm:flex-none">
          {rotuloMesTitulo(mes)}
        </span>
        {proximo ? (
          <Link href={proximo} className={botaoSolto} aria-label="Próximo mês">
            <ChevronRight className="size-5" />
          </Link>
        ) : (
          <span className={`${botaoSolto} pointer-events-none opacity-40`} aria-hidden>
            <ChevronRight className="size-5" />
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="card flex w-full items-center justify-between gap-1 p-1 sm:w-fit">
      <Link href={anterior} className={botao} aria-label="Mês anterior">
        <ChevronLeft className="size-5" />
      </Link>
      <span className="min-w-36 px-2 text-center text-sm font-medium">{rotuloMesTitulo(mes)}</span>
      {proximo ? (
        <Link href={proximo} className={botao} aria-label="Próximo mês">
          <ChevronRight className="size-5" />
        </Link>
      ) : (
        <span className={`${botao} pointer-events-none opacity-30`} aria-hidden>
          <ChevronRight className="size-5" />
        </span>
      )}
    </div>
  );
}
