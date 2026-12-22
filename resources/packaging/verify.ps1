param([Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')][string]$Id)
$ErrorActionPreference='Stop'
# Node may inherit PowerShell 7 modules. Load the local Windows PowerShell 5.1 cmdlets.
$env:PSModulePath="$PSHOME\Modules"
$project=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).Path
$folder=Join-Path $project 'output\v3.2\package'
$root=Join-Path $folder "test-$Id"
$reg="HKCU:\Software\NoteSlide.InstallTest.$Id"
$manifest=Get-Content -Encoding UTF8 -LiteralPath "$folder\isolated.json" -Raw|ConvertFrom-Json
$source="$folder\test-installer.exe"
$homeName=([string][char]0x6d4b)+[char]0x8bd5+' '+[char]0x5b89+[char]0x88c5
$dest=Join-Path $root $homeName
$shortcuts=@("$root\Desktop\NoteSlide.lnk","$root\Start Menu\NoteSlide.lnk")
$templateExt="$reg\Classes\.nstpl"
$templateClass="$reg\Classes\NoteSlide.Template"
$extension="$reg\Classes\.noteslide"
$progId="$reg\Classes\NoteSlide.Document"
$appKey="$reg\Microsoft\Windows\CurrentVersion\Uninstall\NoteSlide"

function Assert-Setup([bool]$Ok,[string]$What) {if(!$Ok){throw $What}}
function Invoke-Setup([string]$File,[string]$Options) {
  $proc=Start-Process -FilePath $File -ArgumentList $Options -Wait -PassThru -WindowStyle Hidden
  Assert-Setup ($proc.ExitCode -eq 0) "$File failed with $($proc.ExitCode)"
}
function Assert-Blocked([string]$File,[string]$Options) {
  $proc=Start-Process -FilePath $File -ArgumentList $Options -Wait -PassThru -WindowStyle Hidden
  Assert-Setup ($proc.ExitCode -ne 0) "Expected $File to detect lock"
}
function Test-Links {
  Assert-Setup ((Get-Item -LiteralPath $appKey).GetValue('DisplayVersion') -eq '3.2.0') 'Unexpected app version'
  $shell=New-Object -ComObject WScript.Shell
  foreach($file in $shortcuts){
    Assert-Setup (Test-Path -LiteralPath $file) "No shortcut at $file"
    $shortcut=$shell.CreateShortcut($file)
    Assert-Setup ($shortcut.TargetPath -eq "$dest\NoteSlide.exe") 'Incorrect shortcut target'
    Assert-Setup ($shortcut.IconLocation.Split(',')[0] -eq "$dest\resources\app\assets\app.ico") 'Incorrect shortcut icon'
  }
  Assert-Setup ((Get-Item -LiteralPath $extension).GetValue('') -eq 'NoteSlide.Document') 'Missing ProgID'
  Assert-Setup ((Get-Item -LiteralPath "$progId\DefaultIcon").GetValue('') -eq ('"'+$dest+'\resources\app\assets\doc.ico",0')) 'Missing document icon'
  Assert-Setup ((Get-Item -LiteralPath "$progId\shell\open\command").GetValue('') -eq ('"'+$dest+'\NoteSlide.exe" "%1"')) 'Invalid open command'
  Assert-Setup ((Get-Item -LiteralPath $templateExt).GetValue('') -eq 'NoteSlide.Template') 'Missing ProgID'
  Assert-Setup ((Get-Item -LiteralPath "$templateClass\DefaultIcon").GetValue('') -eq ('"'+$dest+'\resources\app\assets\tpl.ico",0')) 'Missing template icon'
  Assert-Setup ((Get-Item -LiteralPath "$templateClass\shell\open\command").GetValue('') -eq ('"'+$dest+'\NoteSlide.exe" "%1"')) 'Invalid open command'
  Assert-Setup ((Get-Item -LiteralPath $appKey).GetValue('UninstallString') -eq ('"'+$dest+'\Uninstall.exe"')) 'Uninstall string'
}
Assert-Setup (!(Test-Path -LiteralPath $root) -and !(Test-Path -LiteralPath $reg)) 'Isolation failed'
Assert-Setup ($manifest.file -eq $source -and $manifest.hash -eq (Get-FileHash -LiteralPath $source).Hash) 'Test executable mismatch'
foreach($path in @($project,"$project\output","$project\output\v3.2",$folder)){
  Assert-Setup (!((Get-Item -LiteralPath $path).Attributes -band [IO.FileAttributes]::ReparsePoint)) 'Unsafe path'
}
Add-Type -Path (Join-Path $PSScriptRoot 'Wizard.cs') -ReferencedAssemblies System.Drawing
function Invoke-Wizard([bool]$Options) {
  $wizard=Start-Process -FilePath $source -PassThru -WindowStyle Hidden
  try {
    [Wizard]::Test($wizard.Id,$folder,$dest,$Options)
    Assert-Setup ($wizard.WaitForExit(10000) -and $wizard.ExitCode -eq 0) 'Wizard did not complete'
    Assert-Setup (((Get-Item -LiteralPath $appKey).GetValue('WouldLaunch') -eq 1) -eq $Options) 'Launch option did not match'
  } finally {
    if(!$wizard.HasExited){$wizard.Kill();$wizard.WaitForExit()}
  }
}
try {
  Invoke-Wizard $false
  foreach($absent in @($shortcuts[0],$extension,$progId,$templateExt,$templateClass)){ Assert-Setup (!(Test-Path -LiteralPath $absent)) "Opt-out ignored: $absent" }
  Assert-Setup (Test-Path -LiteralPath $shortcuts[1]) 'Missing start menu link'
  Copy-Item -LiteralPath "$dest\Uninstall.exe" -Destination "$root\OptOut.exe"
  Invoke-Setup "$root\OptOut.exe" "/S _?=$dest"
  Assert-Setup (!(Test-Path -LiteralPath $appKey)) 'Opt-out uninstall failed'
  Invoke-Wizard $true
  Test-Links
  $all=@($manifest.manifest.PSObject.Properties)
  foreach($item in $all){
    $file=Join-Path $dest $item.Name
    Assert-Setup ((Get-FileHash -LiteralPath $file).Hash -eq $item.Value) "Payload mismatch $file"
  }
  $sentinel=Join-Path $dest 'keep.noteslide'
  Copy-Item -LiteralPath "$project\artifacts\v3.1\ai_generated.noteslide" -Destination $sentinel
  $preserve=(Get-FileHash -LiteralPath $sentinel).Hash
  $template=Join-Path $dest 'keep.nstpl'
  Copy-Item -LiteralPath "$project\artifacts\v3.1\ai_template.nstpl" -Destination $template
  $templateHash=(Get-FileHash -LiteralPath $template).Hash
  # Simulate an existing third-party file association and reinstall.
  Set-Item -LiteralPath $templateExt -Value 'Previous.TemplateProgID'
  Set-Item -LiteralPath $extension -Value 'Previous.ProgID'
  Invoke-Setup $source '/S'
  Test-Links
  Copy-Item -LiteralPath "$dest\Uninstall.exe" -Destination "$root\Remove.exe"
  $lock=[IO.File]::Open("$dest\NoteSlide.exe",'Open','Read','Read')
  try {
    Assert-Blocked $source '/S'
    Assert-Blocked "$root\Remove.exe" "/S _?=$dest"
    Test-Links
  } finally {$lock.Dispose()}
  Invoke-Setup "$root\Remove.exe" "/S _?=$dest"
  Assert-Setup ((Get-Item -LiteralPath $extension).GetValue('') -eq 'Previous.ProgID') 'Previous ProgID not restored'
  Assert-Setup ((Get-Item -LiteralPath $templateExt).GetValue('') -eq 'Previous.TemplateProgID') 'Prior template handler not restored'
  foreach($path in ($shortcuts+@($appKey,$progId,$templateClass))){Assert-Setup (!(Test-Path -LiteralPath $path)) "Uninstall residue $path"}
  Assert-Setup ((Get-FileHash -LiteralPath $sentinel).Hash -eq $preserve) 'Document was modified'
  Assert-Setup ((Get-FileHash -LiteralPath $template).Hash -eq $templateHash) 'Template file was modified'
  Assert-Setup (@(Get-ChildItem -LiteralPath $dest -Force).Count -eq 2) 'Installer left extra files behind'
  [pscustomobject]@{runs=3;optOut=$true;customPath=$true;launchOption=$true;blockedWhenLocked=2;files=$all.Count;document=$preserve;previousProgId='restored';previousTemplateProgId='restored';testKey=$reg;folder=$root;shortcuts=$shortcuts;setupHash=$manifest.hash}|ConvertTo-Json|Set-Content -Encoding UTF8 -LiteralPath "$folder\tested.json"
  Write-Output "Isolated setup, repair, hash parity of $($all.Count) files, association, links, uninstall and user document preservation OK."
}finally{
  if(Test-Path -LiteralPath $reg){
    Assert-Setup ($reg -eq "HKCU:\Software\NoteSlide.InstallTest.$Id") 'Bad test registry path'
    Remove-Item -LiteralPath $reg -Recurse -Force
  }
  if(Test-Path -LiteralPath $root){
    Assert-Setup ((Resolve-Path -LiteralPath $root).Path -eq (Join-Path $folder "test-$Id")) 'Bad test folder'
    foreach($obj in @((Get-Item -LiteralPath $root)) + @(Get-ChildItem -LiteralPath $root -Force -Recurse)){
      Assert-Setup (!($obj.Attributes -band [IO.FileAttributes]::ReparsePoint)) 'Refuse to traverse reparse point'
    }
    Remove-Item -LiteralPath $root -Force -Recurse
  }
  Assert-Setup (!(Test-Path -LiteralPath $root) -and !(Test-Path -LiteralPath $reg)) 'Test residue'
}
