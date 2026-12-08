# Portal de telemetria e dashboards operacionais

Na EC2, a tela do analista mostra as fases e as prioridades de atendimento. A tela do gestor mostra o estado da planta, a frequência das confirmações e o tempo observado de exposição por cabine. Os gráficos React usam Recharts. O navegador pede JSON a `/portal-api/boards/{visão}` na sessão do portal. O servidor aplica o perfil do usuário e consulta o RDS por TLS com a conta leitora existente. Quando as permissões do Grafana são verificadas na instalação, o botão **Grafana operacional** abre a ferramenta em outra aba e preserva cabine e período. As telas operacionais do React consultam novamente após 30 segundos nos recortes de 10 minutos e uma hora. A opção **Demonstração** identifica os dados ilustrativos do protótipo.

| Visão | Como usar |
|---|---|
| Analista · prioridades | Compare a cobertura das leituras com as confirmações do período. Clique em uma cabine para ver as fases. |
| Analista · investigação | Selecione grandeza e fase para conferir medição e idade. Use a legenda para comparar fases em gráficos separados de °C e A. |
| Gestor · planta | Compare a quantidade de confirmações com a duração acumulada. Clique no mapa para abrir o histórico. |
| Gestor · histórico | Filtre os registros por nível e busque uma regra ou fase. Compare a hora de confirmação com os gráficos. |
| Gestor · tendências | Confira os dias de cobertura antes de interpretar a projeção mensal. A comparação percentual exige uma base anterior diferente de zero. |

## O que é contado

A política inicial reproduz os três níveis do documento acadêmico para cada grandeza nas três cabines cadastradas. São dezoito regras de laboratório. Cada regra é compilada com o mesmo compilador usado pela Lambda. O portal exibe a revisão do arquivo ELT. Grafana inclui a revisão na descrição do dashboard. Ambos recebem o SQL durante o build.

Uma leitura válida de 94 °C na fase R coloca o sensor na faixa crítica imediatamente. Para confirmar a regra crítica, a política inicial exige uma sequência de 10 segundos com intervalos entre amostras de até 5 segundos. Uma leitura inválida, uma lacuna maior ou um valor abaixo do limite interrompe a sequência. A regra de antecipação por variação brusca da versão anterior deixou de participar da contagem de confirmações. Os indicadores de margem, ideal e desequilíbrio continuam como referências técnicas do projeto.

A mesma sequência pode confirmar atenção, moderado e crítico. Cada confirmação identifica regra e fase. Quinze segundos de exposição em três regras sobrepostas da mesma cabine totalizam quinze segundos na exposição dessa cabine. Cabines distintas acumulam tempos distintos. Os eventos são recalculados com as regras publicadas para o intervalo consultado, inclusive em períodos históricos. A borda inicial pode truncar um evento.

## Testar na AWS

1. Use a pasta de infraestrutura do laboratório que contém seu state e seus tfvars. Atualize o checkout para a branch `feat/portal-dados-elt` seguindo o fluxo Git do grupo. Confira as credenciais do perfil configurado no projeto.
2. Execute `.\lab.ps1 subir`. Revise o plano apresentado pelo Terraform. O fluxo existente publica os cinco dashboards e o pacote do portal depois do apply. O perfil da EC2 do portal precisa ler e descriptografar o parâmetro SSM SecureString `/<nome-do-lab>/portal/reader`. Na primeira instalação, a EC2 dos painéis também lê os parâmetros SSM de texto em `/<nome-do-lab>/observability/<sha256>/` com `ssm:GetParameter`. A instalação confere a integridade do pacote antes de carregar os cinco dashboards. O Terraform cria o parâmetro e a regra de rede privada da EC2 do portal ao banco.
3. Execute `.\lab.ps1 verificar-portal`. O teste de instalação usa HTTPS, sessão de analista e o endpoint de dados real.
4. Execute `.\lab.ps1 simular -Cenario criticidades -Duracao 120`. Abra o endereço de `portal_url`, selecione **Telemetria do laboratório**, escolha 10 minutos e atualize. Com o mesmo recorte e cabine, compare a quantidade de confirmações e o horário das amostras nos dois produtos. Janelas relativas abertas em momentos diferentes podem incluir amostras distintas.
5. Depois que a simulação parar, a comunicação envelhece. Confirmações anteriores continuam consultáveis enquanto estiverem no intervalo. A tela de tendências precisa de histórico com vários dias para calcular projeções.

## Publicar alterações de regras

Edite `transpiler/operacao.elt` no repositório e mantenha o cadastro das cabines sincronizado com a planta. Os exemplos em `transpiler/examples` são exercícios independentes. O upload em `entrada/` no S3 gera uma compilação isolada. Para ativar regras para todos, altere a política versionada, gere os pacotes e publique a revisão.

Na raiz, rode `python scripts/build_observability_bundle.py`. Dentro de `portal-react`, rode `npm ci` e `npm run build`. De volta à raiz, rode `python scripts/build_frontend_bundle.py`. Versione os fontes e os artefatos. Em uma infraestrutura já atualizada, `.\lab.ps1 dashboards` e `.\lab.ps1 portal` publicam os respectivos pacotes. A API usa um catálogo de consultas local ao servidor e continua lendo o MySQL quando o processo do Grafana está desligado.
