import { Suspense } from "react";
import Link from "next/link";
import { BookUser, CalendarRange, ClipboardPen, Map as IconeMapa, Server, Settings, ShieldCheck, Users, UsersRound } from "lucide-react";
import { LogoPena } from "@/app/logo-pena";
import { NavLink } from "./nav-link";
import { BotaoSair, RegistrarServiceWorker } from "./service-worker";
import { sair } from "@/app/auth/actions";
import { getPessoa } from "@/lib/pessoa";
import { getAcessos } from "@/lib/permissoes";
import { assistenteDisponivel } from "@/lib/ia/comandos";
import { getAreasDesignacoes } from "@/lib/designacoes/dados";
import { Assistente } from "./_assistente/assistente";
import { BarraLateral } from "./barra-lateral";
import { AREAS_SERVO } from "@/lib/notificacoes/funcoes";
import { ICONE_AREA } from "./_servos/icones";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* Desktop ("lg"): barra lateral fixa; no celular e no tablet, o cabeçalho. */}
      <Suspense fallback={<div className="fixed inset-y-0 left-0 hidden w-64 border-r border-slate-200 bg-white lg:block" />}>
        <MenuLateral />
      </Suspense>
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/80 backdrop-blur lg:hidden">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          {/* @container: com muitos ícones no celular (ex.: área própria de um servo), sobra
              pouco espaço e o nome some, ficando só a pena. */}
          <Link href="/" className="@container flex min-w-0 flex-1 items-center gap-2 font-semibold">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primaria-600 text-dourado">
              <LogoPena className="size-5" />
            </span>
            {/* Baruk em cima e a congregação embaixo (a partir de "sm"). */}
            <span className="hidden min-w-0 flex-col leading-tight @[6rem]:flex">
              <span>Baruk</span>
              <Suspense>
                <NomeCongregacao />
              </Suspense>
            </span>
          </Link>
          <Suspense fallback={<div className="skeleton h-8 w-40" />}>
            <MenuUsuario />
          </Suspense>
        </div>
      </header>
      {/* Com o assistente de voz, espaço embaixo para o botão flutuante não cobrir o fim da página.
          Página com data-tela-cheia (ex.: Territórios) usa toda a largura. */}
      <div className="flex flex-1 flex-col lg:pl-64">
        <main
          className={`mx-auto w-full max-w-5xl flex-1 has-data-tela-cheia:max-w-none has-data-tela-cheia:md:py-6 px-4 py-6 sm:px-6 sm:py-10 ${assistenteDisponivel() ? "pb-24 sm:pb-24" : ""}`}
        >
          {children}
        </main>
      </div>
      <Suspense>
        <Assistente />
      </Suspense>
      <RegistrarServiceWorker />
    </>
  );
}

async function MenuLateral() {
  const { pessoa } = await getPessoa();
  const acessos = await getAcessos();
  const congregacao = pessoa?.congregacao;

  return (
    <BarraLateral
      menu={{
        congregacao: congregacao ? { nome: congregacao.nome, numero: congregacao.id } : null,
        usuario: pessoa?.nome ?? (acessos.adminInstalacao ? "Administrador" : "Sem cadastro"),
        temCadastro: Boolean(pessoa),
        secretario: acessos.secretario,
        administracao: acessos.secretario
          ? null
          : acessos.coordenador
            ? "completa"
            : acessos.superintendenteServico
              ? "funcoes"
              : null,
        adminInstalacao: acessos.adminInstalacao,
        superintendente: acessos.superintendente,
        registros: acessos.registros,
        areasServo: acessos.areasServo,
        sorteioDesignacoes: (await getAreasDesignacoes()).size > 0,
        territorios: acessos.territorios,
      }}
    />
  );
}

async function NomeCongregacao() {
  const { pessoa } = await getPessoa();
  if (!pessoa?.congregacao) return null;

  return (
    <span className="hidden truncate text-xs font-normal text-slate-500 sm:block">{pessoa.congregacao.nome}</span>
  );
}

async function MenuUsuario() {
  const { pessoa } = await getPessoa();
  const {
    secretario,
    coordenador,
    superintendenteServico,
    adminInstalacao,
    superintendente,
    registros,
    areasServo,
    territorios,
  } = await getAcessos();

  // No celular os itens mostram só o ícone (o nome fica para leitores de tela
  // e na dica ao passar o mouse); a partir de "sm" aparece o nome.
  return (
    <nav className="flex items-center gap-1 text-sm sm:gap-2">
      {pessoa && (
        <NavLink href="/horas" ativoEm={["/horas", "/publicador"]} title="Meu Relatório">
          <ClipboardPen className="size-4" />
          <span className="sr-only sm:not-sr-only">Meu Relatório</span>
        </NavLink>
      )}
      {pessoa && (
        <NavLink href="/designacoes" title="Designações">
          <CalendarRange className="size-4" />
          <span className="sr-only sm:not-sr-only">Designações</span>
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
      {territorios && (
        <NavLink href="/territorios" title="Territórios">
          <IconeMapa className="size-4" />
          <span className="sr-only">Territórios</span>
        </NavLink>
      )}
      {superintendente && (
        <NavLink href="/grupo" title="Meu Grupo">
          <UsersRound className="size-4" />
          <span className="sr-only sm:not-sr-only">Meu Grupo</span>
        </NavLink>
      )}
      {/* Áreas próprias dos servos (para o secretário, abas da Visão Congregacional). */}
      {!secretario &&
        AREAS_SERVO.filter((a) => areasServo.includes(a.servo)).map((a) => {
          const Icone = ICONE_AREA[a.servo];
          return (
            <NavLink key={a.servo} href={a.href} title={a.rotulo}>
              <Icone className="size-4" />
              <span className="sr-only">{a.rotulo}</span>
            </NavLink>
          );
        })}
      {secretario && (
        <NavLink href="/secretario" title="Visão Congregacional">
          <Users className="size-4" />
          <span className="sr-only sm:not-sr-only">Visão Congregacional</span>
        </NavLink>
      )}
      {/* O secretário vê a administração no fim de Pessoas da Congregação. */}
      {(coordenador || superintendenteServico) && !secretario && (
        <NavLink href="/administracao" title="Administração">
          <ShieldCheck className="size-4" />
          <span className="sr-only">Administração</span>
        </NavLink>
      )}
      {adminInstalacao && (
        <NavLink href="/instalacao" title="Instalação">
          <Server className="size-4" />
          <span className="sr-only">Instalação</span>
        </NavLink>
      )}
      <NavLink href="/configuracoes" title="Configurações">
        <Settings className="size-4" />
        <span className="sr-only">Configurações</span>
      </NavLink>
      <span className="hidden max-w-40 truncate px-2 text-slate-500 lg:inline">
        {pessoa?.nome ?? (adminInstalacao ? "Administrador" : (
          <span className="text-amber-600" title="Este login não está ligado a um cadastro ativo">
            Sem cadastro
          </span>
        ))}
      </span>
      <form action={sair}>
        <BotaoSair />
      </form>
    </nav>
  );
}
