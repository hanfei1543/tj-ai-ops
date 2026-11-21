<#
.SYNOPSIS
  Stage29G post-save independent read-only SQL check (Goods Received Note).

.DESCRIPTION
  After Worker / PAD reports a successful Save, this script independently re-queries
  SQL to confirm the document really exists and line count / fields match. It does one
  thing only: parameterized SELECT + write JSON result file.

  Hard constraints (enforced in code, not comments):
    * connection string has ApplicationIntent=ReadOnly + Integrated Security=True
      (no account/password params).
    * SELECT only; startup denylist self-check on SQL text, exit 2 on hit.
    * table names / join column only from caller, validated against an identifier
      whitelist; every other value goes through SqlParameter.
    * no Save / Post / DB write / IRS call / Website ACK.

  Important: "not found" or "mismatch" only means manual review is needed, NOT a
  failed-Save conclusion. Conversely, "found + matches" only allows a verified ACK
  when "real Save + authenticated identity match" both hold. Receipt date is
  GRH_PostDate / GRH_UpdDate from SQL (the GR form has no independent GR Date field;
  never use InvoiceDate as the receipt date).

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\post-save-readback.ps1 `
    -ServerInstance ".\IRS" -Database "iReliance" `
    -DocNo "" -AcctCode "4000/C17" -PoNo "PO26000784" -ItemNo "1010001000004" `
    -ExpectedLineCount 2

.OUTPUTS
  post-save-readback.json (script dir).
  Exit code: 0=found and line count matches; 4=not found / count mismatch; 2=conn/exec error; 1=bad param (incl. identifier whitelist).
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$ServerInstance,
  [Parameter(Mandatory = $true)][string]$Database,

  # match conditions (empty = no filter on that field)
  [string]$DocNo = '',
  [string]$AcctCode = '',
  [string]$PoNo = '',
  [string]$ItemNo = '',
  [string]$Uom = '',
  [string]$Quantity = '',
  [string]$Price = '',

  # expected line count: -1 = do not check
  [int]$ExpectedLineCount = -1,

  # table / join column: real IRS schema verified 2026-11-21 via read-only SQL; defaults correct.
  #   GoodReceiveHDR(GRH_DocNo) <- GoodReceiveDTL(GRD_DocNo); detail-side join column is GRD_DocNo.
  [string]$HeadTable = 'GoodReceiveHDR',
  [string]$DetailTable = 'GoodReceiveDTL',
  [string]$JoinColumn = 'GRD_DocNo',

  # result JSON (fixed path: post-save-readback.json in script dir by default)
  [string]$OutFile = ''
)

$ErrorActionPreference = 'Stop'
$script:ExitOk = 0
$script:ExitNoRows = 4
$script:ExitError = 2

if ([string]::IsNullOrWhiteSpace($OutFile)) {
  $OutFile = Join-Path $PSScriptRoot 'post-save-readback.json'
}

# read-only self-check: any write keyword in SQL -> refuse to execute
$script:ReadOnlySqlGuard = '(?i)\b(INSERT|UPDATE|DELETE|MERGE|DROP|ALTER|TRUNCATE|CREATE|EXEC|EXECUTE|GRANT|REVOKE|DBCC|BACKUP|RESTORE|SP_)\b'

function Assert-Identifier([string]$name, [string]$what) {
  if ($name -notmatch '^[A-Za-z_][A-Za-z0-9_$]*(\.[A-Za-z_][A-Za-z0-9_$]*)?$') {
    throw "invalid identifier ($what): $name"
  }
  return $name
}

function ConvertTo-NullableDecimal([string]$raw) {
  if ([string]::IsNullOrWhiteSpace($raw)) { return $null }
  $t = $raw.Trim()
  if ($t -notmatch '^\d+(\.\d+)?$') { throw "not a valid decimal: $raw" }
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

# read-only SELECT: field names follow the verified GRD/GRH prefix convention; no columns guessed beyond the JOIN semantics.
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

# double safety: SQL must pass denylist and start with SELECT
if ($script:SqlText -match $script:ReadOnlySqlGuard) {
  [Console]::Error.WriteLine('READONLY_SQL_VIOLATION: SQL text contains write keyword, refusing to execute')
  exit $script:ExitError
}
if ($script:SqlText.TrimStart() -notmatch '(?i)^SELECT\b') {
  [Console]::Error.WriteLine('READONLY_SQL_VIOLATION: SQL is not a SELECT statement, refusing to execute')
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
  note            = 'Read-only check; not proof of Save, and not a basis for verified ACK (still needs real Save + authenticated identity match).'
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

# write result JSON (UTF-8 no BOM, readable by Node/PAD)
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
