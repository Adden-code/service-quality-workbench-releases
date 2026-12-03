import fs from 'node:fs/promises';
import path from 'node:path';
// Run on the staged payload, not its manifest: an omitted dependency is absent from both.
export async function assertRuntimeImports(root){
 const base=path.resolve(root),files=[];
 async function walk(dir){for(const e of await fs.readdir(dir,{withFileTypes:true})){const file=path.join(dir,e.name);if(e.isDirectory())await walk(file);else if(e.isFile()&&e.name.endsWith('.mjs'))files.push(file);}}
 await walk(base);
 for(const file of files){const source=await fs.readFile(file,'utf8');for(const match of source.matchAll(/(?:from\s*|import\s*\(\s*|import\s*)['"](\.[^'"]+)['"]/g)){
  const target=path.resolve(path.dirname(file),match[1].split(/[?#]/)[0]);
  if(!target.startsWith(base+path.sep)||!await fs.stat(target).then(s=>s.isFile(),()=>false))throw new Error(`Runtime import missing: ${path.relative(base,file)} -> ${match[1]}`);
 }}
 return {status:'passed',modules:files.length};
}
