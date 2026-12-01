import {readFile,writeFile,mkdir,readdir} from "node:fs/promises";
import vm from "node:vm";
const root=new URL(process.env.VELL_STUDIO_ROOT || "../",import.meta.url);
const output=new URL("./dist/server/",import.meta.url);
await mkdir(output,{recursive:true});
const files={"/index.html":await readFile(new URL("index.html",root),"utf8")};
for(const name of await readdir(new URL("studio/",root))){
  if(/\.(js|css)$/.test(name))files["/studio/"+name]=await readFile(new URL("studio/"+name,root),"utf8");
}
const textures={};
for(const name of await readdir(new URL("studio/assets/male/",root))){
  if(/^[a-z-]+\.webp$/.test(name)){
    const bytes=await readFile(new URL("studio/assets/male/"+name,root));
    textures["/studio/assets/male/"+name]=bytes.toString("base64");
  }
}
const refs=vm.runInNewContext(files["/studio/male.js"]+"\n"+files["/studio/characters.js"]+
  "\nObject.fromEntries([Characters.male,Characters.female].map(c=>[c.id,c.looks.map((l,i)=>Characters.url(c,i,1360))]))");
const parts=[];
for(const path of ["garments/edit.mjs","garments/preview.mjs","handler.mjs"]){
  let source=await readFile(new URL(path,import.meta.url),"utf8");
  source=source.replace(/^import .* from "\.\/garments\/.*";$/gm,"")
    .replace("/* studio-files */ {}",()=>JSON.stringify(files))
    .replace("/* studio-textures */ {}",()=>JSON.stringify(textures))
    .replace("/* studio-references */ {}",()=>JSON.stringify(refs));
  parts.push(source);
}
await writeFile(new URL("index.js",output),parts.join("\n"));
