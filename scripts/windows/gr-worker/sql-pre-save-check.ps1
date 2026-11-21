<#
.SYNOPSIS
  Stage29G pre-save read-only SQL check (PRE_SAVE_CHECK).

.DESCRIPTION
  Before a controlled Save, independently query real IRS SQL to confirm:
    * target PO exists, supplier, order status;
    * per-line ordered / received / remaining quantity;
    * historical GRN for the PO (duplicate-receipt guard);
    * no already-saved / in-flight same receipt.
  SELECT-only + JSON result file. No Save / Post / DB write / IRS call / ACK.

  Hard constraints (enforced in code, not comments):
    * connection string has ApplicationIntent=ReadOnly + Integrated Security=True
      (no account/password params).
    * SELECT only; denylist self-check on SQL text at startup, exit 2 on hit.
    * all values go through SqlParameter (@po); no caller-input concatenation.
    * table/column names hardcoded; caller cannot supply them.

  Note: "not found" / "insufficient remaining" / "has history" only means manual
  review is needed. "enough remaining + no duplicate" does NOT constitute Save
  authorization (real Save still needs single-batch user approval + Save Intent).

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File .\sql-pre-save-check.ps1 `
    -TargetPO PO26000784 -OutFile C:\TJ_STAGE29\sql-pre-save-result.json

.OUTPUTS
  Fixed JSON (-OutFile, default sql-pre-save-result.json in script dir).
  Exit code: 0=ok no hard block; 4=PO missing / no lines / has history GRN; 2=conn/exec error; 1=bad param.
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

# read-only self-check: any write keyword -> refuse to run
$script:ReadOnlySqlGuard = '(?i)\b(INSERT|UPDATE|DELETE|MERGE|DROP|ALTER|TRUNCATE|CREATE|EXEC|EXECUTE|GRANT|REVOKE|DBCC|BACKUP|RESTORE|SP_)\b'

$connString = "Server=$ServerInstance;Database=$Database;Integrated Security=True;ApplicationIntent=ReadOnly;Encrypt=False;TrustServerCertificate=True;Connect Timeout=15"

# Fixed SQL (all SELECT, value via @po param; columns per 2026-11-21 verified read-only SQL).
# POHdr uses SELECT * so we never guess the supplier column name; supplier is returned as-is in rows.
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
    po_exists           = $false
    supplier            = $null
    line_count          = 0
    historical_grn_rows = 0
    duplicate_risk      = $null
    remaining_lines_ok  = $null
  }
  note           = 'Read-only check; not Save authorization (real Save still needs single-batch user approval + Save Intent + dedup gate).'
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
      $param = $cmd.Parameters.Add('@po', [System.Data.SqlDbType]::VarChar, 20)
      $param.Value = $TargetPO
      $entry = [ordered]@{ ok = $false; row_count = 0; rows = @() }
      $reader = $null
      try {
        $reader = $cmd.ExecuteReader()
        $rows = @()
        while ($reader.Read()) {
          $row = [ordered]@{}
          for ($i = 0; $i -lt $reader.FieldCount; $i++) {
            $name = $reader.GetName($i)
            if ($reader.IsDBNull($i)) { $row[$name] = $null }
            else { $row[$name] = [System.Convert]::ToString($reader.GetValue($i), [Globalization.CultureInfo]::InvariantCulture) }
          }
          $rows += $row
        }
        $entry.ok = $true
        $entry.row_count = @($rows).Count
        $entry.rows = $rows
      }
      catch {
        $entry['error'] = $_.Exception.Message
      }
      finally {
        if ($null -ne $reader) { $reader.Close() }
        $cmd.Dispose()
      }
      $result.queries[$label] = $entry
    }

    $poRows = @($result.queries['po_header'].rows)
    $poDetailRows = @($result.queries['po_details'].rows)
    $grDetailRows = @($result.queries['historical_gr_details'].rows)

    $result.summary.po_exists = ($poRows.Count -gt 0)
    if ($poRows.Count -gt 0) {
      # supplier column not hardcoded: try common names from POHdr row; leave null for manual review if absent.
      $h0 = $poRows[0]
      foreach ($cand in @('POH_ACCTCODE','POH_Code','ACCTCODE','Code')) {
        if ($h0.Contains($cand) -and $null -ne $h0[$cand]) { $result.summary.supplier = $h0[$cand]; break }
      }
    }
    $result.summary.line_count = $poDetailRows.Count
    $result.summary.historical_grn_rows = $grDetailRows.Count
    $result.summary.duplicate_risk = ($grDetailRows.Count -gt 0)

    # remaining_lines_ok: every line remaining > 0 (basic sanity; the "remaining >= authorized qty"
    # comparison is done VPS-side against the authorization list, not here).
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

    # exit code: PO missing / no lines / has history GRN -> ExitBlock (manual review, not auto-allow)
    $blocked = $false
    if (-not $result.summary.po_exists) { $blocked = $true }
    if ($poDetailRows.Count -eq 0) { $blocked = $true }
    if ($grDetailRows.Count -gt 0) { $blocked = $true }
    if ($blocked) { $exitCode = $script:ExitBlock }
  }
  finally {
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
}
catch {
  [Console]::Error.WriteLine("PRE_SAVE_CHECK_JSON_WRITE_FAILED: $($_.Exception.Message)")
  exit $script:ExitError
}

if ($null -ne $result['error']) {
  [Console]::Error.WriteLine("PRE_SAVE_CHECK_FAILED: $($result['error'])")
}

exit $exitCode
