Unicode true
RequestExecutionLevel user
ManifestDPIAware true
SetCompressor zlib
Name "NoteSlide"
BrandingText "NoteSlide 3.0"
OutFile "@OUT@"
!define MUI_ICON "@APPICON@"
!define MUI_UNICON "@APPICON@"
VIProductVersion "3.0.0.0"
VIAddVersionKey /LANG=1033 "ProductName" "NoteSlide"
VIAddVersionKey /LANG=1033 "ProductVersion" "3.0.0"
VIAddVersionKey /LANG=1033 "FileVersion" "3.0.0.0"
VIAddVersionKey /LANG=1033 "FileDescription" "NoteSlide Setup"
VIAddVersionKey /LANG=1033 "LegalCopyright" "NoteSlide"
!include "x64.nsh"
!include "LogicLib.nsh"
!include "MUI2.nsh"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"
AutoCloseWindow true

!define HOME "@HOME@"
!define REG "@REG@"
!define DESK "@DESK@"
!define MENU "@MENU@"
!define APPKEY "${REG}\Microsoft\Windows\CurrentVersion\Uninstall\NoteSlide"
!define EXT "${REG}\Classes\.noteslide"
!define CLASS "${REG}\Classes\NoteSlide.Document"
!define APPICO "resources\app\assets\app.ico"
!define DOCICO "resources\app\assets\doc.ico"

!macro initialize
  SetShellVarContext current
  SetRegView 64
  StrCpy $INSTDIR "${HOME}"
!macroend

!macro notifyShell
  !ifndef ISOLATED
    System::Call 'shell32::SHChangeNotify(i 0x08000000,i 0,p 0,p 0)'
  !endif
!macroend

!macro requireClosed
  ${If} ${FileExists} "$INSTDIR\NoteSlide.exe"
    ; OPEN_EXISTING, exclusive write handle. Never create or truncate this file.
    System::Call 'kernel32::CreateFileW(w "$INSTDIR\NoteSlide.exe", i 0x40000000, i 0, p 0, i 3, i 0, p 0) p.r1'
    ${If} $1 == -1
      MessageBox MB_ICONSTOP "请关闭正在运行的 NoteSlide 后重试。" /SD IDOK
      Abort
    ${EndIf}
    System::Call 'kernel32::CloseHandle(p r1)'
  ${EndIf}
!macroend

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "NoteSlide 需要 64 位 Windows。" /SD IDOK
    Abort
  ${EndIf}
  !insertmacro initialize
FunctionEnd

Function un.onInit
  !insertmacro initialize
  ReadRegStr $0 HKCU "${APPKEY}" "InstallLocation"
  ${If} $0 != "$INSTDIR"
    Abort
  ${EndIf}
FunctionEnd

Section "NoteSlide"
  ReadRegStr $0 HKCU "${APPKEY}" "InstallLocation"
  ${If} $0 != "$INSTDIR"
  ${AndIf} ${FileExists} "$INSTDIR\*.*"
    MessageBox MB_ICONSTOP "安装目录已被占用。请检查 $INSTDIR。" /SD IDOK
    Abort
  ${EndIf}
  ${If} $0 != "$INSTDIR"
    ${If} ${FileExists} "${DESK}\NoteSlide.lnk"
    ${OrIf} ${FileExists} "${MENU}\NoteSlide.lnk"
      MessageBox MB_ICONSTOP "已存在同名快捷方式。请先重命名后重试。" /SD IDOK
      Abort
    ${EndIf}
  ${EndIf}
  !insertmacro requireClosed
  SetOverwrite on
  ClearErrors
@FILES@
  IfErrors extractionError
  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  IfErrors extractionError
  ClearErrors
  CreateDirectory "${DESK}"
  CreateDirectory "${MENU}"
  CreateShortcut "${DESK}\NoteSlide.lnk" "$INSTDIR\NoteSlide.exe" "" "$INSTDIR\${APPICO}" 0
  CreateShortcut "${MENU}\NoteSlide.lnk" "$INSTDIR\NoteSlide.exe" "" "$INSTDIR\${APPICO}" 0

  WriteRegStr HKCU "${APPKEY}" "DisplayName" "NoteSlide"
  WriteRegStr HKCU "${APPKEY}" "DisplayVersion" "3.0.0"
  WriteRegStr HKCU "${APPKEY}" "Publisher" "NoteSlide"
  WriteRegStr HKCU "${APPKEY}" "DisplayIcon" "$INSTDIR\NoteSlide.exe,0"
  WriteRegStr HKCU "${APPKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${APPKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${APPKEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${APPKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${APPKEY}" "NoRepair" 1
  WriteRegDWORD HKCU "${APPKEY}" "EstimatedSize" @KIB@
  IfErrors setupError

  ; Preserve any previous per-user association, including across repairs.
  ReadRegStr $0 HKCU "${EXT}" ""
  ClearErrors
  ${If} $0 != "NoteSlide.Document"
    WriteRegStr HKCU "${APPKEY}" "PreviousProgID" "$0"
  ${EndIf}
  WriteRegStr HKCU "${CLASS}" "" "NoteSlide 科研演示文稿"
  WriteRegStr HKCU "${CLASS}\DefaultIcon" "" '"$INSTDIR\${DOCICO}",0'
  WriteRegStr HKCU "${CLASS}\shell\open\command" "" '"$INSTDIR\NoteSlide.exe" "%1"'
  WriteRegStr HKCU "${EXT}" "" "NoteSlide.Document"
  IfErrors setupError
  !insertmacro notifyShell
  Goto done
extractionError:
  MessageBox MB_ICONSTOP "无法写入程序文件或卸载程序，请检查磁盘空间与目录权限。" /SD IDOK
  Abort
setupError:
  MessageBox MB_ICONSTOP "无法注册快捷方式或文件关联，请检查当前账户的写入权限。" /SD IDOK
  Abort
done:
SectionEnd

Section "Uninstall"
  !insertmacro requireClosed
  ReadRegStr $0 HKCU "${EXT}" ""
  ${If} $0 == "NoteSlide.Document"
    ReadRegStr $1 HKCU "${APPKEY}" "PreviousProgID"
    ${If} $1 == ""
      DeleteRegValue HKCU "${EXT}" ""
      DeleteRegKey /ifempty HKCU "${EXT}"
    ${Else}
      WriteRegStr HKCU "${EXT}" "" "$1"
    ${EndIf}
  ${EndIf}
  ReadRegStr $0 HKCU "${CLASS}\shell\open\command" ""
  ${If} $0 == '"$INSTDIR\NoteSlide.exe" "%1"'
    DeleteRegKey HKCU "${CLASS}"
  ${EndIf}
  DeleteRegKey HKCU "${APPKEY}"
  !insertmacro notifyShell
  Delete "${DESK}\NoteSlide.lnk"
  Delete "${MENU}\NoteSlide.lnk"
  ; Only remove files from this exact build. Never recurse into user folders.
@REMOVE@
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
