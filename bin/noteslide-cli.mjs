#!/usr/bin/env node
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
const exe=process.env.NOTESLIDE_EXE||fileURLToPath(new URL('../release/NoteSlide-win32-x64-5.1.0/NoteSlide.exe',import.meta.url));
const proc=spawn(exe,['--cli',...process.argv.slice(2)],{stdio:['inherit','pipe','inherit'],windowsHide:true});
proc.stdout.pipe(process.stdout);
// A detached Windows GUI may inherit a pipe handle. The CLI writes exactly
// one newline-terminated JSON document, so EOF from the GUI is unnecessary.
let line='';
proc.stdout.on('data',bytes=>{
  line+=bytes.toString('latin1');
  if(!process.argv.includes('--daemon')&&line.trimStart().includes('\n'))proc.stdout.destroy();
});
proc.on('error',e=>{console.log(JSON.stringify({ok:false,error:e.message}));process.exitCode=1});
proc.on('exit',code=>{process.exitCode=code??1});
