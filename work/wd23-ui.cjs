// WD23 UI smoke test, native host only, no USB access. Run with Node 24.
// node work/wd23-ui.cjs [path/to/WDSKIN.DAT]
const fs=require('fs'),path=require('path'),cp=require('child_process'),z=require('zlib'),assert=require('assert/strict');
const pack=process.argv[2]&&path.resolve(process.argv[2]);
process.chdir(__dirname);
const out=path.resolve(pack?'wd23-screens-skin':'wd23-screens');
const tmp=path.resolve('wd23-ui-tmp');
for(const d of [out,tmp])fs.mkdirSync(d,{recursive:true});
const read=fn=>fs.readFileSync(fn,'utf8').replaceAll('\r','');
const base='wd23fw/firmware/tools/ui-render/';
const test=read(base+'main.rs').replaceAll('../../src/','wd23fw/firmware/src/')
 .replace(/^mod (host|scope_add|decode_ui|readme|manual|stock);/gm,(_,m)=>'#[path="'+base+m+'.rs"]mod '+m+';')
 .replace('fn main() {','fn unused_original_main() {')
 .replace('pub mod probe {','pub mod probe {pub fn begin_key(kind:u8,bg:u16,_:u32){begin(kind,bg)}')+
 '\n'+read('wd23-ui-test.rs');
fs.writeFileSync('wd23-ui-main.rs',test);
const rust=path.resolve(process.env.WAIFUMETER_TOOLROOT||'.','rust-local/bin');
const libs=path.resolve(process.env.WAIFUMETER_TOOLROOT||'.','rust-local/lib/rustlib/x86_64-pc-windows-gnu/bin');
const env={...process.env,TEMP:tmp,TMP:tmp,CARGO_PKG_VERSION:'0.4.1',Path:[rust,libs,process.env.Path].join(';')};
const options={env,stdio:'inherit',windowsHide:true,timeout:120000};
cp.execFileSync(path.join(rust,'rustc.exe'),['--edition','2021','--cfg','test','-C','opt-level=1','-A','warnings','wd23-ui-main.rs','-o','wd23-ui.exe'],options);
const from=Date.now()-20;
cp.execFileSync(path.resolve('wd23-ui.exe'),pack?[pack]:[],{...options,cwd:out});
process.chdir(out);
function num(x){const b=Buffer.alloc(4);b.writeUInt32BE(x);return b}
function chunk(tag,d){const b=Buffer.concat([Buffer.from(tag),d]);return Buffer.concat([num(d.length),b,num(z.crc32(b))])}
let count=0;
for(const file of fs.readdirSync('.').filter(f=>f.endsWith('.ppm')&&fs.statSync(f).mtimeMs>=from)){
 const data=fs.readFileSync(file),pixels=data.subarray(data.indexOf(10)+1);
 if(pixels.length!==480*320*3)throw Error(file);
 const lines=Buffer.concat(Array.from({length:320},(_,i)=>Buffer.concat([Buffer.from([0]),pixels.subarray(i*1440,i*1440+1440)])));
 fs.writeFileSync(file.replace('.ppm','.png'),Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([num(480),num(320),Buffer.from([8,2,0,0,0])])),chunk('IDAT',z.deflateSync(lines)),chunk('IEND',Buffer.alloc(0))]));
 count++;
}
console.log('WD23 frames',count,'in',out);
assert.equal(count,96);
for(const scene of ['home','dmm','dmm-symbols','dmm-temp','gen-Sine','gen-Square','gallery','other']){
 const files=['tw','cn','en'].map(k=>fs.readFileSync(k+'-'+scene+'.ppm'));
 const diff=new Set(files.map(f=>z.crc32(f)));
 assert.equal(diff.size,3,scene+' locale mismatch');console.log('PASS',scene,diff.size,'different locales');
}

for(const locale of ['tw','cn','en']){
 const bytes=['','-b','-c'].map(tag=>fs.readFileSync(locale+'-home'+tag+'.ppm').subarray(-(480*320*3)));
 assert.equal(new Set(bytes.map(b=>z.crc32(b))).size,3);
 for(let i=0;i<480*320;i++){
  if(i%480>=170&&i%480<270&&i/480<48)continue;
  const at=i*3;
  for(const b of bytes)assert.equal(b.readUIntBE(at,3),bytes[0].readUIntBE(at,3));
 }
}
console.log('PASS three distinct model badges in each locale, no other changed pixels');