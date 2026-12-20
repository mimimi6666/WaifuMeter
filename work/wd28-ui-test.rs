// RAM-only test disk, no hardware or operating-system disk APIs.
#[path="wd28fw/firmware/src/fatren.rs"]mod fatren;
#[path="wd28fw/firmware/src/calbackup.rs"]mod calbackup;
#[path="wd28fw/firmware/src/diskbuf.rs"]mod diskbuf;
#[path="wd28fw/firmware/src/dragon_art.rs"]mod dragon_art;

mod wdt{pub fn kick_if_feeding(){}}
use std::sync::atomic::{AtomicBool,AtomicUsize,Ordering::Relaxed};
mod msc{
 pub static HOST_WRITING:std::sync::atomic::AtomicBool=std::sync::atomic::AtomicBool::new(false);
 pub trait BlockDevice{
  fn present(&self)->bool;
  fn block_size(&self)->u32;
  fn block_count(&self)->u32;
  fn read_block(&mut self,lba:u32,out:&mut[u8])->bool;
  fn write_block(&mut self,lba:u32,data:&[u8])->bool;
 }
}
static FAIL_AT:AtomicUsize=AtomicUsize::new(usize::MAX);
static BUSY:AtomicBool=AtomicBool::new(false);
static READS:AtomicUsize=AtomicUsize::new(0);
static POLLS:AtomicUsize=AtomicUsize::new(0);
static LAST_SECTOR:AtomicUsize=AtomicUsize::new(0);
const BYTES:&[u8]=include_bytes!("WDANIM.DAT");
#[path="wd28fw/firmware/src/dragon_data.rs"]mod dragon_data;
mod spiflash{
 use super::*;
 pub fn chip_busy()->bool{POLLS.fetch_add(1,Relaxed);BUSY.load(Relaxed)||READS.load(Relaxed)>=FAIL_AT.load(Relaxed)}
 pub struct SpiFlash(pub Vec<u8>);
 impl SpiFlash{pub fn new()->Self{unreachable!()}}
 impl crate::msc::BlockDevice for SpiFlash{
  fn present(&self)->bool{true}
  fn block_size(&self)->u32{4096}
  fn block_count(&self)->u32{4096}
  fn read_block(&mut self,lba:u32,out:&mut[u8])->bool{
   LAST_SECTOR.store(lba as usize,Relaxed);
   READS.fetch_add(1,Relaxed);let i=lba as usize*4096;out.copy_from_slice(&self.0[i..i+4096]);true
  }
  fn write_block(&mut self,_:u32,_:&[u8])->bool{panic!("write")}
 }
}
mod upload{pub fn busy()->bool{false}
use crate::{calbackup,diskbuf,fatren,msc::BlockDevice};
const BLK:usize=4096;
pub const SKIN_NAME: [u8;11] = *b"WDSKIN  DAT";
const SKIN_PAGES: usize = 99;
pub const SKIN_SIZE:u32 = (SKIN_PAGES * BLK) as u32;
pub fn valid_skin_header(h:&[u8])->bool {
    if h.len()!=BLK || &h[..8]!=b"WD11\x63\x00\x01\x00" ||
        h[436]>4 || h[437]>10 || h[438]>1 ||
        calbackup::crc32(&h[..BLK-4])!=fatren::le32(h, BLK-4) {return false}
    // Keep dark surfaces and light labels even when a file comes from
    // another tool. Reject it before replacing any usable overlay.
    for i in 0..6 {
        let c=fatren::le16(h,424+2*i);
        let y=(c>>11)*2+((c>>5)&63)*2+(c&31);
        if if i==0||i==4 {y>59} else {y<142} {return false}
    }
    true
}
pub fn skin_matches(dev:&mut dyn BlockDevice,base:u32,cl:&[u16])->bool {
    let [h,p,_]=diskbuf::blocks();
    let end=dev.block_count();
    if cl.len()!=SKIN_PAGES || base==0 || base>=end {return false}
    for (i,&c) in cl.iter().enumerate() {
        let k=(c as u32).wrapping_sub(2);
        if k>=end-base {return false}
        if i==0 {
            if !dev.read_block(base+k,h) || !valid_skin_header(h) {return false}
        } else if !dev.read_block(base+k,p) || calbackup::crc32(p)!=fatren::le32(h,28+4*i) {
            return false
        }
        #[cfg(target_os = "none")]
        crate::wdt::kick_if_feeding();
    }
    true
}

 pub static mut DISK:crate::spiflash::SpiFlash=crate::spiflash::SpiFlash(Vec::new());
 pub fn spi()->&'static mut dyn crate::msc::BlockDevice{unsafe{&mut *core::ptr::addr_of_mut!(DISK)}}
 pub fn raw()->&'static mut Vec<u8>{unsafe{&mut (*core::ptr::addr_of_mut!(DISK)).0}}
}

#[path="wd28fw/firmware/src/dragon.rs"]mod dragon;
#[path="wd28fw/firmware/src/dragon_num.rs"]mod dragon_num;
#[path="wd28fw/firmware/src/harmonics.rs"]mod harmonics;
#[path="wd28fw/firmware/src/fft.rs"]mod fft;
#[path="wd28fw/firmware/src/harm_text.rs"]mod harm_text;
#[path="wd28fw/firmware/src/harmonic_ui.rs"]mod harmonic_ui;
fn load_asset(){
 let d=upload::raw();
 d.resize(4096*4096,0);d[0]=0xEB;d[510]=85;d[511]=170;d[12]=16;d[13]=1;d[14]=1;d[16]=1;d[17]=128;d[20]=16;d[22]=2;
 d[3*4096..3*4096+11].copy_from_slice(b"WDANIM  DAT");d[3*4096+26]=2;
 d[3*4096+28..3*4096+32].copy_from_slice(&(BYTES.len()as u32).to_le_bytes());
 for i in 0..dragon_data::PAGES{
  let at=4096+4+i*2;
  d[at..at+2].copy_from_slice(&(if i+1==dragon_data::PAGES{65535}else{i as u16+3}).to_le_bytes());
 }
 d[4*4096..4*4096+BYTES.len()].copy_from_slice(BYTES);
 use dragon_art::*;
 assert!(open());assert!(ready());assert!(!custom());assert_eq!(calbackup::crc32(BYTES),dragon_data::CHECKSUM);for j in 1..dragon_data::PAGES{assert_eq!(unsafe{page(j)}.unwrap(),&BYTES[j*4096..j*4096+4096]);}

}
fn from_reading(r:&Reading)->u8{
 if r.cpl_auto {3}else if r.acdc {2}else {r.is_ac() as u8}
}
fn display(skin:&mut dragon::Skin,r:&Reading,hold:u8,acc:bool,lo:f32,hi:f32){
 assert!(skin.value(r,hold,acc.then_some(ui::Acc{model:0,tc:false})));
 skin.stats(Some((lo,hi,lo+(hi-lo)*0.43,0.0)),r.main.dec);
 dragon::bar(r);
 ui::wd_icons(&ui::Status{bt:false,usb:true,rec:false,csv:false,bars:4,..status(0)});
}
fn render(skin:&mut dragon::Skin,r:&Reading,hold:u8,acc:bool,lo:f32,hi:f32){
 host::reset(0); assert!(skin.begin(r.mode,from_reading(&r),0));
 display(skin,r,hold,acc,lo,hi);
 for _ in 0..16 {assert!(dragon::animate(400));}
}

// Host only. One overlay on a deliberately fragmented, 16 MiB memory disk.
// The renderer, FAT walker, page checks and palette loader are firmware code.
mod custom_skin {
    use super::*;
    const PAGE:usize=4096;
    const CAP:(u16,u16,u16,u16)=(263,0,480,255);

    pub(crate) fn load(s:&[u8]){
        let d=upload::raw();
        assert_eq!(s.len(),99*PAGE);
        assert!(upload::valid_skin_header(&s[..PAGE]));
        let ent=3*PAGE+32;
        let block=|i:usize| (300+i*3) as u16;
        d[ent..ent+11].copy_from_slice(&upload::SKIN_NAME);
        d[ent+11]=6;
        d[ent+26..ent+28].copy_from_slice(&block(0).to_le_bytes());
        d[ent+28..ent+32].copy_from_slice(&upload::SKIN_SIZE.to_le_bytes());
        for i in 0..99 {
            let at=PAGE+2*block(i) as usize;
            let lba=block(i) as usize+2;
            d[at..at+2].copy_from_slice(&(if i==98 {0xffff} else {block(i+1)}).to_le_bytes());
            d[lba*PAGE..(lba+1)*PAGE].copy_from_slice(&s[i*PAGE..(i+1)*PAGE]);
        }
        assert!(dragon_art::open());
        assert_eq!(dragon_art::custom(),s[438]==0);
        let custom=dragon_art::custom();
        // Check every logical block, including the pages that must stay on WDANIM.
        let mut overlaid=0;
        for j in 1..250 {
            let k=match j {
                1..=16=>j,
                156..=171=>17+(j-156),
                248=>33,81..=95=>34+(j-81),236..=247=>49+(j-236),
                100..=137=>61+(j-100),_=>0
            };
            let got=unsafe{dragon_art::page(j).unwrap()};
            let expected=if custom&&k!=0{
                overlaid+=1;
                &s[k*PAGE..(k+1)*PAGE]
            }else{ &BYTES[j*PAGE..(j+1)*PAGE] };
            assert_eq!(got==expected,true,"wrong art source for page {j}");
        }
        assert_eq!(overlaid,if custom{98}else{0});
        println!("PASS {overlaid} WDSKIN pages and {} protected WDANIM pages on fragmented disk.",249-overlaid);
    }

}


// Screens from the real UI renderer. The storage device is a RAM-only FAT image.
#[path="wd28fw/firmware/src/gallery.rs"]mod gallery;
#[path="wd28fw/firmware/src/fatdir.rs"]mod fatdir;
mod screenshot{pub fn busy()->bool{false}pub fn frozen()->bool{false}}
mod csvlog{
 use crate::msc::BlockDevice;
 #[derive(Clone,Copy,Debug,PartialEq,Eq)] pub enum Kind{Bmp,Csv}
 #[derive(Clone,Copy,Debug,PartialEq,Eq)] pub enum GErr{NoDisk,Busy,NotFound,Error}
 pub struct Catalog{pub free_bytes:u32}
 pub fn list_on(_: &mut dyn BlockDevice,_:&mut [()])->Result<Catalog,GErr>{Ok(Catalog{free_bytes:9*1024*1024})}
 pub fn recording_name()->Option<[u8;11]>{None}
 pub static COMMIT:crate::AtomicBool=crate::AtomicBool::new(false);
 pub fn writing()->bool{COMMIT.load(crate::Relaxed)}
 pub fn delete_on(_: &mut dyn BlockDevice,_:&[u8;11])->Result<(),GErr>{panic!("No writes in WD28 screen test")}
}
fn compare_strips(scene:&str,draw:impl Fn()){
 host::reset(0);
 draw();
 let expected=host::emu().fb.clone();
 host::reset(0x1234);
 let mut buf=vec![0u16;6144];
 lcd::strips(&mut buf,draw);
 let changed=expected.iter().zip(host::emu().fb.iter()).filter(|(a,b)|a!=b).count();
 assert_eq!(changed,0,"{scene} direct vs strip-rendered pixels");
}

// Check native RGB565 words directly, including the exact alternate icon and
// caption masks. The reference comes from the on-disk assets, not another
// rendering of the code under test.
const LABELS:&[u8]=include_bytes!("wd28fw/firmware/src/WDLANG.DAT");
fn check_keys(lang:u8,selected:usize,continuity:bool,temperature:bool,on:bool){
 let caption=dragon_art::color(0xffdf);
 let symbol=dragon_art::color(0xde3c);
 let ink=dragon_art::color(0x1064);
 let button=dragon_art::color(0x3108);
 let pick=dragon_art::pick();
 let fb=&host::emu().fb;
 for i in 0..7 {
   let x=7+67*i;
   let (fg,icon,bg)=if selected==i {(ink,ink,pick)}else{(caption,symbol,button)};
   let extra=i==4&&continuity || i==5&&temperature;
   let slot=if extra{29+i}else{26+i};
   let start=868352+(lang as usize*48+slot)*256;
   let mut painted=0;
   for y in 0..18 {
     for j in 0..48 {
       let bit=LABELS[start+6*y+j/8]>>(j&7)&1;
       painted+=bit as usize;
       assert_eq!(fb[(291+y)*480+x+8+j],if bit==1 {fg}else{bg},"caption slot {slot}, key {i}, selected {selected}, pixel {j},{y}");
     }
   }
   assert!(painted>20,"empty slot {slot}");
   if extra{
     let mut count=0;
     for y in 0..18{for j in 5..59{
       let bit=BYTES[249*4096+160*i+8*(y+1)+j/8]>>(j&7)&1;
       count+=bit as usize;
       assert_eq!(fb[(267+y)*480+x+j],if bit==1{icon}else{bg},"alternate symbol {i}, selected {selected}, pixel {j},{y}");
     }}
     assert!(count>20,"empty symbol {i}");
   }else if i<2||i==6||i==2&&on {
     let mut count=0;
     for y in 269..285{for j in 30..56{
       let c=fb[y*480+x+j];
       assert!(c==icon||c==bg,"coupling key {i}, selected {selected}, pixel {j},{y}: {c:04x}, expected {icon:04x}/{bg:04x}");
       count+=(c==icon) as usize;
     }}
     assert!(count>20,"empty dynamic mark {i}");
   }
 }
}
fn check_csv(loc:&str, scene:&str) {
    let off=host::emu().fb.to_vec();
    let badge=|active,dim| ui::wd_rec(&ui::Status{csv:active,rec_dim:dim,..status(0)});
    badge(true,false);
    let lit=host::emu().fb.to_vec();
    host::save_ppm(&format!("{loc}-csv-{scene}.ppm"),1);
    badge(true,true);
    let dim=host::emu().fb.to_vec();
    assert_ne!(lit[196*480+111],dim[196*480+111]);
    assert!(dim!=off,"REC text should stay visible");
    for i in 0..480*320 {
        let (x,y)=(i%480,i/480);
        if lit[i]!=off[i] || dim[i]!=off[i] {
            assert!((108..138).contains(&x) && (190..205).contains(&y),"outside REC {x},{y}");
        }
        if lit[i]!=dim[i] {
            assert!((108..115).contains(&x) && (193..200).contains(&y),"outside dot {x},{y}");
        }
    }
    badge(false,false);
    assert!(host::emu().fb[..]==off[..]);
}
fn check_commit(){
    let mut s=dragon::Skin::default();
    let a=rd(1,val(5.0284,4,"V"),None,None,false);
    let b=rd(1,val(4.9012,4,"V"),None,None,false);
    let c=rd(1,val(314.22,2,"mV"),None,None,false);
    for held in 0..4 {
        render(&mut s,&a,held,false,5.0,5.1);
        let old=host::emu().fb.to_vec();
        let reads=READS.load(Relaxed);
        csvlog::COMMIT.store(true,Relaxed);
        for busy in [false,true,false] {
            BUSY.store(busy,Relaxed);
            for r in [&b,&c] {
                assert!(s.value(r,held,None));
                assert!(s.csv_pending);
                assert!(host::emu().fb[..]==old[..]);
                assert_eq!(READS.load(Relaxed),reads);
            }
        }
        csvlog::COMMIT.store(false,Relaxed);
        assert!(s.value(&c,held,None));
        assert!(!s.csv_pending && s.matches(&c));
        let final_frame=host::emu().fb.to_vec();
        assert!(final_frame!=old);
        render(&mut s,&a,held,false,5.0,5.1);
        assert!(s.value(&c,held,None));
        assert!(host::emu().fb[..]==final_frame[..]);
    }
}
fn check_modes(loc:&str){
    check_commit();
    for (i,v) in scope_ui::TB_LABELS.iter().enumerate() {
        assert_eq!(scope_ui::time_label(i),*v);
    }
    for (i,v) in scope_ui::VDIV_LABELS.iter().enumerate() {
        assert_eq!(scope_ui::vdiv_label(i),*v);
    }
    const MEAS: [u8;101]=ui::pack_labels(&scope_ui::MEAS_NAMES);
    for (i,v) in scope_ui::MEAS_NAMES.iter().enumerate(){
        assert_eq!(ui::packed_label(&MEAS,i),*v);
    }
    let samples=[
        ("neg",rd(1,val(-4.8176,4,"V"),None,None,false),-4.8217,-4.8166),
        ("negma",rd(8,val(-48.260,3,"mA"),None,None,false),-48.267,-48.253),
        ("diode",rd(12,val(0.6412,4,"V"),None,Some(val(838.2,1,"Ω")),false),0.6405,0.6419),
        ("volt",rd(1,val(5.0284,4,"V"),None,None,false),5.0120,5.0461),
        ("amp",rd(8,val(48.260,3,"mA"),None,None,false),48.253,48.267),
        ("ohm",rd(10,val(4.703,3,"kΩ"),None,None,false),4.696,4.710),
        ("cap",rd(13,val(22.08,2,"nF"),None,None,false),22.01,22.15),
        ("hz",rd(14,val(1.000,3,"kHz"),None,None,false),0.993,1.007),
        ("long",rd(12,val(0.2316,4,"V"),None,Some(val(12345.6,1,"Ω")),false),0.2309,0.2323),
        ("open",rd(12,ol(4,"V"),None,Some(ol(1,"Ω")),false),f32::NAN,f32::NAN)
    ];
    for (name,mut r,lo,hi) in samples {
        if name=="volt" || name=="amp" {r.auto_plus=true;}
        let mut wave=Vec::new();
        let mut avg=f32::NAN;
        if lo.is_finite()&&hi.is_finite() {
            let anchors=[0.32f32,0.30,0.44,0.36,0.42,0.39,0.04,0.0,0.26,0.29,0.45,0.36,0.43,0.48,0.39,0.55,1.0,0.73,0.75,0.59,0.63,0.43,0.35,0.36,0.39,0.47,0.49];
            for k in 0..108 {
                let idx=k/4;
                let a=anchors[idx];let b=anchors[(idx+1).min(26)];
                let v=a+(b-a)*(k%4)as f32/4.0+if k%4==0{0.0}else{0.035*(k as f32*2.6).sin()};
                wave.push(lo+v.clamp(0.0,1.0)*(hi-lo));
            }
            wave[107]=r.main.v;
            avg=(wave.iter().map(|&v|v as f64).sum::<f64>()/wave.len() as f64) as f32;
            assert!(lo<=avg && avg<=hi);
            assert_eq!(wave.iter().copied().fold(f32::INFINITY,f32::min),lo);
            assert_eq!(wave.iter().copied().fold(f32::NEG_INFINITY,f32::max),hi);
        }
        let dec=r.main.dec;
        let mut skin=dragon::Skin::default();
        let mut chart=ui::ChartCache::new();
        let st=if lo.is_finite() {Some((lo,hi,avg,0.0))}else{None};
        render(&mut skin,&r,0,false,lo,hi);
        skin.stats(st,dec);
        let before=host::emu().fb.to_vec();
        ui::wd_gen(true);
        skin.hint(sentinel::Alert::Fuse);
        assert!(host::emu().fb[205*480..]==before[205*480..]);
        ui::wd_gen(false);
        skin.hint(sentinel::Alert::None);
        assert!(host::emu().fb[..]==before[..]);
        host::save_ppm(&format!("{loc}-{name}-stats.ppm"),1);
        if name=="volt"{check_csv(loc,"stats")}
        skin.toggle_stats();
        skin.stats(st,dec);
        skin.trend(1000,&wave,&mut chart);
        assert!(!skin.needs_plot());
        ui::wd_gen(true);
        skin.hint(sentinel::Alert::Fuse);
        let overlay=host::emu().fb[190*480..205*480].to_vec();
        skin.toggle_stats();
        skin.toggle_stats();
        assert!(skin.needs_plot());
        skin.stats(st,dec);
        skin.trend(1050,&wave,&mut chart);
        assert!(host::emu().fb[190*480..205*480]==overlay[..]);
        ui::wd_gen(false);
        skin.hint(sentinel::Alert::None);
        host::save_ppm(&format!("{loc}-{name}-trend.ppm"),1);
        if name=="volt"{check_csv(loc,"trend")}
        for (idx,&v) in before.iter().enumerate(){
            if !(205..255).contains(&(idx/480)) || !(7..262).contains(&(idx%480)){
                assert_eq!(v, host::emu().fb[idx],"changed outside stats strip");
            }
        }
        skin.toggle_stats();
        skin.stats(st,dec);
        assert!(host::emu().fb[..]==before[..], "mode round trip failed {name}");
    }
}
fn main(){
 load_asset();
 if let Some(file)=std::env::args().nth(1){
  custom_skin::load(&std::fs::read(file).unwrap());
  assert!(dragon_art::custom());
 }
 for (lang,name,label) in [(0u8,"tw","Traditional"),(1,"cn","Simplified"),(2,"en","English")] {
  ui::zh::choose(lang);
  assert_eq!(ui::zh::effective(),lang);
  assert_eq!(ui::zh::next(),(lang+1)%3);
  let snap=|scene:&str|host::save_ppm(&format!("{name}-{scene}.ppm"),1);
  for (idx,kind) in [(0,"home"),(1,"home-b"),(2,"home-c")]{
   ident::set_model(idx,idx);
   host::reset(0);assert!(dragon::home());harmonic_ui::menu(false);snap(kind);
  }
  ident::set_model(0,0);
  check_modes(name);
  let mut r=rd(1,val(5.0284,4,"V"),None,None,false);r.auto_plus=true;
  let mut wd=dragon::Skin::default();
  render(&mut wd,&r,0,false,5.0120,5.0461);snap("dmm");
  check_keys(lang,0,false,false,false);
  let saved=dmm::submem::note(dmm::submem::note(dmm::submem::note(0,11,0),15,0),8,1);
  assert!(dragon::keys(1,0,saved,true));
  check_keys(lang,0,true,true,true);snap("dmm-symbols");
  let t=rd(15,val(26.5,1,"°C"),None,None,false);
  let mut temp=dragon::Skin::default();
  render(&mut temp,&t,0,false,26.3,26.8);
  assert!(dragon::keys(15,0,saved,true));
  check_keys(lang,5,true,true,true);snap("dmm-temp");
  let mut cases=0;
  for (mode,selected) in [(1,0),(8,1),(10,2),(13,3),(11,4),(12,4),(14,5),(15,5),(255,6)]{
   for sub in 0..if mode==255 {3}else if selected<2 {4}else{1} {
    for flags in 0u8..4 {
     let mem=(flags<<4) | flags | ((3-flags)<<2);
     let on=flags&1!=0;
     let c=if selected==4 {mode==11}else{flags&1!=0};
     let t=if selected==5 {mode==15}else{flags&2!=0};
     assert!(dragon::keys(mode,sub,mem,on));
     check_keys(lang,selected,c,t,on);
     cases+=1;
    }
   }
  }
  println!("PASS {name} {cases} seven-key states, °C/F, continuity, V/A/W coupling, ON, inactive symbol {:04x}, caption {:04x}, selected {:04x}",dragon_art::color(0xde3c),dragon_art::color(0xffdf),dragon_art::color(0x1064));
  for wave in [gen::Wave::Sine,gen::Wave::Square] {
   let mut g=gen::Gen::new();
   g.apply(gen::Settings{wave,freq_hz:if wave==gen::Wave::Square{2000000}else{1000},on:false,..gen::Settings::DEFAULT});
   compare_strips("generator",||{ui::gen_static(&g);ui::gen_status(&ui::Status{bt:false,usb:true,rec:false,csv:false,bars:4,locked:false,..status(0)});});snap(&format!("gen-{}",wave.name()));
  }
  for tab in 0..6 {compare_strips("settings",||ui::settings(tab,&set_vals(&[(ui::S_LANG,label)])));}
  snap("other");
  println!("PASS {name} two generator and six settings pages via direct and strip rendering");
  host::reset(0);
  let g=gallery::get();g.open();g.draw();
  for _ in 0..100{if g.idle(){break}g.poll_on(upload::spi())}
  assert!(g.idle());snap("gallery");
 }
}
