// One isolated renderer per stdio client. Never share a document across clients.
import {createInterface} from 'node:readline';
import fs from 'node:fs';
import {app} from 'electron';
import cli from './cli.js';

const input=fs.createReadStream('',{fd:0,autoClose:false});
const lines=createInterface({input,crlfDelay:Infinity});
let idle;
function arm(){
  idle=setTimeout(()=>app.exit(0),300000);
}
arm();
const session={};
for await(const line of lines){
  clearTimeout(idle);
  const reply={jsonrpc:'2.0',id:null};
  const timeout=setTimeout(()=>app.exit(1),180000);
  try{
    const {id,method,params}=JSON.parse(line);
    reply.id=id;
    if(method!=='execute'||!Array.isArray(params.argv)||!params.argv.every(v=>typeof v==='string'))throw Error('Expected execute {argv,stdin?}');
    reply.result=await cli.execute(params.argv,Buffer.from(params.stdin??'','utf8'),session);
  }catch(error){
    reply.error={code:-32000,message:error.message,data:cli.failure(error)};
  }
  clearTimeout(timeout);
  await new Promise(done=>process.stdout.write(JSON.stringify(reply)+'\n',done));
  arm();
}
app.exit(0);
