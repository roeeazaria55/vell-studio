import {access,readFile,writeFile,mkdir,readdir} from "node:fs/promises";
const packaged=await access(new URL("./index.html",import.meta.url)).then(()=>true,()=>false);
const root=new URL(process.env.VELL_STUDIO_ROOT || (packaged?"./":"../"),import.meta.url);
const output=new URL("./dist/server/",import.meta.url);
await mkdir(output,{recursive:true});
const files={"/index.html":await readFile(new URL("index.html",root),"utf8")};
for(const name of await readdir(new URL("studio/",root))){
  if(/\.(js|css)$/.test(name))files["/studio/"+name]=await readFile(new URL("studio/"+name,root),"utf8");
}
files["/quality-lab.html"]=await readFile(new URL("quality-lab.html",root),"utf8");
const textures={};
for(const name of await readdir(new URL("studio/assets/male/",root))){
  if(/^[a-z-]+\.webp$/.test(name)){
    const bytes=await readFile(new URL("studio/assets/male/"+name,root));
    textures["/studio/assets/male/"+name]=bytes.toString("base64");
  }
}
for(const name of ["maccabi","france"]){
  const path="/studio/assets/contract/"+name+".png";
  textures[path]=(await readFile(new URL(path.slice(1),root))).toString("base64");
}
const femaleMaster='/studio/assets/masters/VELL_Female_Body_Master_v1.png';
textures[femaleMaster]=(await readFile(new URL(femaleMaster.slice(1),root))).toString('base64');
const parts=[];
for(const path of ["garments/wardrobe.mjs","garments/edit.mjs","garments/preview.mjs","handler.mjs"]){
  let source=await readFile(new URL(path,import.meta.url),"utf8");
  source=source.replace(/^import .* from "\.\/garments\/.*";$/gm,"")
    .replace("/* studio-files */ {}",()=>JSON.stringify(files))
    .replace("/* studio-textures */ {}",()=>JSON.stringify(textures));
  parts.push(source);
}
await writeFile(new URL("index.js",output),parts.join("\n"));
