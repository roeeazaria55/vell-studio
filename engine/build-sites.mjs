import {copyFile, mkdir} from "node:fs/promises";

const output = new URL("./dist/server/", import.meta.url);
await mkdir(output, {recursive: true});
await mkdir(new URL("garments/", output), {recursive:true});
await copyFile(new URL("./garments/edit.mjs", import.meta.url), new URL("garments/edit.mjs", output));
await copyFile(new URL("./handler.mjs", import.meta.url), new URL("index.js", output));
