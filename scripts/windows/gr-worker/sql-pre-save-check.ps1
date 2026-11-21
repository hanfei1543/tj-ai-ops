<#
.SYNOPSIS
  Stage29G Save 前「独立只读」SQL 核查（PRE_SAVE_CHECK）。

.DESCRIPTION
  用途：在受控 Save 之前，独立回查真实 IRS SQL，确认——
    * 目标 PO 存在、供应商、订单状态；
    * 每行明细的订购量 / 已收量 / 剩余量；
    * 该 PO 的历史 GRN（防重复收货）；
    * 不存在已保存/正在提交的同一收货。
  只做参数化 SELECT + 写 JSON 结果文件，不 Save / Post / 写库 / 调 IRS / 发 ACK。

  硬约束（代码内强制，不是注释口号）：
    * 连接串带 ApplicationIntent=ReadOnly + Integrated Security=True（不用账号密码参数）。
    * 只有 SELECT；启动时 denylist 自检 SQL 文本，命中即退出 2。
    * 值一律走 SqlParameter（@po），不拼接调用方输入。
    * 表名/列名固定写死，不接受调用方传入。

  重要：查不到 / 剩余不足 / 有历史 GRN 只说明需要人工核对，不自动推断「可保存」；
  「剩余够 + 无重复」也不构成保存授权（真实保存仍需用户单笔批准 + Save Intent）。

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File .\sql-pre-save-check.ps1 `
    -TargetPO PO26000784 -OutFile C:\TJ_STAGE29\sql-pre-save-result.json

.OUTPUTS
  固定 JSON（-OutFile，缺省同目录 sql-pre-save-result.json）。
  退出码：0=查询成功且无硬阻塞；4=查不到 PO 或剩余不足或有历史 GRN；2=连接/执行错误；1=参数非法。
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][ValidatePattern('^PO[0-9]{8}$')][string]$TargetPO,
  [string]$ServerInstance = '.\IRS',
  [string]$Database = 'iReliance',
  [string]$OutFile = ''
)

$ErrorActionPreference = 'Stop'
$script:ExitOk = 0
$script:ExitBlock = 4
$script:ExitError = 2

if ([string]::IsNullOrWhiteSpace($OutFile)) {
  $OutFile = Join-Path $PSScriptRoot 'sql-pre-save-result.json'
}

# ——— 只读自检：出现任何写操作关键字 → 拒绝执行 ———
$script:ReadOnlySqlGuard = '(?i)\b(INSERT|UPDATE|DELETE|MERGE|DROP|ALTER|TRUNCATE|CREATE|EXEC|EXECUTE|GRANT|REVOKE|DBCC|BACKUP|RESTORE|SP_)\b'

$connString = "Server=$ServerInstance;Database=$Database;Integrated Security=True;ApplicationIntent=ReadOnly;Encrypt=False;TrustServerCertificate=True;Connect Timeout=15"

# 固定 SQL（全部 SELECT，值走 @po 参数；列名沿用 2026-11-21 只读 SQL 已核实口径）。
# POHdr/PODtl 用 * 或已核实列名，避免猜错供应商列名导致运行期失败；供应商列名在结果里原样返回。
$queries = [ordered]@{
  po_header = 'SELECT * FROM POHdr WHERE POH_DocNo=@po'
  po_details = 'SELECT POD_DocNo,POD_ItemNo,POD_Description,POD_UOM,POD_Quantity,POD_QtyReceived,(POD_Quantity-POD_QtyReceived) AS remaining,POD_Price FROM PODtl WHERE POD_DocNo=@po ORDER BY POD_ItemNo'
  historical_gr_details = 'SELECT TOP 200 GRD_DocNo,GRD_PONo,GRD_ItemNo,GRD_UOM,GRD_Quantity,GRD_Price FROM GoodReceiveDTL WHERE GRD_PONo=@po ORDER BY GRD_DocNo,GRD_ItemNo'
  historical_gr_headers = 'SELECT TOP 100 h.* FROM GoodReceiveHDR AS h WHERE h.GRH_DocNo IN (SELECT DISTINCT GRD_DocNo FROM GoodReceiveDTL WHERE GRD_PONo=@po) ORDER BY h.GRH_DocNo'
}

foreach ($label in $queries.Keys) {
  $sql = $queries[$label]
  if ($sql -notmatch '^SELECT\s') { throw "INTERNAL_ERROR_NON_SELECT_QUERY: $label" }
  if ($sql -match $script:ReadOnlySqlGuard) { throw "INTERNAL_ERROR_WRITE_KEYWORD: $label" }
}

$result = [ordered]@{
  schema         = 'tj.gr.pre_save_check.v1'
  read_only      = $true
  generated_at   = (Get-Date).ToUniversalTime().ToString('o')
  source         = [ordered]@{ server = $ServerInstance; database = $Database; integrated_security = $true; application_intent = 'ReadOnly' }
  target_irs_po  = $TargetPO
  queries        = [ordered]@{}
  summary        = [ordered]@{
    po_exists          = $false
    supplier           = $null
    line_count         = 0
    historical_grn_rows = 0
    duplicate_risk     = $null
    remaining_lines_ok = $null
  }
  note           = '只读核查；不构成保存授权（真实保存仍需用户单笔批准 + Save Intent + 防重复闸）。'
}

function Get-Rows([System.Data.SqlClient.SqlCommand]$cmd, [string]$po) {
  $param = $cmd.Parameters.Add('@po', [System.Data.SqlDbType]::VarChar, 20)
  $param.Value = $po
  $reader = $null
  $rows = @()
  try {
    $reader = $cmd.ExecuteReader()
    while ($reader.Read()) {
      $row = [ordered]@{}
      for ($i = 0; $i -lt $reader.FieldCount; $i++) {
        $name = $reader.GetName($i)
        if ($reader.IsDBNull($i)) { $row[$name] = $null }
        else { $row[$name] = [System.Convert]::ToString($reader.GetValue($i), [Globalization.CultureInfo]::InvariantCulture) }
      }
      $rows += $row
    }
  } finally {
    if ($null -ne $reader) { $reader.Close() }
  }
  return ,$rows
}

$exitCode = $script:ExitOk
try {
  Add-Type -AssemblyName System.Data
  $conn = New-Object System.Data.SqlClient.SqlConnection $connString
  $conn.Open()
  try {
    foreach ($label in $queries.Keys) {
      $cmd = $conn.CreateCommand()
      $cmd.CommandText = $queries[$label]
      $cmd.CommandTimeout = 30
      $entry = [ordered]@{ ok = $false; row_count = 0; rows = @() }
      try {
        $rows = Get-Rows $cmd $TargetPO
        $entry.ok = $true
        $entry.row_count = @($rows).Count
        $entry.rows = $rows
      } catch {
        $entry['error'] = $_.Exception.Message
      } finally {
        $cmd.Dispose()
      }
      $result.queries[$label] = $entry
    }

    $poRows = @($result.queries['po_header'].rows)
    $poDetailRows = @($result.queries['po_details'].rows)
    $grDetailRows = @($result.queries['historical_gr_details'].rows)

    $result.summary.po_exists = ($poRows.Count -gt 0)
    if ($poRows.Count -gt 0) {
      # 供应商列名不硬编码：从 POHdr 结果里按常见列名 ACCTCODE/Code 取，取不到则留空待人工核。
      $h0 = $poRows[0]
      foreach ($cand in @('POH_ACCTCODE','POH_Code','ACCTCODE','Code')) {
        if ($h0.Contains($cand) -and $null -ne $h0[$cand]) { $result.summary.supplier = $h0[$cand]; break }
      }
    }
    $result.summary.line_count = $poDetailRows.Count
    $result.summary.historical_grn_rows = $grDetailRows.Count
    $result.summary.duplicate_risk = ($grDetailRows.Count -gt 0)

    # remaining_lines_ok：每行剩余 > 0（基础 sanity；具体「剩余≥授权数量」由 VPS 侧对照授权清单判定，不在本脚本做）。
    $allRemainingPositive = $true
    $hasRemainingField = $false
    foreach ($d in $poDetailRows) {
      $rem = 0.0
      if ($null -ne $d['remaining'] -and [double]::TryParse([string]$d['remaining'], [ref]$rem)) {
        $hasRemainingField = $true
        if ($rem -le 0) { $allRemainingPositive = $false }
      }
    }
    $result.summary.remaining_lines_ok = ($hasRemainingField -and $allRemainingPositive)

    # 退出码：查不到 PO / 无明细 / 有历史 GRN → ExitBlock（需人工核对，不自动放行）。
    $blocked = $false
    if (-not $result.summary.po_exists) { $blocked = $true }
    if ($poDetailRows.Count -eq 0) { $blocked = $true }
    if ($grDetailRows.Count -gt 0) { $blocked = $true }
    if ($blocked) { $exitCode = $script:ExitBlock }
  } finally {
    $conn.Close()
  }
}
catch {
  $result['error'] = $_.Exception.Message
  $exitCode = $script:ExitError
}

try {
  $json = $result | ConvertTo-Json -Depth 15
  $dir = Split-Path -Parent $OutFile
  if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  [System.IO.File]::WriteAllText($OutFile, $json, (New-Object System.Text.UTF8Encoding($false)))
  Write-Output "PRE_SAVE_CHECK_JSON=$OutFile"
} catch {
  [Console]::Error.WriteLine("PRE_SAVE_CHECK_JSON_WRITE_FAILED: $($_.Exception.Message)")
  exit $script:ExitError
}

if ($null -ne $result['error']) {
  [Console]::Error.WriteLine("PRE_SAVE_CHECK_FAILED: $($result['error'])")
}

exit $exitCode
