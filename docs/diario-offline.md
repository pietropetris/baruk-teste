# Registrar horas (diário) e modo offline

Detalhes do módulo; regras gerais no [CLAUDE.md](../CLAUDE.md).


- `/horas`: lançamentos do dia a dia (texto `1:30`, `1h30`, `2` = horas,
  `45min`; botões − e + de 15 min; nota; LDC para PR). Para PR/PE/MC sempre;
  publicador só no mês marcado "Estou de pioneiro auxiliar" (marca local).
- **Só no aparelho** (`localStorage`, chave por pessoa; `lib/diario.ts`): nada
  vai ao servidor, nem o secretário vê. Cópia manual pelo menu ⋮ (Exportar /
  Importar JSON `baruk-diario`, juntando pelo id).
- **Horas inteiras para o relatório**: total = lançado no mês + sobra do mês
  anterior; o resto (minutos) passa para o seguinte, também por meses sem
  lançamento; campo e LDC em separado. "Meu relatório" mostra o total e o
  botão "Usar", e já marca PA se o mês foi marcado no diário (antes do envio).
- **Offline** (`public/sw.js`, só em produção: registrado como
  `/sw.js?offline=1` por `lib/service-worker.ts`): guarda `/_next/static` e
  `/icones`; `/horas` é rede primeiro e, sem rede, a última cópia. Como o app
  quase nunca carrega `/horas` como página inteira (abre em "/" e troca de
  tela sem recarregar), cada abertura logada pede ao service worker
  (mensagem `guardar-offline`) para baixar `/horas` e os arquivos
  `/_next/static` citados nela. **Sem rede, qualquer página vai para a cópia
  de Registrar horas**: carga inteira → redirecionamento para `/horas`; troca
  de tela dentro do app (pedido RSC, que o Next 16 deixaria esperando a rede
  voltar) → resposta não RSC, e o Next carrega a página inteira. Sem cópia,
  aviso "Sem conexão" explicando que é preciso abrir o app uma vez com
  internet e login. A cópia **continua ao sair** (dá para registrar horas
  offline sem login; o próximo login a substitui). Para testar: build de
  produção, abrir qualquer tela logado e então parar o servidor.
