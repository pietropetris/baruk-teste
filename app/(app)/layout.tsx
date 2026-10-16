import { Suspense } from "react";
import Link from "next/link";
import { Bell, BookUser, ClipboardPen, LogOut, Users, UsersRound } from "lucide-react";
import { LogoPena } from "@/app/logo-pena";
import { NavLink } from "./nav-link";
import { sair } from "@/app/auth/actions";
import { getPessoa } from "@/lib/pessoa";
import { canaisNotificacao } from "@/lib/notificacoes/config";
import { getAcessos } from "@/lib/permissoes";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="flex min-w-0 items-center gap-2 font-semibold">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primaria-600 text-dourado">
              <LogoPena className="size-6" />
            </span>
            <span>Baruk</span>
            <Suspense>
              <NomeCongregacao />
            </Suspense>
          </Link>
          <Suspense fallback={<div className="skeleton h-8 w-40" />}>
            <MenuUsuario />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
        {children}
      </main>
    </>
  );
}

async function NomeCongregacao() {
  const { pessoa } = await getPessoa();
  if (!pessoa?.congregacao) return null;

  return (
    <span className="hidden truncate font-normal text-slate-500 sm:inline">
      – {pessoa.congregacao.nome}
    </span>
  );
}

async function MenuUsuario() {
  const { pessoa } = await getPessoa();
  const { secretario, superintendente, registros } = await getAcessos();
  const canais = canaisNotificacao();

  // No celular os itens mostram só o ícone (o nome fica para leitores de tela
  // e na dica ao passar o mouse); a partir de "sm" aparece o nome.
  return (
    <nav className="flex items-center gap-1 text-sm sm:gap-2">
      {pessoa && (
        <NavLink href="/publicador" title="Meu Relatório">
          <ClipboardPen className="size-4" />
          <span className="sr-only sm:not-sr-only">Meu Relatório</span>
        </NavLink>
      )}
      {pessoa && !secretario && (
        <NavLink href="/registros" title={registros === "proprio" ? "Meu Registro" : "Registros"}>
          <BookUser className="size-4" />
          <span className="sr-only sm:not-sr-only">
            {registros === "proprio" ? "Meu Registro" : "Registros"}
          </span>
        </NavLink>
      )}
      {superintendente && (
        <NavLink href="/grupo" title="Meu Grupo">
          <UsersRound className="size-4" />
          <span className="sr-only sm:not-sr-only">Meu Grupo</span>
        </NavLink>
      )}
      {secretario && (
        <NavLink href="/secretario" title="Visão Congregacional">
          <Users className="size-4" />
          <span className="sr-only sm:not-sr-only">Visão Congregacional</span>
        </NavLink>
      )}
      {pessoa && (canais.push || canais.email) && (
        <NavLink href="/notificacoes" title="Notificações">
          <Bell className="size-4" />
          <span className="sr-only">Notificações</span>
        </NavLink>
      )}
      <span className="hidden max-w-40 truncate px-2 text-slate-500 md:inline">
        {pessoa?.nome ?? (
          <span className="text-amber-600" title="Este login não está ligado a um cadastro ativo">
            Sem cadastro
          </span>
        )}
      </span>
      <form action={sair}>
        <button
          type="submit"
          title="Sair"
          className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
        >
          <LogOut className="size-4" />
          <span className="hidden sm:inline">Sair</span>
        </button>
      </form>
    </nav>
  );
}
