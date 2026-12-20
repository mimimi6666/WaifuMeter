//! WDR4 live main DMM digits. See iv-font.cjs for the four 4 KiB masks.
//! The firmware's fmt7 supplies the final reading, including its optional
//! eighth cell, uncertainty cut-off and provisional/overload placeholders.
use crate::{dragon_art, lcd};

#[inline(always)]
fn half(a: u16, b: u16) -> u16 {
    (a & b) + (((a ^ b) & 0xf7de) >> 1)
}

// 2-bit coverage (low bits first); only x is compressed for long readings.
// Share a single renderer across digits and unit glyphs.
#[inline(never)]
fn mask(data: &[u8], x: u16, y: u16, sw: u16, w: u16, h: u16, fg: u16, bg: u16) {
    let mid = half(fg, bg);
    let palette = [bg, half(bg, mid), half(fg, mid), fg];
    lcd::set_window(x, y, x+w-1, y+h-1);
    let step = ((sw as u32) << 8) / w as u32;
    for line in 0..(h as usize) {
        let mut off = step / 2;
        for _ in 0..w {
            let px = data[line*(sw as usize/4) + (off >> 10) as usize] >> ((off >> 7) & 6);
            lcd::data_panel(palette[(px & 3) as usize]);
            off += step;
        }
    }
}

#[inline(always)]
fn symbol(base: usize, unit: &str, x: u16, fg: u16, bg: u16) -> bool {
    let mut key = [0; 4];
    if unit.is_empty() || unit.len()>4 { return false; }
    key[..unit.len()].copy_from_slice(unit.as_bytes());
    for id in base+2..base+4 {
        // SAFETY: main loop only. No further disk/arena operation during this borrow.
        let Some(p) = (unsafe { dragon_art::page(id) }) else { return false };
        for item in p.chunks_exact(10) {
            if item[0]==0 { break; }
            if item[..4] != key { continue; }
            let (y, w, h) = (item[5] as u16, item[6] as u16, item[7] as u16);
            let o = u16::from_le_bytes([item[8],item[9]]) as usize;
            if item[4] as u16 != x || x+w>261 || y<98 || y+h>162 || w&3!=0 || w==0 || h==0 {
                return false;
            }
            let Some(a) = p.get(o..o+(w*h/4) as usize) else { return false };
            mask(a,x,y+7,w,w,h,fg,bg);
            return true;
        }
    }
    false
}

/// Paint x=24..260, y=105..168 inclusive. Unit offsets in WDANIM are unchanged.
/// Empty prev forces a redraw, required whenever the unit, colours, grey
/// cut-off, page or background change. Invalidate the cache on false.
#[inline(never)]
pub fn draw(base: usize, t: &str, prev: &str, unit: &str, fg: u16, accent: u16,
            bg: u16, grey: u8, low: u16) -> bool {
    let width: u16 = match unit.bytes().filter(|b| b & 0xc0 != 0x80).count() {
        1=>203, 2=>188, _=>177,
    };
    let old = prev.as_bytes();
    let mut full = t.len()!=old.len();
    if t.len()>8 { return false; }
    let mut span = 0u16;
    let mut ids = [255u8; 8];
    for (i,c) in t.bytes().enumerate() {
        let id = match c {
            b'0'..=b'9'=>c-b'0', b'O'=>0, b'.'=>10, b'-'=>11, b'+'=>12,
            b'L'=>13, b' '=>255, _=>return false,
        };
        span += match id { 255=>0, 10=>17, _=>39 };
        let p = old.get(i).copied().unwrap_or(0);
        if c!=p && (c==b'.'||p==b'.'||c==b' '||p==b' ') { full=true; }
        ids[i]=id;
    }
    if span<8 { return false; }
    if full {
        lcd::fill_rect(24,105,if prev.is_empty() {237} else {width+6},64,bg);
        if prev.is_empty() && !symbol(base,unit,30+width,accent,bg) { return false; }
    }
    let nominal = span-7;
    let w = width.min(if nominal==71 {86} else {nominal});
    let start = 24 + (width-w)/2;
    // Read each changed page at most once, even when alternating between
    // glyph groups. Unchanged cells need neither an SPI read nor LCD writes.
    for group in 0..2 {
        let mut page = None;
        let mut at = 0;
        for (i,&id) in ids.iter().enumerate() {
            if id==255 { continue; }
            let dot = id==10;
            let pos = at;
            at += if dot {17} else {39};
            if id/7!=group || (!full && old.get(i)==t.as_bytes().get(i)) { continue; }
            if page.is_none() {
                // SAFETY: main loop only, single read per iteration of the
                // outer loop. Only LCD calls take place while p is live.
                page=unsafe {dragon_art::page(base+group as usize)};
            }
            let Some(p)=page else { return false };
            let off = (id%7) as usize*576;
            let x = start + pos*w/nominal;
            let gw = (if dot {14} else {36})*w/nominal;
            mask(&p[off..off+576], x,105,36,gw,64, if i>=grey as usize {low} else {fg},bg);
        }
    }
    true
}
