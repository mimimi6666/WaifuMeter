//! WaifuMeter UI languages. The settings word retains the requested language
//! even if a pack is missing. No file operations during a Settings tap.
use crate::{lcd,stockfont::{self as sf,Font,Rect,rect}};
#[path="wd19_pack.rs"] pub mod pack;
#[cfg(target_os="none")]
#[path="wd4_pack.rs"] mod old;
use core::sync::atomic::{AtomicU8,Ordering::Relaxed};
static PREFERENCE:AtomicU8=AtomicU8::new(0);
// 0 = native English, 1 = WDZH, 2 = WDLANG. Set once before the UI loop.
static BANK:AtomicU8=AtomicU8::new(if cfg!(target_os="none"){0}else{2});
pub fn choose(n:u8){PREFERENCE.store(if n<3 {n}else{0},Relaxed)}
pub fn current()->u8{PREFERENCE.load(Relaxed)}
#[inline(never)]
#[cfg_attr(target_os="none",link_section=".text.a2.wdeffective")]
pub fn effective()->u8{
    let n=current();
    if n<BANK.load(Relaxed){n}else{2}
}
pub fn next()->u8 {
    let n=effective();
    if n==2 {if BANK.load(Relaxed)>0 {0}else{2}}
    else if n==0 && BANK.load(Relaxed)==2 {1}else{2}
}

// CPU-only LBA list, not a DMA buffer. The two banks share a single map.
#[cfg(target_os="none")]
static mut MAP:[u16;pack::PAGES]=[0;pack::PAGES];
#[cfg(target_os="none")]
#[inline(never)]
pub fn open(){
    if check(b"WDLANG  DAT",pack::PAGES,pack::CHECKSUM){BANK.store(2,Relaxed)}
    else if check(b"WDZH    DAT",old::PAGES,old::CHECKSUM){BANK.store(1,Relaxed)}
}

#[cfg(target_os="none")]
#[inline(never)]
#[cfg_attr(target_os="none",link_section=".text.a2.wdcheck")]
fn check(name:&[u8;11],pages:usize,sum:u32)->bool{
    let dev=crate::upload::spi();
    let map=unsafe{&mut *core::ptr::addr_of_mut!(MAP)};
    let Some((base,1,size,n))=crate::calbackup::chain_of(dev,name,map) else{return false};
    if n!=pages || size!=pages as u32*4096{return false}
    let data=&mut crate::diskbuf::blocks()[0];
    let mut crc=!0;
    for v in &mut map[..n]{
        let p=base+*v as u32;
        if p<3 || p>=4098 || !dev.read_block(p-2,data){return false}
        *v=(p-2) as u16;
        crc=crate::calbackup::crc32_upd(crc,data);
        crate::wdt::kick_if_feeding();
    }
    !crc==sum
}
fn idle()->bool{
    #[cfg(target_os="none")]
    { !crate::spiflash::chip_busy() }
    #[cfg(not(target_os="none"))]
    { true }
}
fn ready()->bool{ effective()!=2 && idle() }
#[inline(never)]
fn read(off:usize,d:&mut[u8]){
    #[cfg(target_os="none")]
    {
        // Directory entries are 8-byte aligned. No image spans two sectors.
        // SPI commands in this task are never nested. The flash is idle and
        // this read uses neither the shared FAT buffers nor the strip arena.
        let sector=unsafe{MAP[off>>12]};
        crate::spiflash::read((sector as u32)*4096+(off&4095)as u32,d);
    }
    #[cfg(not(target_os="none"))]
    { d.copy_from_slice(&include_bytes!("WDLANG.DAT")[off..off+d.len()]); }
}

#[derive(Clone,Copy)]
struct Run{off:usize,w:i16,h:i16}
#[inline(never)]
fn lookup(t:&str,small:bool)->Option<Run>{
    let bank=if effective()==1 {pack::STRIDE}else{0};
    let mut hash=if small {7331u32}else{2166136261};
    for b in t.bytes(){hash=(hash^b as u32).wrapping_mul(16777619)}
    let mut b=[0;8];
    for k in 0..8 {
        read(bank+(hash.wrapping_add(k) as usize&4095)*8,&mut b);
        let id=u32::from_le_bytes([b[0],b[1],b[2],b[3]]);
        if id==0 {break}
        if id==hash{
            let off=u16::from_le_bytes([b[4],b[5]])as usize*8;
            let (w,h)=(b[6]as i16*4,b[7]as i16);
            if off>=32768 && off<pack::STRIDE && w>0 && w<=480 && (h==14||h==20)
                && (off&4095)+(w*h/4)as usize<=4096{return Some(Run{off:bank+off,w,h})}
            break
        }
    }
    None
}
#[inline(never)]
fn bitmap(g:Run,x:i16,y:i16,fg:u16,bg:u16){
    let Some((a,b))=lcd::clip_rows(y,y+g.h-1) else{return};
    if x<0 || y<0 || x+g.w>480 || b>=320{return}
    let mut row=[0u8;120];
    let lut=sf::ramp(fg,bg);
    let n=g.w as usize/4;
    lcd::set_window(x as u16,a as u16,(x+g.w-1)as u16,b as u16);
    for yy in a..=b{
        read(g.off+(yy-y)as usize*n,&mut row[..n]);
        let mut out=lcd::row_out(yy,x);
        for &p in &row[..n] {
            for s in [0,2,4,6]{out.px(lut[((p>>s)&3)as usize*5]);}
        }
    }
}

// Prefer a complete phrase. When a value changes (rows, rate, tap position,
// file size...), translate its labels and retain the original number/unit.
#[inline(never)]
fn run(f:Font,r:Rect,mut t:&str,fg:u16,bg:u16,spacing:i8)->i16{
    let mut pen=0;
    let small=f.0==sf::F14.0;
    while !t.is_empty(){
        let mut word=t;
        let found=loop {
            if let Some(g)=lookup(word,small){break Some(g)}
            if let Some((s,_))=word.rsplit_once(' '){word=s.trim_end_matches(' ')}else{break None}
        };
        let w=if let Some(g)=found{g.w}else{sf::text_width(f,word,spacing)};
        if r.w>0 && pen+w<=r.w {
            if let Some(g)=found {
                bitmap(g,r.x+pen,r.y+(r.h-g.h)/2,fg,bg);
            }else{
                sf::glyphs(f,rect(r.x+pen,r.y,w,r.h),word,fg,bg,1,spacing);
            }
        }
        pen+=w;
        t=t[word.len()..].trim_start_matches(' ');
        if !t.is_empty(){pen+=if small{4}else{6};}
    }
    pen
}
pub fn text_width(f:Font,t:&str,s:i8)->i16{
    if !ready(){return sf::text_width(f,t,s)}
    run(f,rect(0,0,0,0),t,0,0,s)
}
#[inline(never)]
#[cfg_attr(target_os="none",link_section=".text.a2.wdglyphs")]
pub fn glyphs(f:Font,mut r:Rect,t:&str,fg:u16,bg:u16,a:u8,s:i8){
    if !lcd::rows_hit(r.y,r.y+r.h-1)||t.is_empty(){return}
    if !ready(){return sf::glyphs(f,r,t,fg,bg,a,s)}
    let mut f=f;
    let mut w=text_width(f,t,s);
    if w>r.w || r.h<20{f=sf::F14;w=text_width(f,t,s);}
    #[cfg(not(target_os="none"))]
    if w>r.w{eprintln!("TW overflow {t:?} width {w} > {} at {},{}",r.w,r.x,r.y);}
    if w>r.w {return sf::glyphs(f,r,t,fg,bg,a,s)}
    r.x+=match a{0..=2=>0,3..=5=>r.w-w,_=>(r.w-w)/2};
    run(f,r,t,fg,bg,s);
}
#[cfg_attr(target_os="none",link_section=".text.a2.wdlabel")]
pub fn label(f:Font,r:Rect,t:&str,fg:u16,bg:u16,a:u8,s:i8){
    if !lcd::rows_hit(r.y,r.y+r.h-1){return}
    lcd::fill_rect(r.x as u16,r.y as u16,r.w as u16,r.h as u16,bg);
    glyphs(f,r,t,fg,bg,a,s);
}

// Themed labels are 1-bit masks. Slots never straddle an SPI sector.
// The callers pass final panel colours (no second tint).
#[inline(never)]
#[cfg_attr(target_os="none",link_section=".text.a2.wdstamp")]
pub fn stamp(i:usize,x:u16,y:u16,fg:u16,bg:u16)->bool{
    if BANK.load(Relaxed)!=2 || !idle(){return false}
    let (w,h)=match i{
        0..=3=>(80,17),4..=6|9..=13=>(32,16),7..=8=>(48,16),
        14..=21=>(96,21),22..=25=>(64,20),26..=34=>(48,18),
        35..=37=>(64,18),_=>(96,20)
    };
    let Some((a,b))=lcd::clip_rows(y as i16,y as i16+h-1) else{return true};
    let mut mask=[0;256];
    let stride=w as usize/8;
    let n=(b-a+1)as usize*stride;
    let offset=pack::FIXED+(effective()as usize*48+i)*256;
    read(offset+(a as u16-y)as usize*stride,&mut mask[..n]);
    lcd::set_window(x,a as u16,x+w-1,b as u16);
    for byte in &mask[..n]{
        for bit in 0..8 {lcd::data(if byte&(1<<bit)!=0 {fg}else{bg})}
    }
    true
}