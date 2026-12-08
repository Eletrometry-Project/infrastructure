## Planta de demonstração com 12 cabines

Na raiz original, execute `python Eletrometry-12.zip --demo` sem extrair. O ZIP inclui a integração anterior e atualiza o utilitário do simulador na EC2 via SSM. O histórico segue direto para o banco do laboratório. Para publicar também a nova lista no portal, execute `.\lab.ps1 portal` e selecione Telemetria do laboratório. A prévia offline mantém as três cabines originais.

| Setor fictício | Cabines | O que observar em criticidades |
| --- | --- | --- |
| Produção | 001–003 | 002 em 87 °C e aquecimento intermitente em 003 |
| Utilidades | 004–006 | Pico de corrente na 005 e desequilíbrio na 006 |
| Refrigeração | 007–009 | Aquecimento na 008 e sobrecorrente na 009 |
| Apoio | 010–012 | Menor consumo e aquecimento temporário na 011 |

Para simular o trajeto IoT → SQS → MySQL durante quatro minutos, execute `.\lab.ps1 simular -Cabines 12 -Duracao 240 -Cenario criticidades`. O cenário normal usa o simulador físico do repositório. O intervalo de -Cabines é de 1 a 12. As demais continuam cadastradas, podendo ficar sem leitura recente. O serviço contínuo preserva três como padrão para limitar o tráfego. Use `.\lab.ps1 iniciar -Cabines 12` apenas para a sessão desejada e `.\lab.ps1 parar` para interromper. A seleção do serviço fica em /run até reiniciar a EC2.

As cabines 004 a 012 herdam as regras da 001 na geração do Grafana. Não envie 004–012 como novos IDs à Lambda atual. O arquivo publicado preserva os três perfis de origem e não exige novo apply. A consulta nativa do portal usa a política empacotada. As cargas, horários e setores são hipóteses para a demonstração, sem representar uma planta específica.

# Eletrometry | Demonstração das regras no Grafana

Na pasta original da branch feat/portal-dados-elt, com o laboratório ativo e o state usado no apply, execute `python integrar.py --demo`. Para apenas configurar a integração sem inserir histórico, use `python integrar.py`. Requer Python 3.10+, AWS CLI v2 recente, Terraform e o PowerShell do projeto. A conta e a região vêm dos outputs. O script preserva a política existente e só cria a inicial se a chave estiver livre.

## Roteiro de apresentação

1. Se usou o simulador contínuo, escolha um momento sem outra simulação para evitar que leituras mais novas substituam o exemplo. O comando de demonstração grava até 37.944 linhas de laboratório, com run_id demo-historico-v1. A tabela é compartilhada com o portal. Dias anteriores repetidos têm IDs estáveis. Novas janelas recentes acrescentam amostras.
2. Guarde os links de horário fixo impressos pelo comando. Abra o resumo e investigue a cabine 002. O exemplo de 87 °C na fase R fica acima de 80 °C e abaixo de 90 °C. O limite crítico aparece na faixa ELT. Veja também a margem de 3 °C.
3. Execute `python integrar.py --publicar transpiler/examples/grafana-85.elt`. A política completa muda um único limite. Aguarde 5/5 e recarregue a página no mesmo intervalo. A classificação instantânea deve passar de moderada para crítica e a margem para −2 °C. Episódios usam duração e lacuna além da leitura instantânea.
4. Execute `python integrar.py --restaurar` para republicar a política original do repositório (90 °C). Para recuperar outra revisão, baixe a versão desejada no S3 e use --publicar com o arquivo correspondente. Restaurar regras não apaga o histórico.
5. Abra Tendências com 120 dias. Projeções usam pelo menos três meses de 20 dias e a probabilidade requer 60 dias. Projeção é uma média de referência. A linha de desequilíbrio usa dias com desvio de corrente de pelo menos 20%. A disponibilidade simulada usa uma hora de parada a cada sete dias por cabine, exclusivamente nos dias com amostras da demonstração. O cadastro simulado trata as cabines presentes como ativas. Nenhum dos dois mede operação real. Sem dados recentes, cinza é o resultado correto.

## Publicação contínua

Apenas entrada/grafana/operacao.elt ativa o agente. Outros arquivos, inclusive smoke tests, não são promovidos. A chave exige 18 regras completas, três níveis crescentes para temperatura e corrente por cabine, operador >= e FASE QUALQUER. Mantenha os nomes únicos. Edite uma cópia de transpiler/operacao.elt. Valores são referências do protótipo.

O agente systemd da EC2 de observabilidade confere o S3 a cada 30 segundos após a última execução, sem depender de um terminal aberto. A role da instância precisa ler a chave, versões e manifestos de saida/. Restrinja a escrita na chave de publicação aos responsáveis pelo laboratório. O usuário local precisa das permissões SSM do projeto, listar o prefixo e enviar objetos. A Lambda existente valida a regra. O agente compara o manifesto com a compilação local, gera consultas a partir da política verificada e testa o datasource antes de trocar os cinco JSONs. Falha na confirmação restaura arquivos anteriores. Não há transação única entre os cinco painéis. O intervalo selecionado é recalculado segundo a política vigente. As consultas nativas do portal React mantêm a versão empacotada. Não é necessário novo apply para o Grafana já publicado.

Use `python integrar.py --status` para ver o temporizador e o diário. Se a versão local divergir da Lambda, sincronize o código antes de tentar novamente. Se necessário, suspenda o monitor com `python integrar.py --pausar`. Uma publicação já iniciada pode terminar. Retome com `python integrar.py`.

## Próximos ambientes

Execute .\\lab.ps1 subir depois de atualizar as credenciais temporárias. O script verifica Python, AWS CLI, Terraform, perfil e conta. Respeite as confirmações do plano e só importe um parâmetro SSM de uma instalação sua sem outro state ativo. O apply inicial chama a integração antes do portal. A carga sintética é sempre opcional. Preserve infra/terraform.tfstate, credenciais e cópias de segurança fora do Git.
