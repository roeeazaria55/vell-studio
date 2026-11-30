import {readFile,writeFile,mkdir} from "node:fs/promises";
const output = new URL("./dist/server/",import.meta.url);
await mkdir(output,{recursive:true});
const parts = [];
for(const path of ["garments/edit.mjs","garments/preview.mjs","handler.mjs"]){
  const source = await readFile(new URL(path,import.meta.url),"utf8");
  parts.push(source.replace(/^import .* from "\.\/garments\/.*";$/gm,""));
}
await writeFile(new URL("index.js",output),parts.join("\n"));
