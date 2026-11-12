import { Suspense, cache } from "react";
import Link from "next/link";
import { LogoPena } from "@/app/logo-pena";
import { RegistrarServiceWorker } from "./service-worker";
import { getPessoa } from "@/lib/pessoa";
import { getAcessos } from "@/lib/permissoes";
import { assistenteDisponivel } from "@/lib/ia/comandos";
import { getAreasDesignacoes } from "@/lib/designacoes/dados";
import { Assistente } from "./_assistente/assistente";
import { getAreaLembretes } from "@/lib/notificacoes/servos";
import { BarraLateral } from "./barra-lateral";
import { MenuCelular } from "./menu-celular";
import type { MenuLateral } from "./menu-itens";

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
          <Suspense fallback={<div className="skeleton h-9 w-40" />}>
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

/** Menu do login atual (memoizado: barra lateral e cabeçalho usam o mesmo). */
const carregarMenu = cache(async (): Promise<MenuLateral> => {
  const { pessoa } = await getPessoa();
  const acessos = await getAcessos();
  const congregacao = pessoa?.congregacao;
  return {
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
    lembretes: await getAreaLembretes(),
    sorteioDesignacoes: (await getAreasDesignacoes()).size > 0,
    territorios: acessos.territorios,
    registrarTerritorio: pessoa ? await temTerritorioParaRegistrar() : false,
  };
});

async function MenuLateral() {
  return <BarraLateral menu={await carregarMenu()} />;
}

async function NomeCongregacao() {
  const { pessoa } = await getPessoa();
  if (!pessoa?.congregacao) return null;

  return (
    <span className="hidden truncate text-xs font-normal text-slate-500 sm:block">{pessoa.congregacao.nome}</span>
  );
}

async function MenuUsuario() {
  return <MenuCelular menu={await carregarMenu()} />;
}

/** O login dirige uma saída com território designado e ainda sem trabalho concluído registrado. */
async function temTerritorioParaRegistrar() {
  const { supabase } = await getPessoa();
  const [dirigente, capitao] = await Promise.all([
    supabase.rpc("meu_territorio_campo"),
    supabase.rpc("meus_compartilhamentos"),
  ]);
  const comoDirigente =
    !dirigente.error &&
    ((dirigente.data ?? []) as { trabalho: { concluida?: boolean } | null; sem_campo?: boolean }[]).some(
      (d) => !d.trabalho?.concluida && !d.sem_campo,
    );
  return comoDirigente || (!capitao.error && (capitao.data ?? []).length > 0);
}
