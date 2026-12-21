param(
  [ValidateSet("start", "stop", "status")]
  [string]$Action = "status"
)

$bin = "C:\Program Files\PostgreSQL\18\bin"
$baseDir = Join-Path $env:LOCALAPPDATA "ExamSeatX"
$dataDir = Join-Path $baseDir "pgdata5433"
$logFile = Join-Path $baseDir "pg5433.log"

switch ($Action) {
  "start"  { & "$bin\pg_ctl.exe" -D $dataDir -l $logFile -w start }
  "stop"   { & "$bin\pg_ctl.exe" -D $dataDir -m fast stop }
  "status" { & "$bin\pg_ctl.exe" -D $dataDir status }
}
