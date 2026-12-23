'use strict';
const {execFile}=require('node:child_process');
const path=require('node:path'),fs=require('node:fs');

// The renderer can request a check or a confirmed repair. All keys, values
// and the executable path are chosen by the main process.
function records(exe,launcher=exe){
  return [['.noteslide','NoteSlide.Document','NoteSlide 科研演示文稿','doc','PreviousProgID'],
    ['.nstpl','NoteSlide.Template','NoteSlide 演示模板','tpl','PreviousTemplateProgID']]
    .map(([ext,id,title,icon,previous])=>({ext,id,title,previous,command:'"'+launcher+'" "%1"',
      icon:'"'+path.join(path.dirname(exe),'resources','app','assets',icon+'.ico')+'",0'}));
}
const script=String.raw`
$ErrorActionPreference='Stop'
[Console]::InputEncoding=[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false)
$q=[Console]::In.ReadToEnd() | ConvertFrom-Json
$cu=[Microsoft.Win32.Registry]::CurrentUser
$install='Software\Microsoft\Windows\CurrentVersion\Uninstall\NoteSlide'
function ReadValue($path,$key=''){
  $k=$cu.OpenSubKey($path)
  if($k){try{return [string]$k.GetValue($key,'')}finally{$k.Close()}}
  return ''
}
function WriteValue($path,$key,$value){
  $k=$cu.CreateSubKey($path)
  try{$k.SetValue($key,$value)}finally{$k.Close()}
}
$owned=(ReadValue $install 'InstallLocation') -eq $q.dir
$ready=$true
$override=$false
foreach($r in $q.records){
  $ext='Software\Classes\'+$r.ext
  $owner='Software\Classes\'+$r.id
  $choice=ReadValue ('Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\'+$r.ext+'\UserChoice') 'ProgId'
  if($choice -and $choice -ne $r.id){$override=$true}
  if($q.repair){
    $old=ReadValue $ext
    if($owned -and $old -ne $r.id){WriteValue $install $r.previous $old}
    WriteValue $owner '' $r.title
    WriteValue ($owner+'\DefaultIcon') '' $r.icon
    WriteValue ($owner+'\shell') '' 'open'
    WriteValue ($owner+'\shell\open\command') '' $r.command
    WriteValue $ext '' $r.id
  }
  $verb=ReadValue ($owner+'\shell')
  if((ReadValue $ext) -ne $r.id -or (ReadValue ($owner+'\shell\open\command')) -ne $r.command -or ($verb -and $verb -ne 'open')){$ready=$false}
}
if($q.repair){
  if($owned){WriteValue $install 'Associate' 1}
  Add-Type -Namespace NoteSlide -Name Files -MemberDefinition '[System.Runtime.InteropServices.DllImport("shell32.dll")] public static extern void SHChangeNotify(int e,int f,System.IntPtr a,System.IntPtr b);'
  [NoteSlide.Files]::SHChangeNotify(0x08000000,0,[IntPtr]::Zero,[IntPtr]::Zero)
}
[Console]::Write((@{ready=$ready;override=$override}|ConvertTo-Json -Compress))
`;
function registry(query){
  const ps=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  return new Promise((resolve,reject)=>{
    const child=execFile(ps,['-NoLogo','-NoProfile','-NonInteractive','-Command',script],
      {windowsHide:true,timeout:12000,encoding:'utf8'},(err,stdout)=>{
        if(err)return reject(err);
        try{resolve(JSON.parse(stdout))}catch(e){reject(e)}
      });
    child.stdin?.on('error',reject).end(JSON.stringify(query));
  });
}
function bindAssociations({app,dialog,handle,shell},access=registry){
  handle('associations',async({win},repair)=>{
    if(!app.isPackaged||app.commandLine.hasSwitch('user-data-dir'))return {isolated:true};
    const exe=app.getPath('exe'),outer=process.env.NOTESLIDE_PORTABLE_EXE;
    const launcher=outer&&path.isAbsolute(outer)&&/\.exe$/i.test(outer)&&fs.existsSync(outer)&&
      exe.toLowerCase().includes('\\noteslide-portable\\')?outer:exe;
    const query={dir:path.dirname(exe),records:records(exe,launcher)};
    const state=await access(query);
    if(repair!==true)return state;
    if(state.ready&&state.override)await shell.openExternal('ms-settings:defaultapps');
    if(state.ready)return state;
    const {response}=await dialog.showMessageBox(win,{type:'question',title:'修复文件关联',
      message:'将当前用户的 .noteslide 和 .nstpl 打开命令指向此程序？',
      detail:launcher+'\n不会覆盖 Windows 单独指定的默认应用。',buttons:['取消','修复关联'],defaultId:0,cancelId:0});
    return response===1?access({...query,repair:true}):state;
  });
}
module.exports={bindAssociations,records};
