# Execute na pasta recem-extraida depois de um reset confirmado na AWS.
param([string]$Perfil='eletrometry-lab', [string]$Regiao='us-east-1')
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
foreach ($programa in @('aws','terraform','python')) {
    Get-Command $programa -ErrorAction Stop | Out-Null
}
& python -c "import sys; sys.exit(0 if sys.version_info >= (3,8) else 1)"
if ($LASTEXITCODE) { throw 'Instale Python 3.8 ou posterior no PATH como python.' }
$identidade = & aws sts get-caller-identity --profile $Perfil --region $Regiao --output json --no-cli-pager
if ($LASTEXITCODE) { throw 'Atualize as credenciais temporarias do Learner Lab nesse perfil.' }
$conta = (($identidade -join "`n") | ConvertFrom-Json).Account
if ($conta -notmatch '^\d{12}$') { throw 'Conta AWS invalida.' }
$arquivo = Join-Path $PSScriptRoot 'infra/learner.auto.tfvars.json'
if (Test-Path $arquivo) {
    $anterior = Get-Content -Raw $arquivo | ConvertFrom-Json
    if ($anterior.aws_account_id -ne $conta -or $anterior.aws_region -ne $Regiao -or $anterior.aws_profile -ne $Perfil) {
        throw 'Conta, perfil ou regiao diverge da configuracao desta pasta. Confira o ambiente antes de prosseguir.'
    }
} else {
    $existentes = @(Get-ChildItem infra -File | Where-Object { $_.Name -ne 'observability.example.tfvars' -and $_.Name -match '(\.tfstate($|\.)|\.tfvars($|\.json$))' })
    if ($existentes.Count) {
        throw "Arquivos de state ou variaveis encontrados em infra: $($existentes.Name -join ', '). Preserve estes arquivos e confira a pasta."
    }
    $config = @{aws_account_id=$conta;aws_region=$Regiao;aws_profile=$Perfil} | ConvertTo-Json
    [IO.File]::WriteAllText($arquivo,$config,[Text.UTF8Encoding]::new($false))
}
Write-Host "Learner Lab: conta $conta, perfil $Perfil, regiao $Regiao."
& (Join-Path $PSScriptRoot 'lab.ps1') subir
