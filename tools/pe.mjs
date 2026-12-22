import fs from 'node:fs';
import {NtExecutable,NtExecutableResource,VersionInfo,IconGroupEntry,IconFile} from '../resources/packaging/resedit.mjs';

export function brand(exe,original,ico){
  const pe=NtExecutable.from(original,{ignoreCert:true});
  const resources=NtExecutableResource.from(pe);
  // Drop every previous language and ID, including unreferenced icon data.
  resources.entries=resources.entries.filter(e=>![3,14,16].includes(e.type));
  const icons=IconFile.from(fs.readFileSync(ico)).icons.map(i=>i.data);
  const lang=1033;
  IconGroupEntry.replaceIconsForResource(resources.entries,1,lang,icons);
  const version=JSON.parse(fs.readFileSync('electron/package.json','utf8')).version;
  const info=VersionInfo.create(lang,{fileType:1,fileOS:0x40004,fileFlagsMask:63},[]);
  info.setFileVersion(version+'.0',lang);
  info.setProductVersion(version,lang);
  info.setStringValues({lang,codepage:1200},{
    FileDescription:'NoteSlide 科研演示编辑器',ProductName:'NoteSlide',ProductVersion:version,
    InternalName:'NoteSlide',OriginalFilename:'NoteSlide.exe',CompanyName:'NoteSlide'
  });
  info.outputToResourceEntries(resources.entries);
  resources.outputResource(pe);
  fs.writeFileSync(exe+'.stage',Buffer.from(pe.generate()));
  fs.renameSync(exe+'.stage',exe);
}
