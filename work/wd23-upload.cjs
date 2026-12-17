'use strict';
// Host regression: WD23 virtual PC-can-edit disk backed only by RAM.
// node work/wd23-upload.cjs [lang|asset|skin]
const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
const {createHash} = require('node:crypto');
const dir = path.join(__dirname, 'wd23-upload-host');
const fw = path.join(__dirname, 'wd23fw/firmware');
const rust = path.join(process.env.WAIFUMETER_TOOLROOT||__dirname, 'rust-local');
const read = name => fs.readFileSync(name, 'utf8').replaceAll('\r', '');
fs.mkdirSync(dir, {recursive:true});
const env = {...process.env, TEMP:dir, TMP:dir, CARGO_PKG_VERSION:'0.4.1',
  Path:[path.join(rust,'bin'),path.join(rust,'lib/rustlib/x86_64-pc-windows-gnu/bin'),process.env.Path].join(';')};
const opts = {cwd:dir, env, windowsHide:true, stdio:'inherit', timeout:120000};

function edit(s, from, to) {
  if (!s.includes(from)) throw Error('Simulator fixture changed at ' + from);
  return s.replace(from,to);
}
let host = read(path.join(fw,'tools/fatren-test/main.rs')).replaceAll('../../src/','../wd23fw/firmware/src/');
// Use the actual incoming-file code and language preferences. Un-gate only
// the target notification while retaining the host's simulated block device.
const source=read(path.join(fw,'src/upload.rs'));
const gate='#[cfg(target_os = "none")]\n        if language<3 { crate::ui::zh::choose(language as u8); }';
const instrumented=edit(source,gate,gate.slice(gate.indexOf('if language')))
  .replaceAll('#[path = "', '#[path = "../wd23fw/firmware/src/');
fs.writeFileSync(path.join(dir,'upload-probe.rs'),instrumented);
host=edit(host,'../wd23fw/firmware/src/upload.rs','upload-probe.rs');
const zh=read(path.join(fw,'src/zh.rs'));
const state=zh.slice(zh.indexOf('use core::sync::atomic::'),zh.indexOf('#[inline(never)]'));
if(!state.includes('pub fn choose(')||!state.includes('pub fn current('))throw Error('language fixture');
host+='\nmod ui {pub mod zh {\n'+state+'\n}}\n';
host = edit(host, 'fn main() {', 'fn upstream_unused_main() {');
host = edit(host, 'let d = SPI.lock().unwrap();\n        let o = lba as usize * 4096;',
  'if (5..9).contains(&lba) && FAIL_ROOT.swap(false,SeqCst) {return false}\n        $&');
host = edit(host, 'd[o..o + 4096].copy_from_slice(&buf[..4096]);',
  'if (5..9).contains(&lba) {if FAIL_WRITE.load(SeqCst){return false} if READ_ERROR.load(SeqCst){FAIL_ROOT.store(true,SeqCst)}}\n        $&');
let checks = read(path.join(__dirname,'wd18-stage-checks.rs')).replaceAll('wd18fw/', 'wd23fw/');
checks = edit(checks, 'if case=="zero_tail"', `
    let lg=env::var("WD23_LG_CASE").unwrap_or_default();
    let requested=match lg.as_str(){
        "TW"=>[76,71,1],"CN"=>[76,71,2],"EN"=>[76,71,3],
        "low"=>[76,71,0],"high"=>[76,71,4],"max"=>[76,71,255],
        "badL"=>[75,71,1],"badG"=>[76,72,3],"none"=>[0,0,0],
        ""=>[0,0,0],_=>panic!("unknown WD23 LG case"),
    };
    let initial=if lg=="EN"{1}else{2};
    ui::zh::choose(initial);
    if !lg.is_empty(){
        assert!(cfg!(skin));
        payload[439..442].copy_from_slice(&requested);
        crc_skin(&mut payload);
    }
    if case=="zero_tail"`);
checks = edit(checks, 'if case=="corrupt_old"{prev[128*40]^=1}',`
        let lg=env::var("WD23_LG_CASE").unwrap_or_default();
        if !lg.is_empty() && case!="duplicate"{
            // Put a *different* valid request on the old on-disk skin.
            // Reading the old header after incoming validation must not apply it.
            prev[439..442].copy_from_slice(&[76,71,if lg=="TW"{2}else{1}]);
            crc_skin(&mut prev);
        }
        if case=="corrupt_old"{prev[128*40]^=1}`);
checks = edit(checks, '    exercise(&mut d,case,5,&payload);',`
    assert_eq!(ui::zh::current(),initial);
    exercise(&mut d,case,5,&payload);
    let expected=if pass(case) && case!="restore" {
        match lg.as_str() {"TW"=>0,"CN"=>1,"EN"=>2,_=>initial}
    } else {initial};
    assert_eq!(ui::zh::current(),expected,"language after {case} request {lg}");`);
checks = edit(checks,'    println!("PASS {case} on',`
    assert_eq!(ui::zh::current(),expected,"language retained after {case} request {lg}");
    if !lg.is_empty(){print!("[{lg} {initial}->{expected}] ")}
    println!("PASS {case} on`);
checks = edit(checks, 'if cfg!(skin){b"WDSKIN  DAT"}', 'if cfg!(lang){b"WDLANG  DAT"}else $&');
checks = edit(checks, 'if !cfg!(skin){add_fixture', 'if !cfg!(lang){add_fixture(&mut b,b"WDLANG  DAT",&fs::read("../wd23fw/firmware/src/WDLANG.DAT").unwrap());}\n    $&');
const common = ['good','fragmented','wrong_size','bad_crc','last_bad','chain','incomplete','last_missing',
  'blocked','park','eject','full','power_cut','full_root','duplicate','foreign','same_session','wrong_name'];
const jobs = {
  lang:[path.join(fw,'src/WDLANG.DAT'), ['art_size','skin_size','corrupt_old','broken_old','directory','readback','writefail']],
  asset:[path.join(__dirname,'WDANIM.DAT'), ['skin_size','corrupt_old','broken_old','directory']],
  skin:[null, ['art_size','invalid_magic','invalid_version','crc_mismatch','zero_tail','replace','twice','full_replace',
    'readback','writefail','corrupt_old','duplicate_root','directory','broken_old','replacement_crc','replacement_partial',
    'replacement_bad_header','replacement_short','replacement_power_cut','replacement_park','replacement_fragmented',
    'replacement_bright_bg','replacement_bright_btn','replacement_dim_value','replacement_dim_text','replacement_dim_labels',
    'replacement_dim_pick','replacement_fade','replacement_depth','replacement_flag','restore']]
};
let count = 0;
for (const kind of process.argv[2] ? [process.argv[2]] : Object.keys(jobs)) {
  if (!Object.hasOwn(jobs,kind)) throw Error('Expected lang, asset or skin');
  const [file, cases] = jobs[kind];
  const digest = () => file ? createHash('sha256').update(fs.readFileSync(file)).digest('hex') : 'synthetic';
  const before = digest();
  console.log(kind, before);
  let body = checks;
  if (kind !== 'skin') {
    body = edit(body,'b"WDSKIN  BIN"',kind === 'lang' ? 'b"WDLANG  BIN"' : 'b"WDANIM  BIN"');
    // Fixed banks: exercise same-size foreign/corrupt originals and
    // injected I/O faults on first install (no replacement supported).
    body = edit(body, 'if old(case){\n        let mut prev=if case=="duplicate"{payload.to_vec()}else{make_skin(14)};',
      'if old(case) && !matches!(case,"readback"|"writefail"){\n        let mut prev=payload.to_vec();');
    body = edit(body, 'assert!(material(&spi,TARGET)==material(&before,TARGET));',
      'assert_eq!(&spi[ROOT..END], &before[ROOT..END]);');
  }
  const src = kind + '.rs', exe = path.join(dir,kind+'.exe');
  fs.writeFileSync(path.join(dir,src), host + '\n' + body);
  cp.execFileSync(path.join(rust,'bin/rustc.exe'),['--edition','2021','--cfg','feature="vdisk"','--cfg',kind,'-A','warnings',src,'-o',exe],opts);
  for (const scenario of [...common, ...cases]) {
    cp.execFileSync(exe,[scenario,...(file ? [file] : [])],{...opts,env:{...env,WD23_LG_CASE:''}});
    count++;
  }
  if(kind==='skin'){
    for(const request of ['TW','CN','EN','low','high','max','badL','badG','none']){
      const stages=['TW','CN','EN'].includes(request)
        ? ['good','replace','twice','restore','fragmented','replacement_fragmented','bad_crc','replacement_crc',
          'readback','writefail','duplicate_root','replacement_partial','replacement_power_cut','corrupt_old']
        : ['good','replace'];
      for(const scenario of stages){
        cp.execFileSync(exe,[scenario],{...opts,env:{...env,WD23_LG_CASE:request}});
        count++;
      }
    }
  }
  if (digest() !== before) throw Error('Fixture changed during run');
}
console.log('PASS ' + count + ' WD23 virtual USB uploads on synthetic RAM disks.');