# Looks for personal data before a push. Run it from the repository folder:
#   powershell -ExecutionPolicy Bypass -File .\check-privacy.ps1
$patterns = @(
  '\+\s?\d{2}[\s\-\(\)]*\d{2,4}[\s\-\)]*\d{3,}',        # phone numbers with a country code
  '\b0\d{2,4}[\s\-/]?\d{3}[\s\-]?\d{2,4}\b',            # phone numbers without one
  '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}',     # e-mail addresses
  '\b\d{9,11}\b',                                       # student and identity numbers
  'mailto:', 'tel:'
)
$files = Get-ChildItem -Recurse -File -Include *.html,*.css,*.js,*.mjs,*.md,*.txt,*.json,*.svg |
  Where-Object { $_.FullName -notmatch '[\\/](\.git|vendor|fonts)[\\/]' }
$hits = foreach ($p in $patterns) { $files | Select-String -Pattern $p }
if ($hits) {
  Write-Host "Possible personal data found:" -ForegroundColor Red
  $hits | ForEach-Object { Write-Host ("  {0}:{1}  {2}" -f $_.Path, $_.LineNumber, $_.Line.Trim()) }
  exit 1
}
Write-Host "Clean: no phone numbers, e-mail addresses or student numbers found." -ForegroundColor Green
