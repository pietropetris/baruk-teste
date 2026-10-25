import type { Metadata } from "next";
import Link from "next/link";
import { Documento, Lista, Secao } from "../_documentos/documento";

export const metadata: Metadata = { title: "Termos de uso" };

// Termos de uso (versão preliminar). Ao mudar o texto, atualize a data.
const ULTIMA_ALTERACAO = "25/10/2026";

export default function TermosPage() {
  return (
    <Documento
      titulo="Termos de uso"
      ultimaAlteracao={ULTIMA_ALTERACAO}
      aviso={
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Versão preliminar: o Baruk ainda está em desenvolvimento e testes, e estes termos podem mudar antes da
          distribuição para outras congregações.
        </p>
      }
    >
      <Secao titulo="1. Sobre o Baruk">
        <p>
          O Baruk é um aplicativo gratuito, sem fins lucrativos, independente e não oficial. Não é um produto da
          organização das Testemunhas de Jeová nem é endossado por ela. Usar ou não um app desse tipo é decisão
          de cada congregação.
        </p>
      </Secao>

      <Secao titulo="2. Quem pode usar">
        <Lista>
          <li>Pessoas convidadas pela própria congregação; não há cadastro aberto.</li>
          <li>O login é pessoal e intransferível. Mantenha a sua senha em sigilo.</li>
        </Lista>
      </Secao>

      <Secao titulo="3. Uso adequado">
        <Lista>
          <li>Informe dados verdadeiros no seu relatório.</li>
          <li>
            Use as informações de outras pessoas que o app mostrar apenas para as atividades da congregação e
            não as repasse a terceiros.
          </li>
          <li>Não tente acessar dados sem permissão nem atrapalhar o funcionamento do app.</li>
        </Lista>
      </Secao>

      <Secao titulo="4. Responsabilidades">
        <Lista>
          <li>A congregação responde pelos dados que registra e por quem recebe acesso.</li>
          <li>
            Quem administra a instalação cuida do funcionamento, das atualizações e das cópias de segurança.
          </li>
          <li>
            Os recursos com inteligência artificial podem errar: confira sempre o que foi preenchido antes de
            salvar ou enviar.
          </li>
        </Lista>
      </Secao>

      <Secao titulo="5. Sem garantias">
        <p>
          O Baruk é oferecido como está, sem garantia de funcionamento contínuo ou livre de erros. Os
          desenvolvedores não se responsabilizam por perdas decorrentes do uso. A congregação pode exportar os
          seus registros a qualquer momento (PDF, planilha CSV ou JSON).
        </p>
      </Secao>

      <Secao titulo="6. Formulários oficiais">
        <p>
          Os formulários oficiais (como o S-21 e o S-88) são preenchidos a partir dos modelos fornecidos pela
          própria congregação. O Baruk não distribui esses formulários.
        </p>
      </Secao>

      <Secao titulo="7. Código aberto">
        <p>
          O Baruk será distribuído como software livre, sob a licença AGPL-3.0: qualquer pessoa poderá estudar,
          modificar e redistribuir o código, mantendo a mesma licença.
        </p>
      </Secao>

      <Secao titulo="8. Mudanças e encerramento">
        <p>
          Estes termos podem mudar; a data no topo indica a última alteração. A congregação pode deixar de usar
          o Baruk quando quiser, levando os seus registros pelas exportações.
        </p>
      </Secao>

      <Secao titulo="9. Privacidade e contato">
        <p>
          Veja{" "}
          <Link href="/privacidade" className="font-medium text-primaria-600 hover:underline">
            Como o Baruk usa seus dados
          </Link>
          . Dúvidas sobre o uso do app na sua congregação: fale com o secretário.
        </p>
      </Secao>
    </Documento>
  );
}
