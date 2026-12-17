//! Read-only, main-loop-only WDR6 assets. No I/O from interrupts.
//! Resolve the FAT chain once at startup. An I/O error or mismatched page
//! disables the entire asset until explicitly reopened. Busy is transient.
use crate::{calbackup, diskbuf, dragon_data::{CRC, HEADER, PAGES, PAL, POSES}, lcd};
use core::sync::atomic::{AtomicBool, Ordering::Relaxed};

const _: () = assert!(POSES == 10 && PAGES == 250);
const BLOCK: usize = 4096;
static OK: AtomicBool = AtomicBool::new(false);
#[cfg_attr(target_os = "none", link_section = ".sram_bss")]
static mut MAP: [u16; PAGES] = [0; PAGES];
include!("skin.rs");

// Only the main loop touches these statics. No borrowed disk, scratch or
// progress reference escapes a step. A pose is finished before advancing.
#[derive(Clone, Copy)]
struct Progress {
    pose: u8,
    next: u8,
    face: u8,
    eye: u8,
    accent: bool,
    effect:u8, clean:u8, last:u8, lift:u8, half:u8,
}
const EMPTY: Progress = Progress { pose: 255, next: 16, face: 255, eye: 0, accent:false, effect:0, clean:0, last:0, lift:0, half:0 };
static mut PROGRESS: Progress = EMPTY;

pub fn ready() -> bool {
    OK.load(Relaxed)
}

pub fn invalidate() {
    OK.store(false, Relaxed);
}

pub fn reset() {
    // SAFETY: main loop only; progress is copied by value.
    unsafe { PROGRESS = EMPTY; }
}

#[inline(never)]
pub(crate) fn available() -> bool {
    diskbuf::art_free() && !lcd::in_strip() && !crate::msc::HOST_WRITING.load(Relaxed)
        && !crate::spiflash::chip_busy()
}

/// Called once after SPI initialization, with no disk references outstanding.
/// Reuses the read handle also used by vwrite (same main-loop disk lock).
#[inline(never)]
pub fn open() -> bool {
    invalidate();
    unsafe { CUSTOM = 0; BASE_READY=false; }
    reset();
    if !available() {
        return false;
    }
    let disk = crate::upload::spi();
    if disk.block_count() != 4096 {
        return false;
    }
    // SAFETY: only opened by the main loop outside any page/step call.
    let map = unsafe { &mut *core::ptr::addr_of_mut!(MAP) };
    let Some((base, 1, size, PAGES)) = calbackup::chain_of(disk, b"WDANIM  DAT", map) else {
        return false;
    };
    if size != (PAGES * BLOCK) as u32 || base == 0 || base >= 4096 {
        return false;
    }
    for i in 0..PAGES {
        let c = map[i] as u32;
        if c < 2 || c >= 4096 || base + c - 2 >= 4096 {
            return false;
        }
        let block = (base + c - 2) as u16;
        if map[..i].contains(&block) {
            return false;
        }
        map[i] = block;
    }
    let h = &mut diskbuf::blocks()[0];
    if !disk.read_block(map[0] as u32, h) || &h[..4] != b"WDR6"
        || h[4..8] != (0x10000 | PAGES as u32).to_le_bytes()
        || h[4092..] != HEADER.to_le_bytes() || calbackup::crc32(&h[..4092]) != HEADER {
        return false;
    }
    load_skin(disk,map);
    OK.store(true, Relaxed);
    true
}

/// Borrow one data page (absolute file index, excluding header zero).
///
/// # Safety
/// Main loop only. No live disk, FFT, strip or scratch borrow on entry.
/// End this borrow BEFORE any further arena/disk operation (including
/// another page), calling back into application code, or returning to poll.
#[inline(never)]
pub unsafe fn page(id: usize) -> Option<&'static [u8; BLOCK]> {
    if id == 0 || id >= PAGES || !ready() || !available() {
        return None;
    }
    // SAFETY: map is initialized by open(), immutable until next open().
    let lba = unsafe { MAP[id] };
    let (p,cache)=claim();
    let check=match skin_slot(id) {
        Some(k) if custom()=>unsafe { SKIN_CRC[k-1] },
        _=>CRC[id-1]
    };
    if !crate::upload::spi().read_block(lba as u32, p) || calbackup::crc32(p) != check {
        invalidate();
        return None;
    }
    // The fixed upper body comes from pose A0 or H0. Populate the
    // volatile cache while streaming those exact CRC-verified strips.
    let h=id>=165;
    let band=id.wrapping_sub(if h {165}else{10});
    if band<5 {
        let tag=(h as u8)<<7;
        unsafe{
            if CACHE & 128 != tag { CACHE=tag }
            CACHE |= 1<<band;
        }
        for y in 0..16 {
            let row=16*band+y;
            let i=y*256+104-row/2;
            cache[row*100..row*100+100].copy_from_slice(&p[i..i+100]);
        }
    }
    Some(p)
}

// Main loop only. No pointer or mutable borrow survives the current slice.
// Only the populated rows (bit 0..4) of this outfit (bit 7) may be sampled.
static mut CACHE:u8=0;
static mut TOKEN:u32=0;
#[inline(never)]
fn claim()->(&'static mut [u8;BLOCK], &'static mut [u8]){
    let (ok,b)=unsafe{diskbuf::art_take(&mut *core::ptr::addr_of_mut!(TOKEN))};
    if !ok {unsafe{CACHE=0}}
    let (front,back)=b.split_at_mut(1);
    (&mut front[0],back.as_flattened_mut())
}

type Clip = (u16, u16, u16, u16);

/// Visible HOLD pixels, with an exclusive right edge. Same mask for the
/// foreground and the moving portrait, including at the four corners.
#[inline(never)]
pub fn hold_span(y:u16) -> (u16,u16) {
    let d = match (y-207).min(242-y) {0=>6,1=>4,2=>3,3=>2,4|5=>1,_=>0};
    (431+d,467-d)
}

// Use the same 36 px rounded mask for the two controls. The hanger
// sits 42 px above HOLD, with 6 px of the moving portrait between them.
#[inline(never)]
pub fn control(index:u8,changed:bool) {
    static ICON:[[u16;12];5]=[
        [0,0,0x198,0x198,0x198,0x198,0x198,0x198,0x198,0x198,0,0],
        [0,0x100,0x1c0,0x1f0,0x1fc,0x1ff,0x1ff,0x1fc,0x1f0,0x1c0,0x100,0],
        [0,0,0x733,0x8b3,0x8b3,0xfb3,0x8b3,0x8b3,0x8b3,0x8b3,0,0],
        [0,0,0x710,0x898,0x89e,0xf9f,0x89f,0x89e,0x898,0x890,0,0],
        [0x0e0,0x110,0x110,0x020,0x040,0x060,0x198,0x606,0x801,0x801,0xfff,0],
    ];
    let dy=if index==4 {42}else{0};
    let icon=&ICON[index as usize];
    let (bg,fg)=if changed {(pick(),paper())}else{(color(0x3108),color(0xddff))};
    for y in 207..243u16 {
        let (l,r)=hold_span(y);
        lcd::set_window(l,y-dy,r-1,y-dy);
        let bits=icon.get((y.wrapping_sub(213)/2) as usize).copied().unwrap_or(0);
        for x in l..r {
            lcd::data_panel(if bits & 0x800u16.wrapping_shr((x.wrapping_sub(437)/2) as u32)!=0 {fg}else{bg})
        }
    }
}

/// Absolute panel coordinates, exclusive high bounds. Skip both controls
/// during the initial portrait, outfit changes and effect cleanup.
#[inline(never)]
fn draw(p: &[u8], x: u16, y: u16, w: u16, h: u16, clip: Clip, mask: bool) {
    let pal=portrait_palette();
    let left = clip.0.max(x).max(263);
    let right = clip.2.min(x + w).min(480);
    let top = clip.1.max(y);
    let bottom = clip.3.min(y + h).min(255);
    for row in top..bottom {
        let mut a = if row<34 {left.max(310)} else {left};
        let right=if row<34 {right.min(412)} else {right};
        while a < right {
            let mut b = right;
            // Keep the common face rectangle intact while streaming a new pose.
            // Restore its upper/lower borders from the strips, then commit the
            // complete patch in one LCD pass. First entrance uses the full body.
            if w==256 && mask && (87..139).contains(&row) {
                if a<326 {b=b.min(326)} else if a<398 {a=398;continue}
            }
            let button_row=if row<201 {row+42}else{row};
            if (207..243).contains(&button_row) {
                let (lo,hi) = hold_span(button_row);
                if a < lo {
                    b = b.min(lo);
                } else if a < hi {
                    a = hi;
                    continue;
                }
            }
            let i = ((row-y)*w + a-x) as usize;
            lcd::set_window(a, row, b - 1, row);
            for &index in &p[i..i+(b-a) as usize] {
                lcd::data_panel(pal[index as usize]);
            }
            a = b;
        }
    }
}

/// One verified 4 KiB page at most. Faces 0..15 are A through P,
/// 16..27 are the half/closed pairs for B,E,F,M,N,O.
#[inline(never)]
pub fn step(pose: u8, face: u8, clip: Clip) -> bool {
    if !ready() || pose as usize >= POSES || face >= 28 {return false}
    // SAFETY: only touched on the main loop. Each read ends before another
    // arena owner is called. No slice or state reference survives the call.
    let mut s = unsafe { PROGRESS };
    if s.face!=255 && s.eye!=face {
        let id = match face {0=>248,1..=15=>80+face as usize,_=>220+face as usize};
        let Some(p)=(unsafe{page(id)}) else{return ready()};
        draw(p,326,87-(s.face%5) as u16,72,56,clip,false);
        s.eye=face;
    } else {
        if s.next==16 {
            if pose==s.pose {return true}
            s=Progress {pose, next:0, face:s.face, eye:s.eye, ..EMPTY};
        }
        let id=if s.pose<5 {1}else{76} + 16*s.pose as usize + s.next as usize;
        let Some(p)=(unsafe{page(id)}) else{return ready()};
        let mask=s.eye!=0 || s.pose==5;
        draw(p,224,16*s.next as u16,256,16,clip,mask);
        if s.next==5 {s.face=255}
        if s.next==8 {
            s.face=s.pose;
            if mask {s.eye=255}
        }
        if s.next==15 {control(4,s.pose==5)}
        s.next+=1;
    }
    unsafe { PROGRESS=s; }
    true
}

pub fn accent_ready(effect:u8)->bool {
    // Main-loop only. Don't draw during a transfer or under a strip.
    let mut s=unsafe{PROGRESS};
    if s.next!=16 || s.face==255 || s.clean!=0 || s.effect!=effect || s.accent || !ready() || lcd::in_strip(){return false}
    s.accent=true;
    unsafe{PROGRESS=s};
    true
}

// 25 Hz at most. 110 steps in 4.4 seconds, same timing as the five WD6
// poses. Smoothstep from 0 to 3.5 panel pixels in units of 1/32 pixel.
// Work in a small, slanted shoulder region. The head and hands stay put.
#[inline(never)]
pub fn breathe(tick:u8,pose:u8,face:u8,effect:u8)->bool {
    let mut s=unsafe{PROGRESS};
    if tick>=110 || !matches!(pose,0|5) || face>=28 || !ready(){return false}
    if s.next!=16 || s.pose!=pose || s.eye!=face {
        return step(pose,face,(263,0,480,255))
    }
    let base=if pose==0 {1}else{156};
    // Clear only the side bands previously used by the effect, never
    // repaint the eyes, blink state, cached torso, HOLD or readout.
    if s.effect!=effect {
        if s.accent && s.effect!=0 {
            s.clean=2;
            s.last=if s.effect>=64 {5}else{match s.effect&15 {5=>8,7=>14,_=>5}};
        }
        s.accent=false;
        s.effect=effect;
    }
    let i=tick.min(110-tick) as u32;
    let amp = if custom(){(unsafe { BREATHE as u32 })*28}else{112};
    let lift=((i*i*(165-2*i)*amp+83187)/166375) as u8;
    // Finish a pending lower half before servicing the decoration.
    // Allow at least one cleanup strip per completed motion frame.
    if s.clean!=0 && (s.half==2 || (s.half==0 && s.lift==lift)) {
        let band=s.clean;
        let Some(p)=(unsafe{page(base+band as usize)}) else{return ready()};
        for (left,right) in [(263,if band>=12 {289}else{300}),(440,480)] {
            draw(p,224,band as u16*16,256,16,(left,34,right,239),false)
        }
        s.half=0;
        s.clean=if band>=s.last {0}else{band+1};
    }else{
        if s.half==1 || s.lift!=lift {
            if !available(){return ready()}
            let (_,c)=claim();
            let tag=if pose==0 {0}else{128};
            let cached=unsafe{CACHE};
            if cached!=tag|31 {
                // A transfer, strip or FFT used the arena. Rehydrate one
                // verified page per poll instead of trusting any stale byte.
                let band=if cached&128==tag {(!cached).trailing_zeros() as usize}else{0};
                let _=unsafe{page(base+9+band)};
                return ready()
            }
            // Freeze phase across both halves. Skip any missed display
            // deadlines rather than replay them in the measurement loop.
            let (a,b)=if s.half==0 {s.lift=lift; (0,40)}else{(40,80)};
            torso(c,a,b,s.lift as u32);
            s.half=if s.half==0 {1}else if s.clean!=0 {2}else{0};
        }
    }
    unsafe{PROGRESS=s}
    true
}

// Interpolate adjacent source rows in RGB565. Five spacer bits permit
// three independent rounded channels without expanding to a frame buffer.
#[inline(never)]
fn mixed(a:u16,b:u16,f:u32)->u16{
    let spread=|v:u16| (v as u32*65537)&0x07e0f81f;
    let sum=spread(a)*(32-f)+spread(b)*f+0x02008010;
    let v=(sum>>5)&0x07e0f81f;
    (v | v>>16) as u16
}

#[inline(never)]
fn torso(c:&[u8],start:usize,end:usize,lift:u32){
    let pal=portrait_palette();
    for y in start..end {
        let row=144+y as u16;
        let left=328-(y/2) as u16;
        // The largest animated x coordinate is 427. HOLD starts at x=431.
        let right=left+100;
        let amount=(lift*y.min(79-y).min(30) as u32+15)/30;
        lcd::set_window(left,row,right-1,row);
        for j in 0..(right-left) as usize {
            let frac=(amount*j.min(99-j).min(16) as u32+8)>>4;
            let sy=y+(frac>>5) as usize;
            let i=sy*100+j+sy/2-y/2;
            let a=pal[c[i] as usize];
            let f=frac&31;
            let v=if f==0 {a}else{mixed(a,pal[c[i+100+(sy&1)] as usize],f)};
            lcd::data_panel(v);
        }
    }
}
