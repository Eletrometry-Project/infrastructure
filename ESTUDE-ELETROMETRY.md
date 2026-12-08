# Eletrometry por dentro

## Comece por uma pergunta

A cabine 002 enviou 94 °C quatro vezes. Quantas mensagens chegaram? Quantas regras confirmaram? Quantos problemas o gestor deve contar? Cada pergunta pertence a uma camada. Acompanhe a mesma fase ao longo deste guia. No fim você deve conseguir explicar por que as respostas podem ser **quatro leituras, três confirmações e um episódio**.

## 1. Da cabine à linha no banco

Pense no corvo mensageiro de *Demon Slayer*. Entregar o relato e decidir a gravidade da missão são trabalhos diferentes. No laboratório, o simulador gera leituras sintéticas de corrente e temperatura com horário de coleta, cabine, três fases, qualidade por fase e identificador do evento.

1. O simulador em Python roda na EC2 operacional e publica por HTTPS no AWS IoT Core. A regra de tópico recebe mensagens de eletrometry/demo/+/+ e as encaminha para uma fila SQS Standard.
2. A fila dá tempo ao consumidor para gravar os lotes. Uma mensagem pode voltar se o processamento falhar. A fila de mensagens mortas (DLQ) recebe mensagens que esgotam as tentativas configuradas.
3. O consumidor usa a identidade AWS da instância para acessar a fila. Valida o conteúdo, grava no RDS MySQL e confirma a transação **antes** de pedir ao SQS que remova as mensagens. Se o processo cair logo após o commit, a chave event_id protege a linha de uma segunda inserção.
4. Na tabela leituras, coletado_em localiza a medida no tempo. recebido_em registra sua chegada ao banco. Uma medição antiga pode chegar agora. run_id identifica uma execução e ajuda a verificar a entrega.

**Abra no código:** infra/telemetry.tf para o roteamento, consumer/ para a persistência e sql/001-schema.sql para os tipos, a chave e o índice por cabine, grandeza e horário.

## 2. Onde cada serviço mora

| Componente | Responsabilidade | Como reconhecer uma falha |
| --- | --- | --- |
| VPC, sub-redes e security groups | Definem os caminhos permitidos. O RDS fica em sub-redes privadas. Os leitores e o consumidor têm acessos distintos. | Uma EC2 saudável pode falhar ao abrir uma conexão com o banco. |
| EC2 operacional | Hospeda simulador e consumidor em serviços systemd separados. | Publicações continuam, mas a fila cresce se o consumidor parar. |
| EC2 do portal | Serve o React e a API Node em HTTPS. A API consulta o MySQL com um leitor via TLS. O servidor guarda contas e sessões do portal em SQLite. | Login funcionando com painel sem dados aponta para uma etapa diferente da autenticação. |
| EC2 de observabilidade | Hospeda o Grafana e o Neo4j. O Grafana consulta o MySQL. Os KPIs descritos neste guia usam as consultas MySQL. | Se o React mostra leituras e o Grafana falha, examine a fonte e as permissões do Grafana. |
| ALB | Dá acesso ao serviço do Grafana e verifica a saúde do alvo. O portal também possui seu próprio endereço HTTPS. | A saúde do alvo do ALB e a saúde do portal podem divergir. |
| SSM | Leva os comandos de administração do PowerShell até as instâncias. O empacotamento do portal usa várias chamadas para transferir e verificar o arquivo. | “Executando na EC2” com vários IDs durante a publicação pode ser transferência em andamento. |
| Terraform | Declara rede, instâncias, RDS, filas e integração do transpilador. O state associa endereços do código aos recursos do lab. | Use a pasta da instalação em uso para atualizar as dashboards. |

**Mapa dos arquivos:** infra/network.tf, database.tf, compute.tf, alb.tf, observability.tf e frontend.tf. O script lab.ps1 usa os outputs do Terraform para encontrar os destinos. O serviço frontal confere o papel do usuário também na API. Analista acessa resumo e investigação. Gestor acessa as cinco telas.

## 3. O transpilador e a política publicada

Em *Fullmetal Alchemist*, um círculo tem uma estrutura que precisa fazer sentido antes da transmutação. O paralelo aqui é uma regra escrita na linguagem ELT e sua transformação em SQL para MySQL 8.

| Etapa | Exemplo prático |
| --- | --- |
| Análise léxica | Reconhece palavras como QUANDO, o operador >=, o número 90 e a unidade C. |
| Análise sintática | Organiza essas partes numa árvore (AST) que representa a condição, o escopo, a duração e a gravidade. |
| Validação semântica | Confere se a cabine existe, se a grandeza aceita a unidade e se os parâmetros respeitam as regras da linguagem. |
| Geração | Produz uma consulta por regra, com os parâmetros de início e fim. Executar a consulta sobre leituras encontra sequências que satisfazem aquela regra. |

Na raiz da instalação:

~~~powershell
python -m transpiler .\transpiler\examples\temperatura.elt --out .\gerado --explain
Get-Content .\gerado\regra-001.sql -Encoding UTF8
~~~

**Na AWS:** um arquivo ELT enviado ao prefixo entrada/ do bucket versionado aciona a Lambda. A compilação válida gera artefatos em saida/ e um arquivo inválido gera diagnóstico em erros/. A Lambda usa uma role existente, por padrão LabRole no Learner Lab. O módulo também provisiona logs e uma fila para falhas de invocação. A DLQ do transpilador e a DLQ da telemetria tratam problemas distintos.

**Qual regra aparece no painel?** O projeto usa transpiler/operacao.elt e o cadastro de cabines para gerar o catálogo publicado. Compilar um exemplo no S3 é um teste independente. Para uma alteração de política chegar aos usuários, os geradores precisam reconstruir consultas e pacotes, e a equipe precisa publicar Grafana e portal. A revisão ELT exibida identifica o texto da política. Mudanças na agregação de episódios podem ocorrer mantendo a mesma revisão ELT.

**Onde estudar:** transpiler/compiler.py, transpiler/lambda_handler.py, infra/transpiler.tf e infra/modules/transpiler/. O workflow .github/workflows/transpiler.yml testa a compilação e valida o módulo com AWS simulada. O teste scripts/test_transpiler_aws.py exercita S3 e Lambda com a conta do laboratório ativa.

## 4. Por que três confirmações podem ser um episódio

Pense em *Dragon Ball*: registrar três patamares de força de um adversário durante a mesma luta não cria três lutas. No projeto, a unidade exata é **cabine + grandeza + fase**. Corrente e temperatura podem gerar episódios diferentes ao mesmo tempo.

| Segundo | Temperatura na fase R | O que acontece |
| --- | --- | --- |
| 0 | 94 °C | Começa a sequência acima dos três limites de temperatura do laboratório. |
| 5 | 94 °C | A sequência continua. |
| 10 | 94 °C | As três regras atingem os 10 segundos de duração exigidos. |
| 15 | 94 °C | O último intervalo observado termina aqui. |
| 20 | 40 °C | Recuperação. |
| 25, 30 e 35 | 94 °C | Uma nova sequência confirma no segundo 35. |

**Até o segundo 15:** três confirmações técnicas, um episódio crítico, 15 segundos de exposição. **Com a segunda sequência:** dois episódios, 25 segundos de exposição. Com três cabines no denominador e só essa cabine reincidente, o indicador é 1/3, aproximadamente 33,3%.

O SQL primeiro confirma cada regra com sua própria duração e lacuna. Depois ordena os intervalos confirmados da mesma fase. Se o início seguinte cai dentro do alcance já coberto ou toca seu fim, ele pertence ao mesmo episódio. A comparação usa o maior fim já visto. Isso trata uma regra de atenção longa que envolve várias confirmações críticas menores. O episódio recebe a maior severidade confirmada e a hora da primeira confirmação. A duração conta desde a primeira leitura da sequência confirmada até a última observada.

A exposição de **uma cabine** une intervalos simultâneos, inclusive entre fases e grandezas. Duas fases críticas simultâneas durante 15 s podem gerar dois episódios e 15 s de exposição. Entre cabines, as durações se somam em horas-cabine. A definição de reincidência do projeto conta dois episódios na cabine, inclusive em fases distintas. Portanto, reincidência por esse indicador também pode representar episódios simultâneos em canais diferentes. Para exigir recuperação completa da cabine entre ocorrências seria necessária outra métrica.

**Fronteiras importantes:** lacunas maiores que a tolerância encerram a continuidade da regra. Falta de amostra futura impede extrapolar sua duração. A contagem é reconstruída com as amostras dentro do período selecionado. Ao cortar o início de um episódio, a confirmação pode mudar de horário ou deixar de ocorrer naquele recorte. Para comparação exata, use a mesma cabine e a mesma janela absoluta. Leia observability/active_policy.py para os agrupamentos e observability/build_management.py para a união temporal.

## 5. As cinco perguntas do produto

| Tela | Pergunta | Como interpretar |
| --- | --- | --- |
| Resumo do analista | Onde investigar primeiro? | A cabine mais crítica prioriza tempo crítico acumulado por fase. Os KPIs contam episódios. A lista técnica conserva as confirmações individuais das regras. |
| Investigação | Qual fase e qual grandeza explicam a leitura? | O máximo da cabine, a média trifásica e o sensor selecionado são três números diferentes. Confira idade e unidade antes de interpretar. |
| Panorama do gestor | Qual cabine concentra frequência ou exposição? | Rankings por episódios e por duração respondem a perguntas diferentes. Uma ocorrência longa pode liderar só o segundo ranking. |
| Histórico | Quando ocorreram episódios e com qual severidade? | Compare os totais por classe com a distribuição por hora e a lista detalhada. A lista exibe até 500 linhas. O total pode ser maior. |
| Tendências | O que mudou e qual é a referência histórica? | Compara a janela com a anterior. Com três meses de ao menos vinte dias observados, projeta a média mensal para os três meses seguintes. A chance de pelo menos um episódio em 90 dias pressupõe taxa constante. |

Disponibilidade operacional exige registros de operação e paradas. Um sensor silencioso só comprova ausência de telemetria recente. A probabilidade histórica de desequilíbrio continua sem fonte de episódios persistidos dessa categoria. Os limites técnicos são os parâmetros provisórios definidos para o laboratório.

## 6. Ensaio para apresentação

1. **Faça o caminho de uma amostra** apontando produtor, IoT, fila, consumidor e banco. Explique o que acontece se a gravação termina e a remoção da mensagem falha.
2. **Compile o exemplo local** e mostre a regra, o SQL e a diferença entre compilação e publicação.
3. **No cenário histórico**, abra Tendências em 180 dias. A carga historico-demo grava leituras sintéticas diretamente no MySQL. Ela permite avaliar as consultas. Para testar o transporte da telemetria, use também o simulador ao vivo.
4. **Durante o cenário ao vivo**, compare lista técnica, histórico de episódios e exposição. Uma leitura crítica isolada pode colorir a cabine antes de satisfazer o tempo de confirmação.
5. **Explique uma limitação real**: por que a disponibilidade exige outra fonte ou por que uma previsão constante apresenta o mesmo valor em três meses.

### Perguntas para se testar

- Por que gravar no banco antes de remover a mensagem? Para poder repetir a entrega quando a gravação falhar. A chave do evento cuida da duplicação.
- Qual métrica cresce quando duas regras adicionais confirmam dentro do mesmo episódio da fase? A lista de confirmações técnicas cresce. O número de episódios pode continuar igual.
- Se as três fases ficarem em risco por uma hora simultaneamente, qual a exposição daquela cabine? Uma hora-cabine, considerando cobertura contínua e intervalos confirmados.
- Qual a diferença entre “0 episódios” e “normal agora”? O primeiro descreve uma janela. O segundo exige uma leitura recente e classificada.
- Onde começar se os dois painéis discordarem? Compare fonte, cabine, limites de tempo, versão publicada e unidade de contagem. Só depois compare o SQL.
