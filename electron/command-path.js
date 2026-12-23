'use strict';
const {execFile}=require('node:child_process');
const {createHash}=require('node:crypto');
const path=require('node:path').win32;
const fs=require('node:fs');
const {stableBin,ensureLauncher}=require('./launcher');

function canonical(value){
  return path.normalize(value.trim().replace(/^"(.*)"$/,'$1')).replace(/\\+$/,'').toLowerCase();
}
// Preserve empty path items, spelling, value type and unexpanded environment variables.
// An ownership marker distinguishes a missing value from an originally empty Path.
function planPath(before,bin,action,env=process.env){
  const {raw,kind,owned}=before;
  if(!['String','ExpandString','missing'].includes(kind))throw Error('用户 PATH 类型异常，未修改');
  const entries=raw.split(';'),key=canonical(bin);
  const registered=entries.some(item=>canonical(kind==='ExpandString'?
    item.replace(/%([^%]+)%/g,(token,k)=>env[k]??token):item)===key);
  if(action==='register'&&!registered){
    if(/[;%"\r\n]/.test(bin))throw Error('安装路径包含特殊字符，无法安全添加到 PATH');
    const next=raw?bin+';'+raw:bin;
    if(next.length>=32767)throw Error('用户 PATH 已达长度限制，未修改');
    return {registered:true,after:{raw:next,kind:kind==='missing'?'ExpandString':kind,owned:owned||kind}};
  }
  if(action==='unregister'&&owned){
    const index=entries.findIndex(item=>canonical(item)===key);
    if(index!==-1)entries.splice(index,1);
    return {registered:false,after:{raw:entries.join(';'),kind:!entries.length&&owned==='missing'?'missing':kind,owned:''}};
  }
  return {registered,after:null};
}

// PowerShell consumes JSON through stdin. No user paths are interpreted as commands.
// Recheck the old value immediately before writing to avoid overwriting concurrent edits.
const script=String.raw`
$ErrorActionPreference='Stop'
[Console]::InputEncoding=[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false)
$q=[Console]::In.ReadToEnd() | ConvertFrom-Json
$cu=[Microsoft.Win32.Registry]::CurrentUser
$cmd='Software\NoteSlide\Commands'
$marks=$cu.OpenSubKey($cmd)
$envKey=$cu.OpenSubKey('Environment')
$owned=''
if ($marks) { $owned=[string]$marks.GetValue($q.id,''); $marks.Close() }
$raw=$null
$kind='missing'
if ($envKey) {
  $raw=$envKey.GetValue('Path',$null,[Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
  if ($null -ne $raw) { $kind=[string]$envKey.GetValueKind('Path') }
  $envKey.Close()
}
if (!$q.after) {
  [Console]::Write((@{raw=[string]$raw; kind=$kind; owned=$owned} | ConvertTo-Json -Compress))
  exit 0
}
if ([string]$raw -cne $q.before.raw -or $kind -cne $q.before.kind -or $owned -cne $q.before.owned) { throw 'Path changed' }
Add-Type -Namespace NoteSlide -Name Env -MemberDefinition '[System.Runtime.InteropServices.DllImport("user32.dll", CharSet=System.Runtime.InteropServices.CharSet.Unicode)] public static extern System.IntPtr SendMessageTimeout(System.IntPtr h, uint msg, System.IntPtr w, string p, uint flags, uint ms, out System.IntPtr result);'
$marks=$cu.CreateSubKey($cmd)
$envKey=$cu.CreateSubKey('Environment')
if ($q.after.owned) { $marks.SetValue($q.id,$q.after.owned) }
try {
  if ($q.after.kind -eq 'missing') { $envKey.DeleteValue('Path',$false) }
  else { $envKey.SetValue('Path',$q.after.raw,[Microsoft.Win32.RegistryValueKind]$q.after.kind) }
} catch {
  if (!$owned) { $marks.DeleteValue($q.id,$false) }
  throw
}
if (!$q.after.owned) { $marks.DeleteValue($q.id,$false) }
$envKey.Close()
$marks.Close()
$result=[IntPtr]::Zero
[void][NoteSlide.Env]::SendMessageTimeout([IntPtr]65535,26,[IntPtr]::Zero,'Environment',2,500,[ref]$result)
`;
function registry(query){
  return new Promise((resolve,reject)=>{
    const shell=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
    const child=execFile(shell,['-NoLogo','-NoProfile','-NonInteractive','-Command',script],
      {windowsHide:true,timeout:20000,encoding:'utf8'},(error,stdout)=>{
        if(error)return reject(Error('无法访问用户 PATH，请检查 Windows PowerShell 和账户权限'));
        try{resolve(query.after?null:JSON.parse(stdout))}catch{reject(Error('读取用户 PATH 失败'))}
      });
    child.stdin?.on('error',reject).end(JSON.stringify(query));
  });
}
async function commandPath(exe,action='status'){
  const bin=action==='register'?ensureLauncher(exe):stableBin();
  if(action==='unregister'){
    const cmd=path.join(bin,'noteslide.cmd');
    if(fs.existsSync(cmd)&&!fs.readFileSync(cmd,'utf8').includes('"'+exe.replaceAll('%',()=>'%%')+'" --cli'))return false;
  }
  if(process.platform!=='win32'||(action!=='unregister'&&!fs.existsSync(path.join(bin,'noteslide.cmd')))){
    if(action==='register')throw Error('请使用含 bin\\noteslide.cmd 的 Windows 正式版');
    return false;
  }
  const id=createHash('sha256').update(canonical(bin)).digest('hex');
  const before=await registry({id});
  const {registered,after}=planPath(before,bin,action);
  if(after)await registry({id,before,after});
  return registered;
}
module.exports={commandPath,planPath};
