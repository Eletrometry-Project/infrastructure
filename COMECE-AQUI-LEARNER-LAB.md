# Reconstruir o Eletrometry no AWS Learner Lab

Use este roteiro depois de confirmar no console que o reset do laboratório terminou. Guarde a pasta anterior se precisar do histórico local. O ZIP é um projeto completo para extrair em uma pasta nova. Os dados e as contas do portal da instalação anterior não fazem parte dele.

1. Inicie a sessão do Learner Lab. Atualize no seu perfil AWS CLI as três credenciais temporárias do laboratório, incluindo o token de sessão. Requisitos locais: Windows PowerShell, AWS CLI v2, Python 3.8+ disponível como `python` e Terraform 1.11 ou posterior da série 1.x. A região padrão do projeto é us-east-1.
2. Extraia o ZIP e abra o PowerShell na pasta que contém Iniciar-LearnerLab.ps1. Rode `.\Iniciar-LearnerLab.ps1 -Perfil eletrometry-lab`, trocando apenas o nome se usar outro perfil. O script identifica a conta com STS e grava a configuração local para as próximas execuções. Se o Windows bloquear arquivos baixados, desbloqueie o ZIP nas Propriedades antes de extrair.
3. Confira a conta e o plano na tela. Digite `yes` para aplicar. Aguarde a publicação dos cinco dashboards e a mensagem com a URL HTTPS. Em caso de falha, preserve essa pasta com seu state. Repita a instalação a partir dela após corrigir a falha.
4. Execute `.\lab.ps1 verificar-portal`. Abra a URL exibida e escolha **Telemetria do laboratório**. Para testar, execute `.\lab.ps1 simular -Cenario criticidades -Duracao 240` e use o período de 10 min nas duas interfaces. O primeiro patamar crítico começa perto do segundo 150. Para testar o painel gerencial, cadastre uma conta e use `.\lab.ps1 perfil-portal -Email 'seu-email' -Papel Gestor`; entre novamente.
5. Para testar o transpilador de ponta a ponta, instale a dependência local com `python -m pip install boto3` e rode `python scripts/test_transpiler_aws.py`. O teste envia uma regra válida e uma inválida e verifica as saídas versionadas da Lambda em S3. Isso testa uma parte diferente da consulta das telas ao MySQL.

O módulo usa a role preexistente LabRole para a Lambda e, por padrão, para a ação IoT → SQS. As EC2 usam LabInstanceProfile. O Terraform usa a identidade do seu perfil. O laboratório precisa autorizar passar a role e os serviços precisam poder assumi-la.

Na criação do bucket, o apply chama um pequeno script local que usa a AWS CLI no mesmo perfil e região. Ele confirma o dono, cria apenas quando o S3 responde que o bucket está ausente e preserva a negativa em caso de acesso recusado. As configurações do bucket e o gatilho continuam no Terraform. O bucket e os objetos versionados são retidos em um destroy. Se alguém apagar manualmente o bucket, o recurso de criação não detecta sozinho essa exclusão. Confira sua existência e o state antes de planejar reparos.

Na instalação do portal, falhas de telemetria registram no log do contêiner a etapa, o código e a duração. O instalador mostra essas linhas antes de desfazer uma atualização malsucedida.
