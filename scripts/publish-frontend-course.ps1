[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string] $Checkout,
  [Parameter(Mandatory = $true)][string] $Inbox,
  [switch] $CheckOnly
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$OutputEncoding = [Console]::OutputEncoding

$checkoutPath = (Resolve-Path -LiteralPath $Checkout).Path
$inboxPath = (Resolve-Path -LiteralPath $Inbox).Path
$expectedRemote = 'https://github.com/skylercong-cloud/Shopify-Note.git'
$contentPath = 'site/frontend/content'
$importer = Join-Path $checkoutPath 'scripts/import-frontend-course.cjs'
$env:GIT_TERMINAL_PROMPT = '0'

function Invoke-Git {
  param([Parameter(ValueFromRemainingArguments = $true)][string[]] $GitArguments)
  & git.exe -C $checkoutPath -c 'credential.helper=' -c 'credential.helper=!gh auth git-credential' @GitArguments
  if ($LASTEXITCODE -ne 0) { throw "Git $($GitArguments[0]) failed ($LASTEXITCODE)." }
}

function Get-ImportPlan {
  $json = & node.exe $importer --inbox $inboxPath --dry-run
  if ($json) { return $json | ConvertFrom-Json }
  throw 'The importer did not return a plan.'
}

$previousDirectory = Get-Location
try {
  Set-Location -LiteralPath $checkoutPath
  if ((Invoke-Git remote get-url origin) -ne $expectedRemote -or (Invoke-Git branch --show-current) -ne 'master') {
    throw 'Choose a dedicated Shopify-Note master checkout for course publishing.'
  }
  if ($CheckOnly) {
    Get-ImportPlan | ConvertTo-Json -Depth 6
    exit 0
  }

  $dirty = @(Invoke-Git status --porcelain)
  $unexpected = @($dirty | Where-Object { $_ -notmatch '^[ MADRCU?!]{2} site/frontend/content/' })
  if ($unexpected.Count) { throw 'The publishing checkout contains edits outside the frontend course.' }

  # Retry a course commit left by a temporary push failure before starting another import.
  $ahead = [int](Invoke-Git rev-list --count origin/master..HEAD)
  $plan = Get-ImportPlan
  if (!$ahead -and !$dirty.Count -and !$plan.imported.Count -and !$plan.rejected.Count) { exit 0 }

  Invoke-Git fetch origin master | Out-Null
  if ($ahead) {
    $changed = @(Invoke-Git diff --name-only origin/master...HEAD)
    if (!$changed.Count -or @($changed | Where-Object { $_ -notlike "$contentPath/*" }).Count) {
      throw 'The unpublished commits contain files outside the frontend course.'
    }
    if ($dirty.Count) { throw 'The publishing checkout has both an unpublished commit and uncommitted edits.' }
    try {
      Invoke-Git rebase origin/master
    } catch {
      Invoke-Git rebase --abort
      throw
    }
    Invoke-Git push origin HEAD:master
  } elseif (!$dirty.Count) {
    Invoke-Git merge --ff-only origin/master
  } else {
    if ((Invoke-Git rev-list --count HEAD..origin/master) -ne '0') {
      throw 'The publishing checkout has uncommitted course files and the remote branch has advanced.'
    }
  }

  $result = & node.exe $importer --inbox $inboxPath
  if (!$result) { throw 'The importer did not return a result.' }
  $report = $result | ConvertFrom-Json
  if (@(Invoke-Git status --porcelain -- $contentPath).Count) {
    & node.exe (Join-Path $checkoutPath 'scripts/check-course.cjs') | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'The existing course integrity check failed.' }
    Invoke-Git add -A -- $contentPath
    Invoke-Git diff --cached --check
    Invoke-Git commit -m 'Publish archived frontend course materials'
    Invoke-Git push origin HEAD:master
  }
  $result
  if ($report.rejected.Count) { exit 1 }
} finally {
  Set-Location -LiteralPath $previousDirectory.Path
}
