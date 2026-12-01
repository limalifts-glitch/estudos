# Criptografa pacotes pessoais com uma senha e grava em conteudo/protegido.
# Formato: "EST1" | iteracoes (4 bytes, big-endian) | salt (16) | iv (16) | AES-256-CBC | HMAC-SHA256 (32) de tudo o que vem antes.
# Chaves: PBKDF2-HMAC-SHA256(senha UTF-8 NFC) -> 64 bytes (32 cifra + 32 HMAC). A senha nunca e gravada.
param(
  [string]$Origem = 'H:\Meu Drive\Estudos - Entrada\importar no app',
  [switch]$SoFuncoes
)
$ErrorActionPreference = 'Stop'
$Iteracoes = 600000

function New-Aleatorio([int]$n) {
  $b = New-Object byte[] $n
  $g = [Security.Cryptography.RandomNumberGenerator]::Create()
  try { $g.GetBytes($b) } finally { $g.Dispose() }
  , $b
}

function Protect-Pacotes([byte[]]$Claro, [byte[]]$Senha, [byte[]]$Salt) {
  $kdf = New-Object Security.Cryptography.Rfc2898DeriveBytes($Senha, $Salt, $Iteracoes, [Security.Cryptography.HashAlgorithmName]::SHA256)
  try { [byte[]]$k = $kdf.GetBytes(64) } finally { $kdf.Dispose() }
  [byte[]]$kc = $k[0..31]; [byte[]]$km = $k[32..63]
  $aes = [Security.Cryptography.Aes]::Create()
  $aes.KeySize = 256; $aes.Mode = 'CBC'; $aes.Padding = 'PKCS7'; $aes.Key = $kc; $aes.IV = (New-Aleatorio 16)
  $enc = $aes.CreateEncryptor()
  try { [byte[]]$ct = $enc.TransformFinalBlock($Claro, 0, $Claro.Length) } finally { $enc.Dispose() }
  $ms = New-Object IO.MemoryStream
  [byte[]]$mag = [Text.Encoding]::ASCII.GetBytes('EST1'); $ms.Write($mag, 0, 4)
  [byte[]]$it = [BitConverter]::GetBytes([int]$Iteracoes); [Array]::Reverse($it); $ms.Write($it, 0, 4)
  $ms.Write($Salt, 0, 16); $ms.Write($aes.IV, 0, 16); $ms.Write($ct, 0, $ct.Length)
  $mac = New-Object Security.Cryptography.HMACSHA256(, $km)
  try { [byte[]]$tag = $mac.ComputeHash($ms.ToArray()) } finally { $mac.Dispose() }
  $ms.Write($tag, 0, 32)
  $aes.Dispose()
  , $ms.ToArray()
}

function Write-Protegido([string]$Pasta, [byte[]]$Bytes) {
  [IO.Directory]::CreateDirectory($Pasta) | Out-Null
  [IO.File]::WriteAllBytes((Join-Path $Pasta 'netter.bin'), $Bytes)
  $sha = [Security.Cryptography.SHA256]::Create()
  $v = ([BitConverter]::ToString($sha.ComputeHash($Bytes)) -replace '-', '').Substring(0, 16).ToLower()
  [IO.File]::WriteAllText((Join-Path $Pasta 'indice.json'), "{ `"arquivo`": `"netter.bin`", `"versao`": `"$v`" }`n")
}

function Get-Salt([string]$Pasta) {
  # Reaproveita o salt: com a mesma senha, os aparelhos ja desbloqueados continuam valendo.
  $f = Join-Path $Pasta 'netter.bin'
  if (Test-Path $f) { $b = [IO.File]::ReadAllBytes($f); if ($b.Length -gt 72) { [byte[]]$s = $b[8..23]; return , $s } }
  , (New-Aleatorio 16)
}

function Join-Pacotes([string]$Pasta) {
  $arqs = @(Get-ChildItem -LiteralPath $Pasta -Filter '*.json' -File | Sort-Object Name)
  if (-not $arqs.Count) { throw "Nenhum .json em $Pasta" }
  $txt = '[' + (($arqs | ForEach-Object { [IO.File]::ReadAllText($_.FullName, [Text.Encoding]::UTF8) }) -join ',') + ']'
  , [Text.Encoding]::UTF8.GetBytes($txt)
}

function Read-SenhaBytes([string]$Rotulo) {
  $s = Read-Host $Rotulo -AsSecureString
  $p = [Runtime.InteropServices.Marshal]::SecureStringToGlobalAllocUnicode($s)
  try { $t = [Runtime.InteropServices.Marshal]::PtrToStringUni($p) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeGlobalAllocUnicode($p) }
  , [Text.Encoding]::UTF8.GetBytes($t.Trim().Normalize([Text.NormalizationForm]::FormC))
}

if ($SoFuncoes) { return }

$raiz = Split-Path $PSScriptRoot -Parent
$pasta = Join-Path $raiz 'conteudo\protegido'
$claro = Join-Pacotes $Origem
Write-Host 'O arquivo cifrado fica publico: use uma frase longa (ex.: 4 ou 5 palavras soltas), que voce nao usa em outro lugar.'
$senha = Read-SenhaBytes 'Senha (minimo 12 caracteres)'
if ($senha.Length -lt 12) { throw 'Senha curta demais: use pelo menos 12 caracteres.' }
$outra = Read-SenhaBytes 'Repita a senha'
if ([Convert]::ToBase64String($senha) -ne [Convert]::ToBase64String($outra)) { throw 'As senhas nao conferem. Nada foi gravado.' }
Write-Host 'Criptografando...'
Write-Protegido $pasta (Protect-Pacotes $claro $senha (Get-Salt $pasta))
Write-Host 'Arquivo cifrado gravado.'

if ((Read-Host 'Publicar no site agora? (s/n)') -match '^[sS]') {
  $ErrorActionPreference = 'Continue'
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
  git -C $raiz add -- conteudo/protegido
  git -C $raiz commit -q -m 'Atualiza pacote protegido' -- conteudo/protegido
  git -C $raiz push
  if ($LASTEXITCODE -eq 0) { Write-Host 'Publicado. Em 1 ou 2 minutos, abra o app > Ferramentas > Conteudo protegido e digite a senha.' }
  else { Write-Host 'O envio falhou. Copie a mensagem acima e mande para o Claude.' }
}
