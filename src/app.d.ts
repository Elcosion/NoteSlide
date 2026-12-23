// Browser globals provided by the two offline distributions.
declare const PptxGenJS:any;
declare const sample: {assets:Record<string,{filename:string,src:string}>, slides:any[], schemaVersion:number};
declare const fflate: {
  strToU8(text:string):Uint8Array;
  zipSync(files:Record<string,Uint8Array>,options:{level:number}):Uint8Array<ArrayBuffer>;
  unzipSync(bytes:Uint8Array,options:{filter:(entry:{name:string,originalSize:number})=>boolean}):Record<string,Uint8Array>;
};
declare const katex:{render(text:string,target:HTMLElement,options:object):void};
interface Uint8ArrayConstructor {fromBase64(s:string):Uint8Array<ArrayBuffer>}
interface Uint8Array {toBase64():string;toHex():string}
interface Window {noteSlideHost?:Record<string,(...args:any[])=>Promise<any>>}
interface ControlLookup {
  <K extends keyof ControlMap>(id:K):ControlMap[K];
  (id:string):HTMLElement;
}

interface ControlMap {
  laser: HTMLElement & {last:{x:number,y:number}|null};
  shortcuts:HTMLDialogElement;
  themeWheel: HTMLElement & {refresh():void};
  themeSlot: HTMLElement & {update(index:number):void};
  progressSlot: HTMLElement & {update(index:number):void};
  annoLabel: HTMLInputElement;
  annoColor: HTMLInputElement;
  annoDelete:HTMLButtonElement;
  annotate:HTMLButtonElement;
}
interface ControlMap {historyToast:HTMLElement & {timeout:ReturnType<typeof setTimeout>};overviewDelete:HTMLButtonElement;progressSettings:HTMLElement & {signature?:string}}
interface Element {
  closest(selector:'.slot'|'.card'): (HTMLElement & {nodeModel:BoundModel})|null;
  closest(selector:'.blockGrip'): (HTMLElement & {block:BoundModel})|null;
  closest(selector:'.docTab'): (HTMLElement & {session:object})|null;
  closest(selector:'.thumb'|'.overviewItem'|'.overflow'):HTMLElement|null;
  closest(selector:'[data-id]'):SVGElement|null;
}
interface ParentNode {
  querySelector(selector:'[aria-selected=true]'):HTMLButtonElement|null;
  querySelectorAll(selector:'[data-tool]'|'[data-stroke]'|'[data-ink]'|'[data-close]'):NodeListOf<HTMLButtonElement>;
  querySelectorAll(selector:'.slot'|'.sheet'|':popover-open'):NodeListOf<HTMLElement>;
}
interface BoundModel {tinted?:boolean; imageAssetId?:string; imageTransform?:{zoom:number};accent?:{slot:number;customColor?:string}}
