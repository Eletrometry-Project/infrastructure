# Eletrometry • atualização do portal e cenário de teste

## Veja antes de publicar

Abra Previa-Tendencias.html para revisar o painel gerencial com 180 dias do cenário simulado. Para o painel de investigação, abra Previa-Analista.html no Edge ou no Chrome. A prévia contém dez minutos de dados simulados já consultados no MySQL de teste. Experimente trocar de temperatura para corrente, selecionar a fase S, ocultar uma curva e abrir as regras ELT. A leitura está congelada e o HTML funciona offline. A instalação no laboratório disponibiliza as cinco telas e os filtros com o banco do seu ambiente.

## Atualize a instalação em uso

O destino é a pasta da instalação Learner Lab que já contém lab.ps1, scripts e o diretório infra com o state. Abra o PowerShell nessa pasta. O ZIP atualiza os arquivos da aplicação. Se você editou esses arquivos por conta própria, conserve uma cópia dessas edições antes da extração.

~~~powershell
$zip = Join-Path $env:USERPROFILE 'Downloads\Eletrometry-Episodios.zip'
if (!(Test-Path -LiteralPath $zip)) { throw 'Ajuste $zip para o arquivo baixado.' }
if (!(Test-Path .\lab.ps1) -or !(Test-Path .\infra\versions.tf)) { throw 'Abra a pasta raiz da instalacao existente.' }
Unblock-File -LiteralPath $zip
Expand-Archive -LiteralPath $zip -DestinationPath . -Force
Unblock-File -LiteralPath .\lab.ps1
~~~

Com o Learner Lab iniciado e as credenciais temporárias do perfil atualizadas, execute cada linha após a anterior concluir.

~~~powershell
aws sts get-caller-identity --profile eletrometry-lab
.\lab.ps1 dashboards
.\lab.ps1 portal
.\lab.ps1 verificar-portal
~~~

O comando portal configura o tema do Grafana e publica a aplicação já compilada. Aguarde a URL HTTPS do portal ao final. As mensagens SSM durante a transferência são esperadas. Use a mesma conta do portal. Se o navegador mostrar a versão antiga, use Ctrl+F5. Para esta atualização, o ambiente existente já fornece EC2, RDS e a função de execução do laboratório.

Se o PowerShell **ainda** informar que a execução de scripts está desabilitada, em um computador que você administra, use a política somente para a sessão atual e repita o comando que foi bloqueado.

~~~powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy RemoteSigned
~~~

## Carregue o cenário

~~~powershell
.\lab.ps1 historico-demo
~~~

Esse comando optativo grava dados sintéticos **na tabela leituras do laboratório**. Os totais das consultas incluem a simulação junto das demais medições. O React sinaliza “Inclui histórico simulado” nos períodos com essas amostras. Use “Telemetria do laboratório” para ver exatamente o que foi gravado.

A primeira execução em uma base sem esse cenário adiciona 9.486 linhas. São 365 dias anteriores com quatro instantes por dia, mais dez minutos recentes, corrente e temperatura para três cabines. R/S/T ficam na mesma linha de cada grandeza. O identificador demo-historico-v1 permite reconhecer as linhas. Repetir o comando conserva as amostras já existentes e acrescenta os novos horários. Os intervalos curtos permitem confirmar eventos ELT. As lacunas entre dias continuam visíveis.

Para uma apresentação ao vivo, rode a linha abaixo em outra janela de PowerShell, na mesma pasta. Enquanto ela executa, abra o painel em 10 min e use Atualizar. Ao encerrar o envio, o indicador de comunicação envelhece e, depois de cerca de um minuto sem leituras novas, a cabine pode mudar para “Sem dados recentes”. As ocorrências continuam no histórico.

~~~powershell
.\lab.ps1 simular -Cenario criticidades -Duracao 240
~~~

## Roteiro de validação

| Tela | Ação | O que conferir |
| --- | --- | --- |
| Analista • Resumo operacional | Abra em 10 min durante a simulação. Clique em uma cabine. | O mapa identifica a cabine e sua condição por cor e texto. A lista de confirmações tem busca por regra, cabine ou fase e filtro de gravidade. O clique abre a cabine escolhida. |
| Analista • Investigar cabine | Selecione corrente, depois fases R e S. Oculte uma série e abra as regras no rodapé. | O valor e a unidade do sensor acompanham a seleção. Os marcadores superiores mostram as máximas da cabine. Confira limites, pico de carga, equilíbrio, margem térmica e a fase da leitura. |
| Gestor • Panorama da planta | Selecione 24 horas e abra uma cabine no mapa. | Compare episódios por nível, ranking e tempo de exposição. Um número de confirmações e uma duração medem coisas diferentes. |
| Gestor • Histórico da cabine | Selecione 30 dias, confira eventos e filtre por Crítico. | Os horários aparecem em dias diferentes. Nos gráficos, dias com poucas amostras podem aparecer como pontos isolados. |
| Gestor • Tendências | Selecione 180 dias e uma cabine. | Corrente e temperatura trazem comparação com o período anterior. A base da projeção informa os meses com pelo menos 20 dias observados e a projeção traz três meses. São estimativas sobre dados sintéticos. |
| Grafana operacional | A partir do portal, abra o Grafana e use a mesma cabine e o mesmo intervalo. | Tema escuro e números compatíveis para o mesmo indicador. Use intervalos absolutos iguais para comparar confirmações junto das bordas do período. |
| Acesso | Entre com perfis de analista e gestor. | O analista acessa resumo e investigação. O gestor tem acesso às cinco visões. |

A cor da cabine reflete a leitura no fim do intervalo consultado. O histórico contabiliza ocorrências que satisfizeram a duração e a lacuna da regra. Uma cabine pode estar normal agora e ter tido um evento crítico durante o dia. O halo pulsante identifica uma cabine crítica na leitura exibida e respeita a preferência do sistema por movimento reduzido.

O cadastro operacional de cabines ativas/desativadas e as paradas de manutenção ainda não têm fonte no projeto. Os cartões correspondentes do Grafana exibem “Sem registro operacional”. A probabilidade histórica de desequilíbrio também depende de eventos persistidos específicos dessa grandeza. O painel do analista já calcula o desequilíbrio instantâneo pelas três correntes.

## Experimente o transpilador

Na raiz do projeto, compile o exemplo local. Este teste só precisa do Python.

~~~powershell
Get-Content .\transpiler\examples\temperatura.elt -Encoding UTF8
python -m transpiler .\transpiler\examples\temperatura.elt --out .\gerado --explain
Get-Content .\gerado\regra-001.sql -Encoding UTF8
~~~

A regra de exemplo pede temperatura de pelo menos 90 °C na cabine 002 durante 10 segundos, com lacuna máxima de 5 segundos entre leituras da mesma fase. Três leituras válidas de 92 °C nos segundos 0, 5 e 10 confirmam a regra no segundo 10. Se a leitura seguinte à do segundo 0 chegar apenas no segundo 6, a contagem recomeça.

Com --explain, procure tokens (palavras, valores e operadores), ast (a regra estruturada) e queries (o SQL gerado). O compilador verifica cabine, grandeza, unidade e tempos e grava compilacao.json e regra-001.sql. Para ver um diagnóstico com posição no arquivo, rode o exemplo inválido.

~~~powershell
python -m transpiler .\transpiler\examples\erro-unidade.elt --out .\gerado-invalido
~~~

Para testar S3 e Lambda no Learner Lab ativo, use o teste do projeto. Ele recupera o nome do bucket, a região e o perfil pelo state, envia os dois exemplos ao prefixo entrada/ e confere o arquivo de sucesso em saida/ e o diagnóstico em erros/. A execução deixa os objetos de teste no bucket.

~~~powershell
python -m pip install boto3
python .\scripts\test_transpiler_aws.py
~~~

A política exibida no portal vem de transpiler/operacao.elt. O envio de um exemplo ao S3 compila aquele arquivo. Para **publicar uma alteração de regra nas dashboards**, edite a política do projeto, gere novamente os dois pacotes e publique na ordem abaixo. Estes passos são somente para quem mudou regras.

~~~powershell
$env:PYTHONUTF8 = '1'
python .\scripts\build_observability_bundle.py
python .\scripts\build_frontend_bundle.py
.\lab.ps1 dashboards
.\lab.ps1 portal
~~~

O primeiro gerador usa Node.js para comprimir os recursos. Os dois geradores usam Python. Para alterações de JSX/CSS, recompile antes com npm ci e npm run build dentro de portal-react. Para o ZIP pronto basta a atualização descrita no início.


## Como ler os indicadores revisados de Tendências

Corrente é a média das leituras trifásicas válidas, expressa em A e como percentual da capacidade configurada da cabine. A capacidade atual de 600 A é uma referência provisória do laboratório. A temperatura compara a média da cabine com a média de todas as leituras trifásicas válidas da planta, incluindo a própria cabine, no mesmo período. A diferença é apresentada em °C. A variação temporal compara dois períodos consecutivos de mesma duração.

A exposição soma os intervalos confirmados na cabine, unindo sobreposições. O período anterior usa o mesmo cálculo. Sem medição anterior aparece uma mensagem. Quando a exposição anterior foi zero, o painel informa a duração anterior e omite a divisão por zero.

O principal fator de risco identifica a grandeza com mais episódios no intervalo e mostra empates. A tabela de severidade apresenta as contagens mensais observadas e o número de dias com leituras válidas. A referência seguinte é a média por mês elegível aplicada a cada um dos três meses seguintes ao último mês observado. O valor é apresentado uma vez, com o intervalo de aplicação. Uma amostra válida já permite contar um dia observado.

A estimativa de pelo menos um alerta em 90 dias mantém o modelo de Poisson documentado. A coluna de dias com alerta conta datas distintas da primeira confirmação de cada episódio. Várias confirmações no mesmo dia contam uma data nessa coluna. Resultados a partir de 99,9% são mostrados como ≥ 99,9%. Disponibilidade operacional e probabilidade de desequilíbrio dependem de registros próprios. O portal conserva os indicadores e identifica a lacuna.
