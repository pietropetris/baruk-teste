import type { Metadata } from "next";
import Link from "next/link";
import { Documento, Lista, Secao } from "../_documentos/documento";

export const metadata: Metadata = { title: "Como o Baruk usa seus dados" };

// Política de privacidade. Ao mudar o que o app guarda ou envia, atualize o
// texto e a data abaixo.
const ULTIMA_ALTERACAO = "11/12/2026";

export default function PrivacidadePage() {
  return (
    <Documento titulo="Como o Baruk usa seus dados" ultimaAlteracao={ULTIMA_ALTERACAO}>
      <p>
        O Baruk é um aplicativo gratuito e independente, sem vínculo oficial com a organização das Testemunhas
        de Jeová, usado pela sua congregação para organizar os relatórios de serviço de campo e outros
        registros congregacionais. Este texto explica, em linguagem simples, quais dados o app guarda, quem
        pode vê-los e como pedir a exclusão.
      </p>

      <Secao titulo="1. Quem é responsável pelos dados">
        <Lista>
          <li>
            A <strong>congregação</strong> decide quais dados registrar e é a responsável por eles (a
            controladora, nos termos da Lei Geral de Proteção de Dados, Lei 13.709/2018). Cada congregação usa
            uma instalação do Baruk em contas de hospedagem escolhidas por ela.
          </li>
          <li>
            O <strong>administrador da instalação</strong> mantém o app funcionando. Ele não tem acesso, pelo
            app, aos relatórios, registros ou contatos das congregações.
          </li>
          <li>Os desenvolvedores do Baruk não recebem nem guardam dados de nenhuma congregação.</li>
        </Lista>
      </Secao>

      <Secao titulo="2. Quais dados são guardados">
        <Lista>
          <li>
            <strong>Cadastro:</strong> nome, sexo, datas de nascimento e de batismo, esperança, designação
            (publicador, servo ministerial ou ancião), serviço de tempo integral, grupo de campo, funções no app
            e designações como servo de contas, servo de publicações ou administrador da conta bancária.
          </li>
          <li>
            <strong>Relatórios mensais:</strong> participação no ministério, horas, horas de abono (LDC, só de
            pioneiros regulares), estudos bíblicos e as observações que você escrever.
          </li>
          <li>
            <strong>Observações do secretário</strong> no seu Registro de Publicador.
          </li>
          <li>
            <strong>Contatos</strong>, se a congregação os registrar: telefone, endereço e contato de emergência.
          </li>
          <li>
            <strong>Login:</strong> seu e-mail e a data do último acesso. A senha é guardada de forma cifrada pelo
            serviço de autenticação; ninguém da congregação consegue vê-la.
          </li>
          <li>
            <strong>Notificações</strong>, só se você ativar: o endereço de envio do seu aparelho e as suas
            escolhas de avisos e horários (incluindo silêncio e pausa). Os avisos de eventos e de designações trazem o nome do evento ou das suas próprias partes, e a lista dos avisos enviados a você fica visível só para você. Nos lembretes das funções (depósito, fechamento, auditoria e
            inventário de publicações), também quando cada aviso saiu e se você o marcou como feito. Os valores
            das contas e o inventário não passam pelo Baruk.
          </li>
          <li>
            <strong>Assistência às reuniões:</strong> apenas os totais de cada reunião, sem nomes.
          </li>
          <li>
            <strong>Designações:</strong> quem faz cada parte das reuniões, quem dirige as saídas de campo, os
            grupos de limpeza do Salão e quem são os indicadores, o som e o microfone volante; e quem são os
            editores de designações.
          </li>
          <li>
            <strong>Para as designações:</strong> as famílias (quem é da mesma família, para as partes feitas em
            dupla) e, se for o caso, uma situação que limita ou impede partes nas reuniões. Essa situação só a
            comissão de serviço vê; quem monta as designações vê apenas que a pessoa não recebe partes ou recebe
            poucas, nunca o motivo.
          </li>
          <li>
            <strong>Territórios:</strong> os limites dos territórios, as quadras ou partes, as casas e construções
            (contorno, número, observações, se é moradia de irmão, Salão do Reino, prédio ou condomínio e se é para não visitar; nos prédios, o número de cada apartamento), qual
            território foi designado a cada saída de campo e o que o dirigente registrou: o território trabalhado, o
            estado de cada casa (feito ou não encontrado), as quadras dadas como feitas (com quantas casas ficaram
            feitas, não encontradas e pendentes), o motivo de ter trabalhado outro território e quem dirigiu a saída. Não se guarda o nome dos moradores. A ficha de cada pessoa guarda também se ela é
            “dirigente de campo” (só o secretário vê e muda).
          </li>
          <li>Os pedidos de exclusão de dados feitos pelo app.</li>
        </Lista>
      </Secao>

      <Secao titulo="3. O que fica só no seu aparelho">
        <Lista>
          <li>
            O diário de <strong>Registrar horas</strong>: não vai para o servidor e nem o secretário o vê. Se os
            dados do navegador forem apagados, ele também é; use “Exportar” no menu da tela para guardar uma cópia.
          </li>
          <li>A escolha de tema (claro ou escuro) e algumas preferências de exibição.</li>
          <li>Uma cópia da tela Registrar horas, para abrir sem internet.</li>
          <li>
            Se o dirigente de campo tocar em “Baixar para usar sem internet”: uma cópia do território da saída
            (limite, quadras e casas, sem as observações) e do mapa da região, além dos registros feitos sem
            internet, que esperam no aparelho até serem enviados. “Remover do aparelho” apaga tudo isso.
          </li>
          <li>
            O cartão do território em PDF é montado no próprio aparelho; as casas marcadas como “não visitar”
            aparecem em vermelho, sem o motivo.
          </li>
        </Lista>
      </Secao>

      <Secao titulo="4. Quem pode ver o quê">
        <Lista>
          <li>Você: o seu relatório e o seu registro.</li>
          <li>O superintendente do seu grupo: os relatórios e registros do grupo.</li>
          <li>
            A comissão de serviço (coordenador, secretário e superintendente de serviço): os registros da
            congregação.
          </li>
          <li>O secretário: todos os dados da congregação. Só ele vê os contatos.</li>
          <li>As observações do secretário não aparecem para o próprio publicador.</li>
          <li>
            Todos da congregação: as designações (reuniões, campo, limpeza, indicadores e som), com o nome de quem
            faz cada uma. Para mostrar só quem pode cada parte, quem monta as designações vê também se a pessoa é
            irmão ou irmã, se é batizada, se é servo ministerial ou ancião, a família e se recebe partes (sem o
            motivo) — nada além disso do cadastro.
          </li>
        </Lista>
        <p>
          Territórios: a comissão de serviço e o servo de territórios veem e editam tudo, inclusive quem dirigiu
          cada trabalho. Os dirigentes de campo (por padrão, os irmãos batizados, menos idosos ou limitados) e os
          superintendentes de grupo veem os mapas, as casas e o histórico, mas só como “feito em tal data”, sem o
          nome de quem trabalhou, e sem as observações. A Análise de territórios (cobertura por data, dia da semana
          e horário) é vista pela comissão de serviço, pelo servo de territórios e pelos superintendentes de grupo,
          e mostra também quem dirigiu cada saída. O dirigente de uma saída registra o que trabalhou na semana
          da saída e na seguinte. Todos da congregação veem apenas qual território foi designado a cada saída e, em “Usar em campo”, o mapa dos
          territórios (limites, quadras e casas), sem observações e sem registros de quem trabalhou. O superintendente de
          serviço e o servo de territórios também podem informar ou desfazer a cobertura de uma quadra, sempre com data
          e hora; o nome de quem informou fica na Análise de territórios.
        </p>
        <p>
          Horários de testemunho público: em “Testemunho público”, todos da congregação veem os horários de
          cada dia (ponto, carrinho, display ou mesa), com o nome das
          pessoas designadas. Só quem designa o testemunho público cria e altera esses horários.
        </p>
        <p>Essas regras são garantidas no próprio banco de dados, e não apenas nas telas.</p>
      </Secao>

      <Secao titulo="5. Para que os dados são usados">
        <p>
          Apenas para a organização da congregação: relatórios mensais, Registro de Publicador (S-21),
          assistência às reuniões (S-88), contatos e lembretes. Não há publicidade, venda de dados nem
          compartilhamento com terceiros para outros fins.
        </p>
      </Secao>

      <Secao titulo="6. Serviços externos">
        <Lista>
          <li>
            <strong>Hospedagem:</strong> o banco de dados e o app ficam em provedores contratados pela instalação
            (por exemplo, Supabase e Vercel).
          </li>
          <li>
            <strong>Inteligência artificial</strong> (opcional, só se a instalação configurar): ao usar “Falar o
            relatório”, o assistente de voz ou “Ler foto da folha”, o texto da sua fala, ou a foto da folha de
            assistência (que não tem nomes), é enviado ao provedor de IA escolhido pela instalação (por exemplo,
            Anthropic, OpenAI ou Google) para ser interpretado. A foto não é guardada no Baruk. Um pedido ao
            assistente pode conter nomes que você falar.
          </li>
          <li>
            <strong>Reconhecimento de fala:</strong> a transcrição da voz é feita pelo navegador, que pode usar o
            serviço da própria empresa (Google no Chrome, Apple no Safari). Em Registrar horas, o texto falado é
            interpretado no próprio aparelho, sem IA, e nada é enviado ao Baruk até você tocar em Registrar.
          </li>
          <li>
            <strong>Notificações e e-mails:</strong> os avisos passam pelo serviço de envio do navegador (Google,
            Apple ou Mozilla) ou pelo e-mail configurado pela instalação, que também envia os convites e os links de redefinição de
            senha. A senha desse servidor de e-mail, quando informada pelo administrador no painel, fica cifrada no
            banco. O texto dos avisos é mínimo e não leva dados de outras pessoas.
          </li>
          <li>
            <strong>Mapas:</strong> na área de Territórios, as imagens do mapa vêm de um serviço de mapas escolhido
            pela instalação (por padrão, o OpenFreeMap, com dados do OpenStreetMap). Esse serviço recebe a região
            que está sendo vista, não os territórios nem nomes. A localização do aparelho só é usada se você tocar
            no botão de localização, e fica no aparelho. Ao definir a localização da congregação, o texto
            digitado na busca vai ao serviço de busca de lugares da instalação (por padrão, o Photon, também com
            dados do OpenStreetMap). Ao importar casas num território, o aparelho baixa os contornos públicos de
            construções da região (VIDA, no Source Cooperative, ou OpenStreetMap); esses serviços recebem só a área
            consultada.
          </li>
          <li>
            <strong>Verificação em duas etapas:</strong> opcional para todos e obrigatória para anciãos e comissão de serviço, se o coordenador exigir. O segredo do app autenticador é
            guardado pelo serviço de login do Baruk (Supabase Auth), assim como a chave pública de uma passkey (a
            biometria e a senha do aparelho não saem dele); os códigos de recuperação ficam no banco
            só como uma impressão digital irreversível (hash), e cada um vale uma vez.
          </li>
          <li>
            <strong>Tema alternado:</strong> em Configurações → Aparência, o tema pode alternar entre claro e
            escuro pelo nascer e pôr do sol. O cálculo é feito no próprio aparelho, com a localização da
            congregação ou, se você tocar em “Usar a localização deste aparelho”, a do aparelho; nada disso é
            enviado a ninguém.
          </li>
        </Lista>
      </Secao>

      <Secao titulo="7. Por quanto tempo">
        <Lista>
          <li>
            Relatórios e registros fazem parte dos registros da congregação e são mantidos enquanto ela precisar
            deles. O app não exclui relatórios automaticamente.
          </li>
          <li>
            Se você se mudar, o secretário pode desativar o seu cadastro ou transferir o seu registro para a
            nova congregação.
          </li>
          <li>
            A instalação pode manter cópias de segurança. No modelo do Baruk, elas são diárias, cifradas e
            guardadas por 30 dias.
          </li>
        </Lista>
      </Secao>

      <Secao titulo="8. Seus direitos">
        <p>
          Pela LGPD, você pode pedir a confirmação e o acesso aos seus dados, a correção do que estiver errado e
          a exclusão. Para corrigir algo, fale com o secretário. Para pedir a exclusão, use{" "}
          <Link href="/configuracoes/exclusao" className="font-medium text-primaria-600 hover:underline">
            Solicitar exclusão dos meus dados
          </Link>{" "}
          (em Configurações → Privacidade) ou fale com o secretário.
        </p>
        <p>
          O pedido é analisado pela congregação. Dados que ela precise manter nos registros congregacionais
          podem ser mantidos, e você é informado da resposta.
        </p>
      </Secao>

      <Secao titulo="9. Segurança">
        <p>
          A conexão é cifrada (HTTPS), cada pessoa entra com o próprio login e as permissões de acesso ficam no
          banco de dados. Mesmo assim, nenhum sistema é totalmente imune a falhas: mantenha sua senha em sigilo e
          avise o secretário se perceber algo estranho.
        </p>
      </Secao>

      <Secao titulo="10. Mudanças neste texto">
        <p>
          Quando o app passar a usar os dados de outra forma, este texto é atualizado e a data no topo muda. Veja
          também os{" "}
          <Link href="/termos" className="font-medium text-primaria-600 hover:underline">
            Termos de uso
          </Link>
          .
        </p>
      </Secao>
    </Documento>
  );
}
