const fs = require('node:fs');
const zlib = require('node:zlib');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
const { createHash } = require('node:crypto');
const engine = fs.readFileSync('dist/engine.js', 'utf8');
const { mix, files, W, H } = vm.runInNewContext(engine + '\n;({mix,files,W,H})', {Uint8ClampedArray});
const bin = name => zlib.gunzipSync(fs.readFileSync('dist/' + name + '.bin'));
const base = Object.fromEntries(files.map(name => [name, bin(name)]));
const cases = [];
const durations = [];
const hashes = [];
for (let shirt = 0; shirt < 4; shirt++) {
  const rgba = fs.readFileSync('layer-' + shirt + '.rgba');
  const hide = bin(shirt + '/occ');
  for (const lower of ['', 'newlower', 'blindlower']) {
    const input = {...base, 'Ideal.png':rgba, 'teeOcc.png':hide};
    if (lower) {
      input['auto.png'] = bin(lower + '/layer');
      input['autoOcc.png'] = bin(lower + '/occlusion');
    }
    const baseline = mix({...input, 'Ideal.png':bin(shirt+'/cloth')},1);
    const result = mix(input,1);
    for(let i=0;i<W*H;i++) {
      if(i>=390*W && !base['front.png'][i]) continue;
      for(let c=0;c<4;c++) if(result[4*i+c]!==baseline[4*i+c])throw Error('protected region changed');
    }
    fs.writeFileSync('case-'+cases.length+'.rgba',result);
    hashes.push(createHash('sha256').update(result).digest('hex'));
    cases.push(input);
  }
}
for(let n=0;n<504;n++) {
  const i=n*7%12;
  const start=performance.now();
  const output=mix(cases[i],1);
  durations.push(performance.now()-start);
  if(createHash('sha256').update(output).digest('hex')!==hashes[i])throw Error('replay mismatch');
}
durations.sort((a,b)=>a-b);
console.log(JSON.stringify({cases:cases.length,switches:durations.length,p95_ms:durations[478],median_ms:durations[251],protected_rgba_differences:0,scope:'Node local CPU, cached inputs, mix only'}));
