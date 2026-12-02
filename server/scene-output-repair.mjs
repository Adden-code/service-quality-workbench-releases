import {parseModelJson} from '../public/model-output-values.mjs';

// This boundary is deliberately limited to classification output. Never repair
// source text, free-form values, semantic unknown keys or malformed JSON grammar.
const MAX_SOURCE_LENGTH=1_000_000,MAX_DEPTH=24,MAX_TOKENS=20_000;
// Gateway decorations may be any punctuation or symbol, not just quotes/dots.
// Never strip letters, digits, whitespace or controls, or guess an erased name.
const KEY_DECORATION=/^[\p{P}\p{S}]{0,4}([A-Za-z][A-Za-z0-9]*)[\p{P}\p{S}]{0,4}$/u;
const JUNK_KEY=/^[\p{P}\p{S} ]*[\p{P}\p{S}][\p{P}\p{S} ]*$/u;
const unsafeKeys=new Set(['__proto__','prototype','constructor']);
const enumShells=[['.','.'],['"','"'],["'","'"],['`','`'],['\u201c','\u201d'],['\u2018','\u2019']];
const reject=(reasonCode,path='$')=>{const diagnostic={layer:'scene-classification-wire',path,reasonCode};throw Object.assign(new Error('辅助分类JSON结构无效，须重新输出完整分类对象。'),{code:'INVALID_OUTPUT',diagnostic,traceOutput:{diagnostic}});};
const childPath=(path,key)=>`${path}[${JSON.stringify(key)}]`;

// Inspect raw key tokens before JSON.parse can discard duplicate properties.
// The scanner tracks source locations; JSON.parse remains the grammar authority.
function inspectSource(content){
 if(typeof content!=='string'||content.length>MAX_SOURCE_LENGTH)reject('output_size');
 const trimmed=content.trim(),fence=trimmed.match(/^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/i);
 const source=fence?fence[1]:trimmed,sourceOffset=content.indexOf(source);
 let cursor=0,tokens=0;
 const whitespace=()=>{while(/[ \t\r\n]/.test(source[cursor]||'!'))cursor++;};
 const string=()=>{
  const start=cursor++;let escaped=false;
  for(;cursor<source.length;cursor++){
   const c=source[cursor];if(escaped){escaped=false;continue;}if(c==='\\'){escaped=true;continue;}
   if(c==='"'){cursor++;const raw=source.slice(start,cursor);let value;try{value=JSON.parse(raw);}catch{reject('invalid_json');}return{value,raw,start:start+sourceOffset,end:cursor+sourceOffset};}
  }
  reject('invalid_json');
 };
 const visit=(depth,path)=>{
  if(depth>MAX_DEPTH)reject('output_depth',path);if(++tokens>MAX_TOKENS)reject('output_complexity',path);whitespace();
  if(source[cursor]==='{'){
   cursor++;whitespace();const entries=[],seen=new Set();if(source[cursor]==='}'){cursor++;return{kind:'object',entries};}
   while(cursor<source.length){
    if(source[cursor]!=='"')reject('invalid_json',path);const token=string(),key=token.value,at=childPath(path,key);
    if(seen.has(key))reject('duplicate_key',at);seen.add(key);if(unsafeKeys.has(key))reject('unsafe_key',at);
    whitespace();if(source[cursor++]!==':')reject('invalid_json',at);
    const node=visit(depth+1,at);entries.push({key,token,node});whitespace();
    if(source[cursor]==='}'){cursor++;return{kind:'object',entries};}if(source[cursor++]!==',')reject('invalid_json',path);whitespace();
   }
   reject('invalid_json',path);
  }
  if(source[cursor]==='['){
   cursor++;whitespace();const items=[];if(source[cursor]===']'){cursor++;return{kind:'array',items};}
   while(cursor<source.length){items.push(visit(depth+1,`${path}[${items.length}]`));whitespace();if(source[cursor]===']'){cursor++;return{kind:'array',items};}if(source[cursor++]!==',')reject('invalid_json',path);whitespace();}
   reject('invalid_json',path);
  }
  if(source[cursor]==='"'){string();return{kind:'scalar'};}
  const start=cursor;while(cursor<source.length&&!/[\s,}\]]/.test(source[cursor]))cursor++;if(start===cursor)reject('invalid_json',path);
  return{kind:'scalar'};
 };
 const tree=visit(0,'$');whitespace();if(cursor!==source.length)reject('invalid_json');
 let body;try{body=parseModelJson(content);}catch{reject('invalid_json');}
 return{body,tree};
}

export function parseClassificationWire(content){
 const {body,tree}=inspectSource(content),changes=[],shapeIssues=[];
 const repairObject=(value,node,required,path)=>{
  if(node.kind!=='object')return;
  const mapped=new Map(),renames=[],junk=[];
  for(const entry of node.entries){
   let key=entry.key;
   if(!required.includes(key)){
    const candidate=key.match(KEY_DECORATION)?.[1];
    if(!candidate||!required.includes(candidate)||candidate===key){if(JUNK_KEY.test(key))junk.push(entry);else shapeIssues.push(['unidentified_key',childPath(path,key)]);continue;}
    key=candidate;
   }
   if(mapped.has(key))reject('alias_collision',childPath(path,key));mapped.set(key,entry);
   if(key!==entry.key)renames.push({entry,key});
  }
  // Do not infer absent keys from a value, member position, or remaining slots.
  if(required.some(key=>!mapped.has(key)))shapeIssues.push(['missing_required_key',path]);
  // A punctuation-only member is discardable only alongside every real member.
  // Never infer a destroyed required name from the junk member's value.
  if(required.every(key=>mapped.has(key)))for(const entry of junk){
   const originalValue=structuredClone(value[entry.key]);delete value[entry.key];
   changes.push({field:entry.key,path:childPath(path,entry.key),original:{key:entry.key,value:originalValue},originalKey:entry.key,originalValue,normalized:null,action:'remove',method:'punctuation-only-extra-key',reasonCode:'punctuation-only-extra-key',source:{start:entry.token.start,end:entry.token.end,token:entry.token.raw}});
  }
  for(const {entry,key}of renames){
   value[key]=value[entry.key];delete value[entry.key];
   changes.push({field:path==='$'?key:`${path.slice(2)}.${key}`,path:childPath(path,key),sourcePath:childPath(path,entry.key),original:entry.key,repaired:key,normalized:key,method:'schema-key-decoration',reasonCode:'schema-key-decoration',source:{start:entry.token.start,end:entry.token.end,token:entry.token.raw}});
  }
  return mapped;
 };
 const repairEnum=(value,key,allowed,path)=>{
  const original=value?.[key];if(typeof original!=='string'||allowed.includes(original)||original.length>80)return;
  let repaired=original;
  for(let i=0;i<4;i++){
   const shell=enumShells.find(([a,b])=>repaired.length>a.length+b.length&&repaired.startsWith(a)&&repaired.endsWith(b));
   if(!shell)return;repaired=repaired.slice(shell[0].length,-shell[1].length);
   if(allowed.includes(repaired)){value[key]=repaired;changes.push({field:path.slice(2),path,original,repaired,normalized:repaired,method:'schema-enum-paired-shell',reasonCode:'schema-enum-paired-shell'});return;}
  }
 };
 try{
  const root=repairObject(body,tree,['status','value','confidence','reason','evidence'],'$');
  if(root){
   if(root.has('value'))repairObject(body.value,root.get('value').node,['polarity','vocKind'],'$.value');
   const evidence=root.get('evidence')?.node;
   if(evidence?.kind==='array')for(const [index,node]of evidence.items.entries())repairObject(body.evidence[index],node,['blockId','quote','start','end'],`$.evidence[${index}]`);
   repairEnum(body,'status',['completed','uncertain'],'$.status');
   repairEnum(body.value,'polarity',['positive','negative','invalid'],'$.value.polarity');
   repairEnum(body.value,'vocKind',['substantive','strong-negative','none'],'$.value.vocKind');
  }
  // Existing confidence/locator recovery remains unchanged for ordinary output.
  // A structural repair requires a complete, unambiguous schema-shaped object.
  if(changes.length&&shapeIssues.length)reject(...shapeIssues[0]);
 }catch(error){if(changes.length)error.traceOutput={...error.traceOutput,coercion:{version:1,scope:'ecommerceClassification',requiresHumanReview:true,changes:structuredClone(changes)}};throw error;}
 return{body,changes};
}

// Optional field references carry no source content. Drop only unknown strings;
// malformed containers, nonstrings and duplicates remain validation failures.
export function repairFieldEvidence(value,knownKeys,path){
 if(!Array.isArray(value)||value.some(key=>typeof key!=='string')||new Set(value).size!==value.length)return null;
 const fieldEvidence=[],changes=[];
 for(const [index,key]of value.entries()){
  if(knownKeys.has(key))fieldEvidence.push(key);
  else changes.push({field:'fieldEvidence',path:`${path}[${index}]`,original:key,originalKey:key,normalized:null,action:'remove',method:'unknown-context-field-removed',reasonCode:'unknown_context_field'});
 }
 return{fieldEvidence,changes};
}
