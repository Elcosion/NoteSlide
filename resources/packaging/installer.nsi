Unicode true
RequestExecutionLevel user
ManifestDPIAware true
SetFont "Microsoft YaHei UI" 9
SetCompressor /SOLID lzma
SetCompressorDictSize 32
Name "NoteSlide"
BrandingText "NoteSlide 5.0.0"
OutFile "@OUT@"
!define MUI_ICON "@APPICON@"
!define MUI_UNICON "@APPICON@"
VIProductVersion "5.0.0.0"
VIAddVersionKey /LANG=1033 "ProductName" "NoteSlide"
VIAddVersionKey /LANG=1033 "ProductVersion" "5.0.0"
VIAddVersionKey /LANG=1033 "FileVersion" "5.0.0.0"
VIAddVersionKey /LANG=1033 "FileDescription" "NoteSlide Setup"
VIAddVersionKey /LANG=1033 "LegalCopyright" "NoteSlide"
!include "x64.nsh"
!include "LogicLib.nsh"
!include "MUI2.nsh"
!include "nsDialogs.nsh"
!include "FileFunc.nsh"
!define MUI_INSTFILESPAGE_FINISHHEADER_TEXT "安装完成"
!define MUI_INSTFILESPAGE_FINISHHEADER_SUBTEXT "现在可以开始制作科研演示文稿。"
Page custom preferences savePreferences
!define MUI_PAGE_CUSTOMFUNCTION_SHOW progress
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"
AutoCloseWindow false
ShowInstDetails nevershow

!define HOME "@HOME@"
!define REG "@REG@"
!define DESK "@DESK@"
!define MENU "@MENU@"
!define APPKEY "${REG}\Microsoft\Windows\CurrentVersion\Uninstall\NoteSlide"
!define EXT "${REG}\Classes\.noteslide"
!define TPLEXT "${REG}\Classes\.nstpl"
!define TPLCLASS "${REG}\Classes\NoteSlide.Template"
!define TPLICO "resources\app\assets\tpl.ico"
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

; The packaged helper reads the unexpanded user Path, without NSIS string limits.
!macro commandPath Action
  !ifndef ISOLATED
    ClearErrors
    ExecWait '"$INSTDIR\NoteSlide.exe" --${Action}-command' $0
    ${If} ${Errors}
    ${OrIf} $0 != 0
      MessageBox MB_ICONEXCLAMATION "无法更新用户 PATH。请检查 Windows PowerShell 和账户权限后重试。" /SD IDOK
    ${EndIf}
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


Var PathBox
Var DesktopBox
Var AssociateBox
Var CommandBox
Var CommandEnabled
Var LaunchBox
Var DesktopLink
Var Associate
Var Previous
Var HadShortcut
Var HadAssociation

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "NoteSlide 需要 64 位 Windows。" /SD IDOK
    Abort
  ${EndIf}
  !insertmacro initialize
  ReadRegStr $Previous HKCU "${APPKEY}" "InstallLocation"
  StrCpy $DesktopLink 1
  StrCpy $Associate 1
  StrCpy $CommandEnabled 1
  ${If} $Previous != ""
    StrCpy $INSTDIR $Previous
    ; v3.0.0 always created both and stored no option flags.
    ClearErrors
    ReadRegDWORD $HadShortcut HKCU "${APPKEY}" "Shortcut"
    ${If} ${Errors}
      StrCpy $HadShortcut 1
    ${EndIf}
    ClearErrors
    ReadRegDWORD $HadAssociation HKCU "${APPKEY}" "Associate"
    ${If} ${Errors}
      StrCpy $HadAssociation 1
    ${EndIf}
    StrCpy $DesktopLink $HadShortcut
    StrCpy $Associate $HadAssociation
    ClearErrors
    ReadRegDWORD $CommandEnabled HKCU "${APPKEY}" "Command"
    ${If} ${Errors}
      StrCpy $CommandEnabled 1
    ${EndIf}
  ${EndIf}
FunctionEnd

Function un.onInit
  SetShellVarContext current
  SetRegView 64
  ReadRegStr $0 HKCU "${APPKEY}" "InstallLocation"
  ${If} $0 != "$INSTDIR"
    Abort
  ${EndIf}
FunctionEnd

Function preferences
  !insertmacro MUI_HEADER_TEXT "安装 NoteSlide" "选择安装位置和打开文稿的方式。"
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateLabel} 0 6u 100% 12u "安装目录"
  Pop $1
  ${NSD_CreateDirRequest} 0 22u 193u 16u "$INSTDIR"
  Pop $PathBox
  ${NSD_CreateButton} 196u 20u 103u 20u "浏览 / 更改安装目录…"
  Pop $1
  ${NSD_OnClick} $1 browse
  ${NSD_CreateLabel} 0 44u 100% 11u "仅为当前用户安装，至少需要 @MB@ MB 可用空间。"
  Pop $1
  SetCtlColors $1 0x62656C 0xF0F0F0
  ${NSD_CreateCheckbox} 0 63u 100% 14u "创建桌面快捷方式"
  Pop $DesktopBox
  ${NSD_SetState} $DesktopBox $DesktopLink
  ${NSD_CreateCheckbox} 0 83u 100% 14u "将 .noteslide 文稿和 .nstpl 模板关联到 NoteSlide"
  Pop $AssociateBox
  ${NSD_SetState} $AssociateBox $Associate
  ${NSD_CreateCheckbox} 0 103u 100% 14u "将 noteslide 命令添加到 PATH（供 Codex / AI 终端直接调用）"
  Pop $CommandBox
  ${NSD_SetState} $CommandBox $CommandEnabled
  nsDialogs::Show
FunctionEnd

Function browse
  Pop $0
  ${NSD_GetText} $PathBox $1
  nsDialogs::SelectFolderDialog "选择安装目录" "$1"
  Pop $0
  ${If} $0 != error
    ${NSD_SetText} $PathBox $0
  ${EndIf}
FunctionEnd

Function savePreferences
  ${NSD_GetText} $PathBox $1
  ${NSD_GetState} $DesktopBox $DesktopLink
  ${NSD_GetState} $AssociateBox $Associate
  ${NSD_GetState} $CommandBox $CommandEnabled
  StrCpy $2 $1 2 1
  StrLen $3 $1
  ${If} $2 != ":\"
  ${OrIf} $3 < 4
  ${OrIf} $3 > 160
    MessageBox MB_ICONEXCLAMATION "请填写本机磁盘上的完整子目录路径，长度不超过 160 个字符。"
    Abort
  ${EndIf}
  ClearErrors
  System::Call 'kernel32::GetFullPathNameW(w r1,i ${NSIS_MAX_STRLEN},w .r2,p 0)i.r3'
  IntCmp $3 0 noAccess noAccess
  StrCpy $INSTDIR "$2"
  !ifdef ISOLATED
    ${If} $INSTDIR != "@CUSTOM@"
    ${AndIf} $INSTDIR != "${HOME}"
      Abort
    ${EndIf}
  !endif
  ${If} $Previous != ""
  ${AndIf} $Previous != $INSTDIR
    MessageBox MB_ICONEXCLAMATION "更改安装位置前，请先卸载旧版 NoteSlide。"
    Abort
  ${EndIf}
  ${If} $Previous == ""
    FindFirst $2 $3 "$INSTDIR\*.*"
    ${While} $3 != ""
      ${If} $3 != "."
      ${AndIf} $3 != ".."
        FindClose $2
        MessageBox MB_ICONEXCLAMATION "请选择空文件夹或新目录，以保留已有文件。"
        Abort
      ${EndIf}
      FindNext $2 $3
    ${EndWhile}
    FindClose $2
  ${EndIf}
  ClearErrors
  CreateDirectory "$INSTDIR"
  IfErrors noAccess
  GetTempFileName $0 "$INSTDIR"
  IfErrors noAccess
  Delete "$0"
  Return
noAccess:
  MessageBox MB_ICONEXCLAMATION "当前账户无法写入此目录。请选择有写入权限的文件夹，例如个人用户目录。"
  Abort
FunctionEnd

Function progress
  StrCpy $0 $mui.InstFilesPage
  System::Call 'user32::CreateWindowExW(i 0,w "BUTTON",w "立即运行 NoteSlide",i 0x50010003,i 0,i 85,i 300,i 40,p r0,p 2022,p 0,p 0)p.r1'
  StrCpy $LaunchBox $1
  SendMessage $mui.InstFilesPage.Text ${WM_GETFONT} 0 0 $2
  SendMessage $LaunchBox ${WM_SETFONT} $2 1
  ${NSD_Check} $LaunchBox
  EnableWindow $LaunchBox 0
FunctionEnd

Function .onInstSuccess
  IfSilent done
  ${NSD_GetState} $LaunchBox $0
  ${If} $0 == 1
    !ifdef ISOLATED
      WriteRegDWORD HKCU "${APPKEY}" "WouldLaunch" 1
    !else
      Exec '"$INSTDIR\NoteSlide.exe"'
    !endif
  ${EndIf}
done:
FunctionEnd

!macro detachOne Extension Owner Code RestoreKey
  ReadRegStr $0 HKCU "${Extension}" ""
  ${If} $0 == "${Code}"
    ReadRegStr $1 HKCU "${APPKEY}" "${RestoreKey}"
    ${If} $1 == ""
      DeleteRegValue HKCU "${Extension}" ""
      DeleteRegKey /ifempty HKCU "${Extension}"
    ${Else}
      WriteRegStr HKCU "${Extension}" "" "$1"
    ${EndIf}
  ${EndIf}
  ReadRegStr $0 HKCU "${Owner}\shell\open\command" ""
  ${If} $0 == '"$INSTDIR\NoteSlide.exe" "%1"'
    DeleteRegKey HKCU "${Owner}"
  ${EndIf}
!macroend

!macro detach
  !insertmacro detachOne "${EXT}" "${CLASS}" "NoteSlide.Document" "PreviousProgID"
  !insertmacro detachOne "${TPLEXT}" "${TPLCLASS}" "NoteSlide.Template" "PreviousTemplateProgID"
  !insertmacro notifyShell
!macroend

!macro attachOne Extension Owner Code RestoreKey Caption Ico
  ; Preserve any previous per-user association, including across repairs.
  ReadRegStr $0 HKCU "${Extension}" ""
  ClearErrors
  ${If} $0 != "${Code}"
    WriteRegStr HKCU "${APPKEY}" "${RestoreKey}" "$0"
  ${EndIf}
  WriteRegStr HKCU "${Owner}" "" "${Caption}"
  WriteRegStr HKCU "${Owner}\DefaultIcon" "" '"$INSTDIR\${Ico}",0'
  WriteRegStr HKCU "${Owner}\shell" "" "open"
  WriteRegStr HKCU "${Owner}\shell\open\command" "" '"$INSTDIR\NoteSlide.exe" "%1"'
  WriteRegStr HKCU "${Extension}" "" "${Code}"
  IfErrors setupError
!macroend

Section "NoteSlide"
  ReadRegStr $0 HKCU "${APPKEY}" "InstallLocation"
  ${If} $0 != "$INSTDIR"
  ${AndIf} ${Silent}
  ${AndIf} ${FileExists} "$INSTDIR\*.*"
    MessageBox MB_ICONSTOP "安装目录已被占用。请检查 $INSTDIR。" /SD IDOK
    Abort
  ${EndIf}
  ${If} $0 != "$INSTDIR"
    ${If} $DesktopLink == 1
    ${AndIf} ${FileExists} "${DESK}\NoteSlide.lnk"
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
  CreateDirectory "${MENU}"
  ${If} $DesktopLink == 1
    CreateDirectory "${DESK}"
    CreateShortcut "${DESK}\NoteSlide.lnk" "$INSTDIR\NoteSlide.exe" "" "$INSTDIR\${APPICO}" 0
  ${ElseIf} $Previous != ""
    ${If} $HadShortcut == 1
      Delete "${DESK}\NoteSlide.lnk"
    ${EndIf}
  ${EndIf}
  WriteRegDWORD HKCU "${APPKEY}" "Shortcut" $DesktopLink
  CreateShortcut "${MENU}\NoteSlide.lnk" "$INSTDIR\NoteSlide.exe" "" "$INSTDIR\${APPICO}" 0

  WriteRegStr HKCU "${APPKEY}" "DisplayName" "NoteSlide"
  WriteRegStr HKCU "${APPKEY}" "DisplayVersion" "5.0.0"
  WriteRegStr HKCU "${APPKEY}" "Publisher" "NoteSlide"
  WriteRegStr HKCU "${APPKEY}" "DisplayIcon" "$INSTDIR\NoteSlide.exe,0"
  WriteRegStr HKCU "${APPKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${APPKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${APPKEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${APPKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${APPKEY}" "NoRepair" 1
  WriteRegDWORD HKCU "${APPKEY}" "EstimatedSize" @KIB@
  IfErrors setupError

  ${If} $Associate == 0
    ${If} $HadAssociation == 1
      !insertmacro detach
    ${EndIf}
    Goto success
  ${EndIf}
  !insertmacro attachOne "${EXT}" "${CLASS}" "NoteSlide.Document" "PreviousProgID" "NoteSlide 科研演示文稿" "${DOCICO}"
  !insertmacro attachOne "${TPLEXT}" "${TPLCLASS}" "NoteSlide.Template" "PreviousTemplateProgID" "NoteSlide 演示模板" "${TPLICO}"
  !insertmacro notifyShell
success:
  WriteRegDWORD HKCU "${APPKEY}" "Associate" $Associate
  WriteRegDWORD HKCU "${APPKEY}" "Command" $CommandEnabled
  ${If} $CommandEnabled == 1
    !insertmacro commandPath register
  ${ElseIf} $Previous != ""
    !insertmacro commandPath unregister
  ${EndIf}
  IfSilent done
  EnableWindow $LaunchBox 1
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
  ${If} ${FileExists} "$INSTDIR\NoteSlide.exe"
    !insertmacro commandPath unregister
  ${EndIf}
  ReadRegDWORD $1 HKCU "${APPKEY}" "Associate"
  ${If} $1 == 1
    !insertmacro detach
  ${EndIf}
  ReadRegDWORD $1 HKCU "${APPKEY}" "Shortcut"
  DeleteRegKey HKCU "${APPKEY}"
  ${If} $1 == 1
    Delete "${DESK}\NoteSlide.lnk"
  ${EndIf}
  Delete "${MENU}\NoteSlide.lnk"
  ; Only remove files from this exact build. Never recurse into user folders.
@REMOVE@
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
