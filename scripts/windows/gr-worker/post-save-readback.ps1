<#
.SYNOPSIS
  Stage29G 保存后「独立只读」SQL 核对（Goods Received Note）。

.DESCRIPTION
  用途：Worker / PAD 报告保存成功后，由本脚本**独立**回查 SQL，核对单据是否真的存在、行数与字段是否一致。
  它只做一件事：参数化 SELECT + 写 JSON 结果文件。

  硬约束（代码内强制，不是注释口号）：
    * 连接串带 ApplicationIntent=ReadOnly + Integrated Security=True（不使用任何账号密码参数）。
    * 只有 SELECT；脚本启动时用关键字 denylist 自检 SQL 文本，命中即直接退出 2。
    * 表名/连接列只能由调用方显式传入，并用标识符白名单校验后拼接；其余值一律走 SqlParameter。
    * 不 Save、不 Post、不写数据库、不调用 IRS、不发 Website ACK。

  重要：本脚本「查不到」或「不一致」只说明需要人工核对，**不构成保存失败结论**；
  反过来，查到了/一致了也只有在「真实保存 + 认证身份匹配」同时成立时才允许发 verified ACK。
  收货日期以 SQL 的 GRH_PostDate / GRH_UpdDate 为准（GR 表单没有独立 GR Date 控件，
  不得用 InvoiceDate 代替收货日期）。

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\post-save-readback.ps1 `
    -ServerInstance ".\IRS" -Database "iReliance" `
    -DocNo "" -AcctCode "4000/C17" -PoNo "PO26000784" -ItemNo "1010001000004" `
    -ExpectedLineCount 2

.OUTPUTS
  post-save-readback.json（脚本同目录）。
  退出码：0=查到且行数符合；4=查不到/行数不符；2=连接或执行错误；1=参数非法（含表名/关联列白名单校验）。
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$ServerInstance,
  [Parameter(Mandatory = $true)][string]$Database,

  # 核对条件（留空 = 不作为过滤条件）
  [string]$DocNo = '',
  [string]$AcctCode = '',
  [string]$PoNo = '',
  [string]$ItemNo = '',
  [string]$Uom = '',
  [string]$Quantity = '',
  [string]$Price = '',

  # 期望行数：-1 表示不校验
  [int]$ExpectedLineCount = -1,

  # 表名/关联列：真实 IRS Schema 已于 2026-11-21 只读 SQL 核实，默认即正确值。
  #   GoodReceiveHDR(GRH_DocNo) ← GoodReceiveDTL(GRD_DocNo)；明细侧关联列是 GRD_DocNo。
  [string]$HeadTable = 'GoodReceiveHDR',
  [string]$DetailTable = 'GoodReceiveDTL',
  [string]$JoinColumn = 'GRD_DocNo',

  # 结果 JSON（固定路径：脚本同目录 post-save-readback.json）
  [string]$OutFile = ''
)

$ErrorActionPreference = 'Stop'
$script:ExitOk = 0
$script:ExitNoRows = 4
$script:ExitError = 2

if ([string]::IsNullOrWhiteSpace($OutFile)) {
  $OutFile = Join-Path $PSScriptRoot 'post-save-readback.json'
}

# ——— 只读自检：SQL 里出现任何写操作关键字 → 直接拒绝执行 ———
$script:ReadOnlySqlGuard = '(?i)\b(INSERT|UPDATE|DELETE|MERGE|DROP|ALTER|TRUNCATE|CREATE|EXEC|EXECUTE|GRANT|REVOKE|DBCC|BACKUP|RESTORE|SP_)\b'

function Assert-Identifier([string]$name, [string]$what) {
  if ($name -notmatch '^[A-Za-z_][A-Za-z0-9_$]*(\.[A-Za-z_][A-Za-z0-9_$]*)?$') {
    throw "非法标识符（$what）：$name"
  }
  return $name
}

function ConvertTo-NullableDecimal([string]$raw) {
  if ([string]::IsNullOrWhiteSpace($raw)) { return $null }
  $t = $raw.Trim()
  if ($t -notmatch '^\d+(\.\d+)?$') { throw "不是合法十进制数值：$raw" }
  return [decimal]::Parse($t, [System.Globalization.CultureInfo]::InvariantCulture)
}

function ConvertTo-IsoOrRaw($v) {
  if ($v -is [datetime]) { return $v.ToString('o') }
  $dt = [datetime]::MinValue
  if ([datetime]::TryParse([string]$v, [System.Globalization.CultureInfo]::InvariantCulture, [System.Globalization.DateTimeStyles]::None, [ref]$dt)) {
    return $dt.ToString('o')
  }
  return [string]$v
}

function Get-TextOrNull($reader, [int]$ordinal) {
  if ($reader.IsDBNull($ordinal)) { return $null }
  return [string]$reader.GetValue($ordinal)
}

function Get-DateOrNull($reader, [int]$ordinal) {
  if ($reader.IsDBNull($ordinal)) { return $null }
  return (ConvertTo-IsoOrRaw $reader.GetValue($ordinal))
}

function Get-DecimalOrNull($reader, [int]$ordinal) {
  if ($reader.IsDBNull($ordinal)) { return $null }
  return [decimal]$reader.GetValue($ordinal)
}

function Add-TextParam($cmd, [string]$name, [string]$value) {
  $p = $cmd.Parameters.Add($name, [System.Data.SqlDbType]::NVarChar, 200)
  if ([string]::IsNullOrWhiteSpace($value)) { $p.Value = [System.DBNull]::Value } else { $p.Value = $value.Trim() }
}

function Add-DecimalParam($cmd, [string]$name, $value) {
  $p = $cmd.Parameters.Add($name, [System.Data.SqlDbType]::Decimal, 18)
  $p.Precision = 38
  $p.Scale = 6
  if ($null -eq $value) { $p.Value = [System.DBNull]::Value } else { $p.Value = $value }
}

# 只读 SELECT：字段名与 GRD/GRH 前缀照 UIA/文档口径，未猜测 JOIN 语义之外的任何列。
$head = Assert-Identifier $HeadTable 'HeadTable'
$detail = Assert-Identifier $DetailTable 'DetailTable'
$join = Assert-Identifier $JoinColumn 'JoinColumn'

$script:SqlText = @"
SELECT TOP (200)
       H.GRH_DocNo, H.GRH_ACCTCODE, H.GRH_PostDate, H.GRH_UpdDate, H.GRH_InvoiceDate, H.GRH_Reference,
       D.GRD_PONo, D.GRD_ItemNo, D.GRD_UOM, D.GRD_Quantity, D.GRD_Price
  FROM $head AS H
 INNER JOIN $detail AS D ON D.$join = H.GRH_DocNo
 WHERE (@DocNo IS NULL OR H.GRH_DocNo = @DocNo)
   AND (@AcctCode IS NULL OR H.GRH_ACCTCODE = @AcctCode)
   AND (@PoNo IS NULL OR D.GRD_PONo = @PoNo)
   AND (@ItemNo IS NULL OR D.GRD_ItemNo = @ItemNo)
   AND (@Uom IS NULL OR D.GRD_UOM = @Uom)
   AND (@Quantity IS NULL OR D.GRD_Quantity = @Quantity)
   AND (@Price IS NULL OR D.GRD_Price = @Price)
 ORDER BY H.GRH_DocNo, D.GRD_ItemNo
"@

# 双保险：本脚本自己的 SQL 必须过 denylist，且必须以 SELECT 开头。
if ($script:SqlText -match $script:ReadOnlySqlGuard) {
  [Console]::Error.WriteLine('READONLY_SQL_VIOLATION: SQL 文本包含写操作关键字，拒绝执行')
  exit $script:ExitError
}
if ($script:SqlText.TrimStart() -notmatch '(?i)^SELECT\b') {
  [Console]::Error.WriteLine('READONLY_SQL_VIOLATION: SQL 不是 SELECT 语句，拒绝执行')
  exit $script:ExitError
}

$connString = "Server=$ServerInstance;Database=$Database;Integrated Security=True;ApplicationIntent=ReadOnly;Encrypt=False;TrustServerCertificate=True;Connect Timeout=15"

$result = [ordered]@{
  schema          = 'tj.gr.post_save_readback.v1'
  read_only       = $true
  generated_at    = (Get-Date).ToUniversalTime().ToString('o')
  source          = [ordered]@{
    server             = $ServerInstance
    database           = $Database
    integrated_security = $true
    application_intent = 'ReadOnly'
    tables             = [ordered]@{ head = $head; detail = $detail; join_column = $join }
  }
  filters         = [ordered]@{
    GRH_DocNo      = $DocNo
    GRH_ACCTCODE   = $AcctCode
    GRD_PONo       = $PoNo
    GRD_ItemNo     = $ItemNo
    GRD_UOM        = $Uom
    GRD_Quantity   = $Quantity
    GRD_Price      = $Price
  }
  expected        = [ordered]@{ line_count = $ExpectedLineCount }
  row_count       = 0
  rows            = @()
  match           = [ordered]@{
    document_found      = $false
    line_count_matches  = $false
    all_rows_same_doc   = $false
    distinct_doc_nos    = @()
  }
  note            = '只读核对结果；不构成保存证据，也不代表可发 verified ACK（还需真实保存 + 认证身份匹配）。'
}

$exitCode = $script:ExitOk
try {
  Add-Type -AssemblyName System.Data
  $conn = New-Object System.Data.SqlClient.SqlConnection $connString
  $cmd = $conn.CreateCommand()
  $cmd.CommandText = $script:SqlText
  $cmd.CommandTimeout = 30
  $cmd.CommandType = [System.Data.CommandType]::Text

  Add-TextParam $cmd '@DocNo' $DocNo
  Add-TextParam $cmd '@AcctCode' $AcctCode
  Add-TextParam $cmd '@PoNo' $PoNo
  Add-TextParam $cmd '@ItemNo' $ItemNo
  Add-TextParam $cmd '@Uom' $Uom
  Add-DecimalParam $cmd '@Quantity' (ConvertTo-NullableDecimal $Quantity)
  Add-DecimalParam $cmd '@Price' (ConvertTo-NullableDecimal $Price)

  $conn.Open()
  $reader = $cmd.ExecuteReader()
  $list = New-Object System.Collections.ArrayList
  while ($reader.Read()) {
    $row = [pscustomobject]([ordered]@{
      GRH_DocNo       = (Get-TextOrNull $reader 0)
      GRH_ACCTCODE    = (Get-TextOrNull $reader 1)
      GRH_PostDate    = (Get-DateOrNull $reader 2)
      GRH_UpdDate     = (Get-DateOrNull $reader 3)
      GRH_InvoiceDate = (Get-DateOrNull $reader 4)
      GRH_Reference   = (Get-TextOrNull $reader 5)
      GRD_PONo        = (Get-TextOrNull $reader 6)
      GRD_ItemNo      = (Get-TextOrNull $reader 7)
      GRD_UOM         = (Get-TextOrNull $reader 8)
      GRD_Quantity    = (Get-DecimalOrNull $reader 9)
      GRD_Price       = (Get-DecimalOrNull $reader 10)
    })
    [void]$list.Add($row)
  }
  $reader.Close()
  $conn.Close()

  $rows = @($list.ToArray())
  $docNos = @($rows | ForEach-Object { $_.GRH_DocNo } | Sort-Object -Unique)
  $result.row_count = $rows.Count
  $result.rows = $rows
  $result.match.document_found = ($rows.Count -gt 0)
  $result.match.distinct_doc_nos = $docNos
  $result.match.all_rows_same_doc = ($docNos.Count -le 1)
  if ($ExpectedLineCount -ge 0) {
    $result.match.line_count_matches = ($rows.Count -eq $ExpectedLineCount)
  } else {
    $result.match.line_count_matches = $null
  }

  if ($rows.Count -eq 0) { $exitCode = $script:ExitNoRows }
  elseif ($ExpectedLineCount -ge 0 -and $rows.Count -ne $ExpectedLineCount) { $exitCode = $script:ExitNoRows }
}
catch {
  $result['error'] = $_.Exception.Message
  $exitCode = $script:ExitError
}

# 结果固定写 JSON（UTF-8 无 BOM 也可被 Node/PAD 读取）
try {
  $json = $result | ConvertTo-Json -Depth 6
  $dir = Split-Path -Parent $OutFile
  if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  [System.IO.File]::WriteAllText($OutFile, $json, (New-Object System.Text.UTF8Encoding($false)))
  Write-Output "READBACK_JSON=$OutFile"
}
catch {
  [Console]::Error.WriteLine("READBACK_JSON_WRITE_FAILED: $($_.Exception.Message)")
  exit $script:ExitError
}

if ($null -ne $result['error']) {
  [Console]::Error.WriteLine("READBACK_FAILED: $($result['error'])")
}

exit $exitCode
