// WD19 language pack. Run with Node.js 24 and @napi-rs/canvas on Windows.
// Fonts: Microsoft JhengHei, Microsoft YaHei, Arial, Noto Sans TC.
// Edit both JSON maps together. Keep protocol strings as untranslated keys.
'use strict';
const fs=require('node:fs'),z=require('node:zlib'),assert=require('node:assert/strict'),{createCanvas,GlobalFonts,Path2D}=require('@napi-rs/canvas');
process.chdir(__dirname);
const dir='wd21fw/firmware/src/',LIMIT=512*1024,PAGE=4096;
const langs=['Hant','Hans'];
function hash(key,small){let h=small?7331:2166136261;for(let x of Buffer.from(key))h=Math.imul(h^x,16777619);return h>>>0}
function half(lang) {
 const font='WD19'+lang;
 assert(GlobalFonts.registerFromPath('C:/Windows/Fonts/'+(lang==='Hans'?'msyhbd':'msjhbd')+'.ttc',font));
 const file=Buffer.alloc(LIMIT);
 const dict=JSON.parse(fs.readFileSync('wd19-zh-'+lang+'.json','utf8'));
const cv=createCanvas(480,40),cx=cv.getContext('2d');
function tile(text,small,key){
 const size=small?14:20,maxW=small?450:380;
 let f=size-1;
 function measure(){
   cx.font=f+'px "'+font+'"';cx.textBaseline='alphabetic';
   let m=cx.measureText(text);return {m,w:Math.ceil(Math.max(m.width,m.actualBoundingBoxRight)+(m.actualBoundingBoxLeft>0?m.actualBoundingBoxLeft:0))};
 }
 let m=measure();
 while(m.w>maxW-2&&f>12){f--;m=measure()}
 const width=Math.ceil((m.w+2)/4)*4;assert(width<=maxW+2,key);
 cx.clearRect(0,0,480,40);cx.fillStyle='#fff';const box=m.m;
 const baseline=Math.round((size+box.actualBoundingBoxAscent-box.actualBoundingBoxDescent)*0.5);
 cx.fillText(text,Math.max(0,box.actualBoundingBoxLeft)+1,baseline);
 const a=cx.getImageData(0,0,width,size).data,buf=Buffer.alloc(width*size/4);
 let nn=0;for(let i=0;i<a.length/4;i++){const p=Math.min(3,Math.round(a[i*4+3]*3.15/255));buf[i>>2]|=p<<((i%4)*2);nn+=p}
 assert(nn>0,key);return {buf,width,size}
}

 const placements=new Map(),entries=[];
 for(const [key,v]of Object.entries(dict)){
  assert(key&&v);
  for(let small of [false,true]){
   const id=Number(small)+'/'+v;
   if(!placements.has(id))placements.set(id,tile(v,small,key));
   entries.push({key,small,sprite:placements.get(id)});
  }
 }
 // Largest-first page packing. Sprite offsets are relative to this bank, in 8-byte units.
 const pages=Array(8).fill(PAGE);
 for(const sprite of [...placements.values()].sort((a,b)=>b.buf.length-a.buf.length)){
   const size=Math.ceil(sprite.buf.length/8)*8; assert(size<=PAGE);
   let i=pages.findIndex(used=>used+size<=PAGE);
   if(i<0){i=pages.length;pages.push(0)}
   const off=i*PAGE+pages[i];assert(off+size<=LIMIT);
   sprite.buf.copy(file,off);sprite.off=off;pages[i]+=size;
 }
 let highest=0;
 for(const {key,small,sprite:{off,width,size}} of entries){
  let h=hash(key,small),slot=h%4096,n=0;
  while(file.readUInt32LE(slot*8)){assert.notEqual(file.readUInt32LE(slot*8),h);slot=(slot+1)%4096;n++}
  highest=Math.max(highest,n);assert(h&&n<8,key);
  file.writeUInt32LE(h,slot*8);file.writeUInt16LE(off/8,slot*8+4);file[slot*8+6]=width/4;file[slot*8+7]=size;
 }
 const size=pages.length*PAGE;
 console.log(lang,entries.length/2,'labels,',placements.size,'unique tiles,',pages.length,'pages,',size,'bytes,',LIMIT-size,'bytes free, max probe',highest);
 return {file,size,entries,dict};
}
const [tw,cn]=langs.map(half);
for(const key of ['Language','Traditional','Simplified','English','Art OK. Restart','Art rejected','0 A for 60 s: check the fuse?'])assert(tw.dict[key],key);
assert.deepEqual(Object.keys(tw.dict),Object.keys(cn.dict));

// The fixed-size UI masks follow both dictionaries. One 256-byte slot per
// label, three pages per locale. Read bit 0 first. One slot never spans pages.
const layout=[[3,80,17],[6,32,16],[8,48,16],[13,32,16],[21,96,21],
 [25,64,20],[34,48,18],[37,64,18],[44,96,20]];
const paths=[
 'M1 8.5 C5 -0.8 10 -0.8 14 8.5 S23 17.8 27 8.5',
 'M1 14 H6 V3 H19 V14 H27',
 'M1 12 L8 3 L20 14 L27 5',
 'M1 14 L14 3 V14 L27 3'
];
const keys=[
 'Sine','Square','Triangle','Ramp','Frequency','Vpp','Offset','Duty','Generator',
 'Voltage','Current','Resistance','Capacitance','Range',
 'DCV','ACV','DCA','ACA','Resistance','Frequency','Min','Max',
 'Continuity','Diode','Capacitance','Temperature',
 'Voltage','Current','Resistance','Capacitance','Diode','Frequency','Power meter','Continuity','Temperature',
 'DMM','Scope','Signal','Multimeter','Scope','Signal','Dual mode','Gallery','Settings','Main menu'
];
const english=[
 'Sine','Square','Triangle','Ramp','Freq','Vpp','Ofs','Duty','GEN',
 'Volt','Amp','Ohm','Cap','Rng',
 'DC Volt','AC Volt','DC Amp','AC Amp','Resistance','Frequency','Min','Max',
 'Continuity','Diode','Cap.','Temp.',
 'Voltage','Current','Resist.','Cap.','Diode','Freq.','Power','Cont.','Temp.',
 'DMM','Scope','Generator','Multimeter','Oscilloscope','Generator','Dual mode','Gallery','Settings','Main Menu'
];
assert(GlobalFonts.registerFromPath('C:/Windows/Fonts/arialbd.ttf','WD19Latin'));
assert(GlobalFonts.registerFromPath('C:/Windows/Fonts/NotoSansTC-VF.ttf','WDTW'));
assert(GlobalFonts.registerFromPath('C:/Windows/Fonts/msyh.ttc','WDCN'));
const fixed=Buffer.alloc(3*48*256);
const preview=createCanvas(3*102,45*23),g=preview.getContext('2d');
g.fillStyle='#100d23';g.fillRect(0,0,preview.width,preview.height);
for(let bank=0;bank<3;bank++){
 const dict=[tw.dict,cn.dict,null][bank],latin=bank===2;
 const font=latin?'WD19Latin':(bank?'WDCN':'WDTW');
 for(let i=0;i<45;i++){
   const [,w,h]=layout.find(([max])=>max>=i);
   const text=latin?english[i]:i===41?(bank?'双显模式':'雙顯模式'):i===37?dict.Generator:dict[keys[i]];
   assert(text,keys[i]);
   const c=createCanvas(w,h).getContext('2d');
   c.fillStyle=c.strokeStyle='#fff';
   if(i<4){c.lineJoin='round';c.lineWidth=1.8;c.stroke(new Path2D(paths[i]))}
   const start=i<4?30:0, leftAlign=i>=14&&i<=21;
   const maxWidth=w-start-(w===32?0:2);
   let f= i>=20&&i<=21 ? 15 : i>=26&&i<=34 ? 15 : latin? Math.min(h-1,17):h-1;
   let size;
   do {
    c.font=(bank===0?'500 ':'')+f+'px "'+font+'"';size=c.measureText(text);
    if(size.actualBoundingBoxLeft+size.actualBoundingBoxRight<=maxWidth &&
      size.actualBoundingBoxAscent+size.actualBoundingBoxDescent<=h)break;
   }while(--f>8);
   assert(f>=9,text);
   let dx=Math.round(size.actualBoundingBoxLeft + (leftAlign?1:start+(w-start-size.actualBoundingBoxLeft-size.actualBoundingBoxRight)/2));
   let dy=Math.round((h+size.actualBoundingBoxAscent-size.actualBoundingBoxDescent)/2);
   c.fillText(text,dx,dy);
   const pixels=c.getImageData(0,0,w,h).data;
   const off=(bank*48+i)*256;
   assert(w*h<=2048);
   const x0=bank*102+Math.round((102-w)/2),y0=i*23+Math.round((23-h)/2);
   g.fillStyle='#28203d';g.fillRect(x0,y0,w,h);g.fillStyle='#f3eaff';
   let n=0;
   for(let j=0;j<w*h;j++){
    if(pixels[4*j+3]<(latin?143:(bank===1?149:108)))continue;
    fixed[off+(j>>3)]|=1<<(j&7);n++;
    g.fillRect(x0+j%w,y0+(j/w|0),1,1);
   }
   assert(n>=15,keys[i]);
 }
}
const sheet=createCanvas(preview.width*2,preview.height*2);
const ctx=sheet.getContext('2d');ctx.imageSmoothingEnabled=false;ctx.drawImage(preview,0,0,sheet.width,sheet.height);
fs.writeFileSync('wd19-labels.png',sheet.toBuffer('image/png'));
// Only the first bank needs padding, and only when the other bank is
// larger. Keep 4 KiB sectors aligned, sharing the bounds check in firmware.
const STRIDE=Math.max(tw.size,cn.size);
const fixedStart=STRIDE+cn.size;
assert.equal(fixedStart%PAGE,0);
console.log('Fixed UI at page',fixedStart/PAGE,', 3 banks of 48 slots (45 labels, 3 reserved per language)');

const pack=Buffer.concat([tw.file.subarray(0,STRIDE),cn.file.subarray(0,cn.size),fixed]),crc=z.crc32(pack);
assert(pack.length/PAGE<=249);
// Re-read each key using the firmware's bounded probes and bank-relative offsets.
for(const [i,bank] of [tw,cn].entries())for(const {key,small,sprite} of bank.entries){
 const h=hash(key,small);let slot;
 for(let n=0;n<8;n++){
  const p=i*STRIDE+((h+n)&4095)*8;
  if(pack.readUInt32LE(p)===h){slot=p;break}
 }
 assert.notEqual(slot,undefined,key);
 const off=pack.readUInt16LE(slot+4)*8,w=pack[slot+6]*4,height=pack[slot+7],len=w*height/4;
 assert(off>=32768&&off+len<=bank.size&&(off%PAGE)+len<=PAGE,key);
 assert.equal(w,sprite.width);assert.equal(height,sprite.size);
 assert(sprite.buf.equals(pack.subarray(i*STRIDE+off,i*STRIDE+off+len)),key);
}
fs.writeFileSync(dir+'WDLANG.DAT',pack);
const maskImage=g.getImageData(0,0,preview.width,preview.height).data;
const disk=fs.readFileSync(dir+'WDLANG.DAT');
assert.equal(z.crc32(disk),crc);
for(let bank=0;bank<3;bank++)for(let slot=0;slot<48;slot++){
 const off=fixedStart+bank*12288+slot*256;
 const bytes=disk.subarray(off,off+256);
 if(slot>=45){assert(!bytes.some(Boolean));continue}
 const [,w,h]=layout.find(([max])=>max>=slot);
 assert((off%PAGE)+256<=PAGE);
 assert(bytes.subarray(0,w*h/8).some(Boolean));
 assert(!bytes.subarray(w*h/8).some(Boolean));
 for(let i=0;i<w*h;i++){
  const px=(i%w)+bank*102+Math.round((102-w)/2);
  const py=Math.floor(i/w)+slot*23+Math.round((23-h)/2);
  assert.equal((bytes[i>>3]>>(i&7))&1,Number(maskImage[(py*preview.width+px)*4]>160));
 }
}
console.log('PASS: 135 fixed UI masks and 9 reserved slots verified from disk');
fs.writeFileSync(dir+'wd19_pack.rs','// Generated by wd19-pack.cjs\npub const PAGES:usize='+pack.length/PAGE+';\npub const CHECKSUM:u32=0x'+crc.toString(16)+';\npub const STRIDE:usize='+STRIDE+';\npub const FIXED:usize='+fixedStart+';\n');
console.log('PASS: verified',tw.entries.length+cn.entries.length,'banked sprite lookups,',pack.length/PAGE,'pages,',pack.length,'bytes, CRC32',crc.toString(16));
