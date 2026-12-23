Unicode true
RequestExecutionLevel user
SilentInstall silent
ManifestDPIAware true
SetCompressor /SOLID lzma
SetCompressorDictSize 32
Name "NoteSlide"
OutFile "@OUT@"
Icon "@APPICON@"
VIProductVersion "5.0.0.0"
VIAddVersionKey /LANG=1033 "ProductName" "NoteSlide"
VIAddVersionKey /LANG=1033 "ProductVersion" "5.0.0"
VIAddVersionKey /LANG=1033 "FileVersion" "5.0.0.0"
VIAddVersionKey /LANG=1033 "FileDescription" "NoteSlide Portable"
VIAddVersionKey /LANG=1033 "LegalCopyright" "NoteSlide"
!include "FileFunc.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"

Var Mutex
Var Args
Var Cwd

Section
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "NoteSlide 需要 64 位 Windows。"
    Abort
  ${EndIf}
  ${GetParameters} $Args
  System::Call 'kernel32::GetCurrentDirectoryW(i ${NSIS_MAX_STRLEN}, w .r0)'
  StrCpy $Cwd $0
  ReadEnvStr $0 "LOCALAPPDATA"
  ${If} $0 == ""
    StrCpy $0 $LOCALAPPDATA
  ${EndIf}
  StrCpy $INSTDIR "$0\NoteSlide-Portable\5.0.0\@STAMP@"

  ; A second launch must not race a first extraction.
  System::Call 'kernel32::CreateMutexW(p 0, i 0, w "Local\NoteSlide-Portable-5.0.0") p.r1'
  StrCpy $Mutex $1
  System::Call 'kernel32::WaitForSingleObject(p r1, i 120000) i.r2'
  ${If} $2 != 0
  ${AndIf} $2 != 128
    Goto failed
  ${EndIf}

  IfFileExists "$INSTDIR\ready-@STAMP@" 0 unpack
@CHECK@
  Goto ready

unpack:
  ClearErrors
  SetOverwrite on
@FILES@
  IfErrors failed
  FileOpen $0 "$INSTDIR\ready-@STAMP@" w
  IfErrors failed
  FileWrite $0 "@STAMP@"
  FileClose $0
  IfErrors failed
ready:
  System::Call 'kernel32::ReleaseMutex(p $Mutex)'
  System::Call 'kernel32::CloseHandle(p $Mutex)'
  ; Preserve quoting and the caller's working directory for relative paths.
  SetOutPath "$Cwd"
  ; Optional file association repair must target this stable launcher, not its cache.
  System::Call 'kernel32::SetEnvironmentVariableW(w "NOTESLIDE_PORTABLE_EXE", w "$EXEPATH")'
  ClearErrors
  Exec '"$INSTDIR\NoteSlide.exe" $Args'
  IfErrors failed
  Goto done
failed:
  MessageBox MB_ICONSTOP "无法准备 NoteSlide。请关闭已有窗口并检查本机缓存目录可写且有足够空间。$\r$\n$INSTDIR"
  Abort
done:
SectionEnd
