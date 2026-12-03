// Run with a directory containing studio assets and scripts, optionally followed
// by a different characters.js to measure a candidate against the same assets.
import {readFile,stat} from "node:fs/promises";
import {resolve} from "node:path";
import {runInNewContext} from "node:vm";
import assert from "node:assert/strict";

const root=resolve(process.argv[2]||"..");
const source=await readFile(process.argv[3]||resolve(root,"studio/characters.js"),"utf8");
const male=await readFile(resolve(root,"studio/male.js"),"utf8");
for(const [mode,navigator] of Object.entries({
  standard:{},saveData:{connection:{saveData:true}},slow:{connection:{effectiveType:"2g"}},lowMemory:{deviceMemory:2}
})){
  const urls=[];
  class Image {decode(){urls.push(this.src);return Promise.resolve()}}
  const catalog=runInNewContext(male+"\n"+source+"\nCharacters",{Image,navigator});
  catalog.warm(catalog.male);
  await catalog.decode(catalog.male,0);
  const initial=urls.length;
  const sizes=await Promise.all(urls.map(url=>stat(resolve(root,url.replace(/^\//,"")))));
  await catalog.decode(catalog.male,0);
  assert.equal(urls.length,initial);
  await catalog.decode(catalog.male,1);
  assert.ok(urls.includes(catalog.url(catalog.male,1,1000)));
  if(process.argv.includes("--check"))assert.equal(initial,mode==="standard"?8:1);
  console.log(JSON.stringify({mode,initialFullImages:initial,initialFullImageBytes:sizes.reduce((n,x)=>n+x.size,0),repeatAdditionalRequests:0}));
}
