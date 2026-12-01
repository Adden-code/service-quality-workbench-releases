import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {setLocale,t} from '../public/i18n.mjs';
const han=/[\u3400-\u9fff]/u;
const decode=value=>value.replace(/\\(?:u\{([a-f\d]+)\}|u([a-f\d]{4})|x([a-f\d]{2})|([nrtbfv0'"`\\]))/gi,(_,a,b,c,d)=>a||b||c?String.fromCodePoint(parseInt(a||b||c,16)):({n:'\n',r:'\r',t:'\t',b:'\b',f:'\f',v:'\v','0':'\0'}[d]??d));
function skipExpression(source,at){
 let depth=1;
 while(at<source.length){const c=source[at];if(c==='"'||c==="'"||c==='`'){at=readLiteral(source,at).end;continue;}if(c==='{')depth++;if(c==='}'&&!--depth)return at+1;at++;}
 return at;
}
function readLiteral(source,start){
 const quote=source[start];let at=start+1,text='',count=0;
 while(at<source.length){const c=source[at];if(c==='\\'){text+=source.slice(at,at+2);at+=2;continue;}if(c===quote)return{text:decode(text),end:at+1};
  if(quote==='`'&&c==='$'&&source[at+1]==='{'){text+=`{${count++}}`;at=skipExpression(source,at+2);continue;}
  text+=c;at++;
 }
 return{text:decode(text),end:at};
}
/** Inventory of directly declared error strings; dynamic/nonliteral call arguments are reported separately. */
export function collectErrorMessages(root=path.resolve('.')){
 const files=['server.mjs',...['public','server'].flatMap(dir=>fs.readdirSync(path.join(root,dir),{recursive:true}).filter(n=>n.endsWith('.mjs')).map(n=>path.join(dir,n)))],seen=new Map(),dynamic=[];
 for(const file of files){const source=fs.readFileSync(path.join(root,file),'utf8'),re=/(?:new\s+\w*Error|\b(?:fail|error|invalid|reject)|errors\.push)\s*\(\s*/g;
  for(const match of source.matchAll(re)){
   const start=match.index+match[0].length,location=`${file.replaceAll('\\','/')}:${source.slice(0,match.index).split('\n').length}`;
   if(!['"',"'",'`'].includes(source[start])){dynamic.push({location,argument:source.slice(start,start+140).split('\n')[0]});continue;}
   const literal=readLiteral(source,start);if(!han.test(literal.text))continue;
   if(!seen.has(literal.text))seen.set(literal.text,{source:literal.text,files:[]});seen.get(literal.text).files.push(location);
  }
 }
 return{rows:[...seen.values()],dynamic};
}
export function errorLocaleCoverage(root=path.resolve('.')){
 setLocale('en');const inventory=collectErrorMessages(root),rows=inventory.rows.map(row=>({...row,translated:t(row.source),covered:!han.test(t(row.source))}));
 const missing=rows.filter(row=>!row.covered);
 return{scope:'Direct Chinese literals/templates passed to Error constructors, fail/error/invalid/reject and errors.push in public/, server/ and server.mjs. Dynamic arguments are listed separately; this is not a runtime-reachability proof.',total:rows.length,covered:rows.length-missing.length,missing:missing.length,rows,dynamicArguments:inventory.dynamic};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const report=errorLocaleCoverage(),out=path.resolve(process.argv[2]||'outputs/service01131-20261201/review/error-coverage-after.json');fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(report,null,2));
 console.log(JSON.stringify({total:report.total,covered:report.covered,missing:report.missing,dynamicArguments:report.dynamicArguments.length,out}));
 if(report.missing){console.log(JSON.stringify(report.rows.filter(row=>!row.covered),null,2));process.exitCode=1;}
}
