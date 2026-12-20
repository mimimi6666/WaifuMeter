'use strict';
// Host-only virtual FAT staging. Always a fresh, synthetic RAM disk.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),{createHash}=require('node:crypto');
const root=__dirname,dir=path.join(root,'wd28-stage-host');
fs.mkdirSync(dir,{recursive:true});
const read=f=>fs.readFileSync(path.join(root,f),'utf8').replaceAll('\r','');
const hash=b=>createHash('sha256').update(b).digest('hex');
const prior=process.argv[2]||'wd24';
if(!['wd21','wd23','wd24'].includes(prior))throw Error('Use wd21, wd23 or wd24');
const env={...process.env,TEMP:dir,TMP:dir,CARGO_PKG_VERSION:'0.4.1',Path:[path.join(process.env.WAIFUMETER_TOOLROOT||root,'rust-local/bin'),path.join(process.env.WAIFUMETER_TOOLROOT||root,'rust-local/lib/rustlib/x86_64-pc-windows-gnu/bin'),process.env.Path].join(';')};
let count=0;
function run(ver,kind,cases,payload){
 const exe=path.join(dir,kind+'.exe');
 let src=read(ver+'fw/firmware/tools/fatren-test/main.rs')
  .replaceAll('../../src/','../'+ver+'fw/firmware/src/')
  .replace('fn main() {','fn upstream_unused_main() {')
  .replace('let d = SPI.lock().unwrap();\n        let o = lba as usize * 4096;', 'if (5..9).contains(&lba)&&FAIL_ROOT.swap(false,std::sync::atomic::Ordering::SeqCst){return false}\n        let d = SPI.lock().unwrap();\n        let o = lba as usize * 4096;')
  .replace('d[o..o + 4096].copy_from_slice(&buf[..4096]);','if (5..9).contains(&lba){ if FAIL_WRITE.load(std::sync::atomic::Ordering::SeqCst){return false} if READ_ERROR.load(std::sync::atomic::Ordering::SeqCst){FAIL_ROOT.store(true,std::sync::atomic::Ordering::SeqCst)} }\n          d[o..o + 4096].copy_from_slice(&buf[..4096]);')
   +'\n'+read('wd18-stage-checks.rs').replaceAll('DM40WD17BIN','DM40'+prior.toUpperCase()+'BIN').replaceAll('DM40WD18BIN','DM40WD28BIN').replaceAll('wd18fw/',ver+'fw/');
 if(!src.includes('FAIL_ROOT.swap')||!src.includes('FAIL_WRITE.load'))throw new Error('injection mismatch');
 const args=['--edition','2021','--cfg','feature="vdisk"','--cfg',kind,'-A','warnings',kind+'.rs','-o',exe];
 fs.writeFileSync(path.join(dir,kind+'.rs'),src);
 const opts={cwd:dir,stdio:'inherit',env,windowsHide:true,timeout:120000};
 cp.execFileSync(path.join(process.env.WAIFUMETER_TOOLROOT||root,'rust-local/bin/rustc.exe'),args,opts);
 const digest=payload&&hash(fs.readFileSync(payload));
 console.log(kind+' received by '+ver+', input '+digest);
 for(const c of cases) { cp.execFileSync(exe,[c,...(payload?[payload]:[])],opts); count++ }
 if(payload&&hash(fs.readFileSync(payload))!==digest)throw Error('test input changed');
}
const common=['good','fragmented','wrong_size','bad_crc','last_bad','chain','incomplete','last_missing','blocked','park','eject','full','power_cut'];
for(const kind of ['fw','back']){
 const ver=kind==='fw'?'wd28':prior;
 count=0;
 const payload=path.join(root,kind==='fw'?'arm-check-wd28':'../downloads','DM40'+ver.toUpperCase()+'.BIN');
 run(kind==='fw'?prior:'wd28',kind,[...common.filter(s=>s!=='wrong_size'),'decline'],payload);
 console.log('PASS '+count+' virtual USB FAT transfer cases; simulated RAM disk, no MCU flash or boot.');
}
