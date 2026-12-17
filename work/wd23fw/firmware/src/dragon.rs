//! White dragon compact multimeter skin. Asset failures always leave the
//! native menu / meter available. No sampled values are in the artwork.
use crate::{dragon_art as art, dragon_data as data, lcd, stockfont as sf, ui, dmm::Reading};
use sf::rect;
use ui::zh::stamp as word;
use crate::dragon_art::color as tint;
const INK: u16 = 0x1064;
const TEXT: u16 = 0xffdf;
const LILAC: u16 = 0xddff;

#[derive(Default)]
pub struct Skin {
    pub active: bool,
    pub csv_pending: bool,
    pub csv_toggle: bool,
    pub menu: bool,
    pub detail: bool,
    pub ohm_on: bool,
    head: u8,
    held: u8,
    prev: [u8;8],
    grey: u8,
    old_unit: &'static str,
    auto: u8,
    range: i8,
    mode: u8,
    last_prov: bool,
    stats: [u32;3],
    trend_on: bool,
    plot_valid: bool,
    plot_at: u32,
    avg: [u8;16],
    last_dec: u8,
    pub tone: u8,
    last_tone: u8,
    last_ol: bool,
    cap_line: bool,
    hint: u8,
    stamp:u32, face:u8, taps:u8, contact:bool,
    was_mode:u8, was_held:u8,
    fx:u8, bond:u8, sub:u8, was_sub:u8, supply:u8, pub pins:u8, last_beep:bool,
    steady:u8, pub shot:bool, pub outfit:bool,
}

// All asset users are synchronous and only called outside disk jobs,
// strip drawing, DMA or interrupt code. End each borrow before page().
#[inline(never)]
fn tile(id: usize, x: u16, y: u16, w: u16, h: u16) -> bool {
    let mut left = w as usize * h as usize;
    let mut idx = id;
    while left > 0 {
        let Some(p) = (unsafe { art::page(idx) }) else { return false };
        if id == idx {
            lcd::set_window(x,y,x+w-1,y+h-1);
        }
        let n = left.min(4096);
        for &v in &p[..n] {
            let c = if id==100 {art::portrait_palette()[v as usize]} else {art::sprite(data::PAL[v as usize])};
            lcd::data_panel(c);
        }
        left -= n;
        idx += 1;
    }
    true
}

#[inline(never)]
pub fn caption(id: u8, x: u16, y: u16) -> bool {
    if word(14+id as usize,x,y,tint(LILAC),tint(INK)){return true}
    let Some(p) = (unsafe { art::page(150+id as usize/2) }) else {return false};
    lcd::set_window(x,y,x+95,y+20);
    let offset = (id as usize % 2)*2048;
    for &v in &p[offset..offset+96*21] {
        lcd::data_panel(art::sprite([INK,0x5230,0x9c58,LILAC][v as usize/64]));
    }
    true
}

pub fn home() -> bool {
    if !tile(100,0,0,480,320){return false}
    // The legacy and custom home raster both have a fixed model badge.
    sf::label(sf::SC_F20,rect(191,16,69,25),crate::ident::model_name(),LILAC,INK,8,0);
    for i in 0u16..6{
        let (x,y)=if i<4 {(61,74+49*i)}else{(27+(i-4)*124,277)};
        // Home art can be baked with a different palette than the DMM.
        // Sample the plain left inset, not a theme role or the old glyphs.
        let n=(y as usize+10)*480+x as usize-5;
        let Some(p)=(unsafe{art::page(100+(n>>12))}) else{return false};
        let bg=art::portrait_palette()[p[n&4095]as usize];
        let fg=tint(if i==0 {INK}else{TEXT});
        if !word(38+i as usize,x,y,fg,bg){break}
    }
    true
}

// Columns, top bit of the drawing in bit zero. In order: DC, AC,
// AC+DC, automatic coupling (AC/DC), and the ohm ON indicator.
#[cfg_attr(target_os="none",link_section=".rodata.cold.wd8")]
static MARKS:[[u16;26];5]=[
    [0x0000,0x0000,0x0630,0x0630,0x0630,0x0630,0x0630,0x0630,0x0030,0x0030,0x0630,0x0630,0x0630,0x0630,0x0630,0x0630,0x0030,0x0030,0x0630,0x0630,0x0630,0x0630,0x0630,0x0630,0x0000,0x0000],
    [0x0000,0x0000,0x01c0,0x00e0,0x0070,0x0038,0x0018,0x0018,0x0018,0x0038,0x0070,0x00e0,0x03c0,0x0700,0x0e00,0x1c00,0x1800,0x1800,0x1800,0x1c00,0x0e00,0x0700,0x0380,0x0180,0x0000,0x0000],
    [0x0000,0x0000,0xcc38,0xcc1c,0xcc0c,0xcc0e,0xcc06,0xcc06,0x0c06,0x0c0e,0xcc1c,0xcc38,0xcc30,0xcc70,0xcce0,0xcdc0,0x0d80,0x0d80,0xcd80,0xcdc0,0xccc0,0xcce0,0xcc70,0xcc30,0x0000,0x0000],
    [0x0038,0x001c,0x000c,0x000c,0x001c,0x0078,0x00e0,0x00c0,0x80c0,0xe0e0,0x7870,0x1e30,0x0780,0x01e0,0x6678,0x661f,0x6607,0x0600,0x0600,0x6600,0x6600,0x6600,0x0600,0x0600,0x6600,0x6600],
    [0x0000,0x0000,0x0000,0x07e0,0x0ff0,0x1818,0x1818,0x1818,0x1818,0x1818,0x0ff0,0x07e0,0x0000,0x1ff8,0x1ff8,0x0070,0x01e0,0x0780,0x0e00,0x1ff8,0x1ff8,0x0000,0x0000,0x0000,0x0000,0x0000],
];

// Selected key follows the actual control setting, even before the first
// sample. Other keys show what a tap enters. On the power page only,
// mode is 255 and sub uses the power meter's COUP_* encoding.
#[inline(never)]
pub fn keys(mode:u8, sub:u8, mem:u8, on:bool)->bool {
    use crate::dmm::{button_of,submem,pw};
    let power=mode==255;
    let sel=if power {6} else {button_of(mode) as usize};
    let h=53;
    let y0=261;
    for i in 0..7 {
        let mark=match i {
            0|1=>submem::btn_coupling(mem,i==1,mode,sub),
            2 if on=>4,
            6 if !power || sub==pw::COUP_DC=>0,
            6 if sub==pw::COUP_AC=>1,
            6=>2,
            _=>5,
        };
        let x=7+67*i as u16;
        let picked=sel==i;
        // Dynamic symbols follow the fixed icons. The caption has its
        // own theme color, with a common dark ink on the selected button.
        let (fg,bg)=if picked {(tint(INK),art::pick())}else{(tint(0xde3c),tint(0x3108))};
        let text=if picked {fg}else{tint(TEXT)};
        let Some(p)=(unsafe{art::page(138+i)}) else{return false};
        lcd::set_window(x,y0,x+63,y0+h-1);
        for row in 0..h as usize {
            let top=mark<5 && (8..24).contains(&row);
            for j in 0..64 {
                let c=if top && (30..56).contains(&j) {
                    if MARKS[mark as usize][j-30]>>(row-8)&1!=0 {fg}else{bg}
                }else{
                    let col=if top && (6..30).contains(&j) {j+14} else {j};
                    let c=data::PAL[p[row*64+col] as usize];
                    if !picked {art::sprite(c)} else if (4..13).contains(&(c>>11)) {bg}else{fg}
                };
                lcd::data_panel(c);
            }
        }
        // Stamp just the visible caption, before borrowing the fallback page.
        let slot=match i {
            4 if submem::btn_cont_diode(mem,mode)==11=>33,
            5 if submem::btn_hz_temp(mem,mode)==15=>34,
            _=>26+i,
        };
        let translated=word(slot,x+8,y0+30,text,bg);
        if slot<33 {continue}
        let Some(p)=(unsafe{art::page(249)}) else{return false};
        for row in 0..if translated {1}else{2} {
            let (k,dy,ink)=if row==0 {(slot-29,6,fg)}else{((slot-33)*3,30,text)};
            lcd::set_window(x+5,y0+dy,x+58,y0+dy+17);
            for y in 1..19 {
                for j in 5..59 {
                    let v=p[k*160+y*8+j/8];
                    lcd::data_panel(if v>>(j&7)&1!=0 {ink}else{bg});
                }
            }
        }
    }
    true
}


/// Identical touch targets on the portrait and power pages.
#[inline(never)]
pub fn key_hit(x:u16,y:u16)->Option<usize>{
    if (258..318).contains(&y) && (6..475).contains(&x) {
        Some(((x-6)/67) as usize)
    } else {None}
}

pub fn menu_hit(x:u16, y:u16) -> Option<usize> {
    if (14..259).contains(&x) && (61..257).contains(&y) && (y-61)%49<47 {
        let i=(y-61)/49;
        Some(if i==3 {4} else {i as usize})
    } else if (264..311).contains(&y) {
        if (15..134).contains(&x) {Some(5)} else if (139..258).contains(&x) {Some(3)} else {None}
    } else {None}
}

pub fn title(mode:u8) -> u8 {
    match mode {
        1|3=>0, 0|2=>1, 7..=9=>2, 4..=6=>3, 10=>4, 14=>5,
        11..=13=>mode-5, 15=>9, _=>255
    }
}

// WD6: the extra caption masks are a verified, read-only SPI page.
#[inline(never)]
fn label(index:usize,x:u16,y:u16,fg:u16,bg:u16)->bool {
    if word(22+index,x,y,tint(fg),tint(bg)){return true}
    let Some(extra)=(unsafe{art::page(249)}) else{return false};
    lcd::set_window(x,y,x+63,y+19);
    let begin=index*160;
    for &byte in &extra[begin..begin+160] {
        for bit in 0..8 {lcd::data_panel(tint(if byte & (1<<bit)!=0 {fg}else{bg}))}
    }
    true
}

impl Skin {
    pub fn matches(&self,r:&Reading)->bool {
        self.old_unit==r.main.unit && self.head==title(r.mode)
    }
    #[inline(never)]
    pub fn begin(&mut self, mode:u8, sub:u8, mem:u8) -> bool {
        let head=title(mode);
        if !art::ready() || self.detail || head==255 {return false}
        self.head=head;
        self.sub=sub&3;
        self.steady=0;
        self.held=255;
        self.mode=255;
        BAR_POS.store(255,core::sync::atomic::Ordering::Relaxed);
        self.tone=0;
        self.last_tone=255;
        self.cap_line=false;
        self.hint=0;
        self.old_unit="";
        self.csv_pending=false;
        art::reset();
        lcd::fill_rect(0,0,480,320,INK);
        lcd::fill_rect(294,0,186,34,ui::BAR);
        if !tile(145,0,0,294,34) || (sub<2 && head<6 && !caption(head,33,if head==4 {71}else{57})) {return false}
        if word(35,48,11,tint(TEXT),tint(0x3969)){
            lcd::fill_rect(118,9,174,22,INK);
            word(36,126,11,tint(LILAC),tint(INK));
            word(37,215,11,tint(LILAC),tint(INK));
        }
        self.stats_layout();
        if head>=6 && !label(head as usize-6,24,71,LILAC,INK){return false}
        keys(mode,sub,mem,self.ohm_on)
    }

    /// The discharge/noise line follows the live input, including during HOLD.
    pub fn cap_status(&mut self, aux: Option<crate::dmm::Val>){
        if let Some(v)=aux {
            if v.unit==crate::dmm::CAP_NOISE_UNIT {ui::cap_noise_label()}
            else {ui::cap_discharge_label(v.v,v.unit==crate::dmm::CAP_CHG_UNIT,true)}
        } else if self.cap_line {lcd::fill_rect(8,36,223,30,INK)}
        self.cap_line=aux.is_some();
    }

    pub fn sensor(&self,tag:&str){
        sf::label(sf::F14,rect(14,36,243,30),tag,ui::DIM,INK,1,0);
    }
    // Keep the live input hint visible even after the original toast
    // closes. Rows 190..204 are reserved above the statistics strip.
    pub fn hint(&mut self, a:crate::sentinel::Alert) {
        if self.hint==a as u8 {return}
        self.hint=a as u8;
        sf::label(sf::F14,rect(190,190,71,15),a.badge(),if a==crate::sentinel::Alert::Fuse {LILAC}else{0xfd20},INK,8,0);
    }
    #[inline(never)]
    pub fn hold(&mut self, hold:u8)->bool{
        if self.held==hold {return true}
        if hold>3 {return false}
        // Flush any points waiting for the 200 ms refresh before freezing.
        if hold==1 {self.plot_valid=false;}
        // Pause/play and automatic wait/held. No asset read for HOLD.
        art::control(hold,hold&1!=0);
        self.held=hold;
        true
    }

    #[inline(never)]
    fn components(&self, r:&Reading){
        for (i,a) in [r.aux1,r.aux2].into_iter().enumerate() {
            let mut t=crate::scope_ui::Txt::new(if i==0 {"AC "}else{"DC "});
            if let Some(v)=a {
                let mut b=[0u8;16];
                t.push(crate::meter::text(&mut b,&v));
                ui::ascii_unit(v.unit,&mut t);
            }else{t.push("--")}
            let t=t.as_str();
            let font=if sf::text_width(sf::SC_F20,t,-1)>125 {sf::SC_F16}else{sf::SC_F20};
            sf::label(font,rect(7+i as i16*129,37,125,26),t,if r.prov{ui::DIM}else{LILAC},INK,8,-1);
        }
    }

    // Preserve fmt7, calibration, decimal precision, and accuracy shading.
    #[inline(never)]
    pub fn value(&mut self, r:&Reading, hold:u8, acc:Option<ui::Acc>)->bool{
        let next=title(r.mode);
        if (self.head!=next && !(r.parts() && next<4 && self.head/2==next/2)) || r.power.is_some()
            || !matches!(r.alert,crate::sentinel::Alert::None|crate::sentinel::Alert::Fuse|crate::sentinel::Alert::Ac|crate::sentinel::Alert::Dc) || !self.hold(hold) {return false}
        // Main digits are SPI masks. While the logger owns the arena,
        // coalesce display requests only. App::tick retries the latest
        // shown reading on release, even in HOLD or with no new sample.
        self.csv_pending=crate::csvlog::writing();
        if self.csv_pending {return true}
        self.head=next;
        if r.parts() {self.components(r)}
        let v=&r.main;
        let mut bytes=[0u8;16];
        let (s,_,ext)=ui::fmt7(&mut bytes,v,true);
        let ulps=acc.and_then(|a| ui::acc_ulps(r,a));
        let grey=if ulps.is_some(){ui::acc::grey_from(s.as_bytes(),ulps).min(7) as u8}else{8};
        bytes[7]=ext.unwrap_or(b' ');
        let t=core::str::from_utf8(&bytes[..8]).unwrap_or("");
        if self.old_unit!=v.unit {self.plot_valid=false;}
        let prev=if self.grey==grey && self.old_unit==v.unit && self.last_prov==r.prov && self.last_tone==self.tone && self.last_ol==v.ol {
            core::str::from_utf8(&self.prev).unwrap_or("")
        }else{""};
        let fg=if r.prov {tint(ui::VALUE_PROV)} else if self.tone!=0 {ui::SHORT_FG} else if v.ol {0xfd20} else {art::value()};
        if !crate::dragon_num::draw(96,t,prev,v.unit,fg,tint(LILAC),tint(INK),grey,tint(ui::VALUE_LOW)) {return false}
        // Cosmetic once per page. Count matching displayed digits only;
        // this is independent of Meter's AutoHold criteria and acquisition.
        if self.steady<5 {
            self.steady=if hold==0 && !r.prov && !v.ol && self.tone==0 &&
                v.v.is_finite() && prev==t {self.steady+1}else{0};
        }
        self.prev.copy_from_slice(&bytes[..8]);
        self.old_unit=v.unit;
        self.grey=grey;
        self.last_prov=r.prov;
        self.last_ol=v.ol;
        if r.mode==12 {
            let mut buf=[0u8;16];
            let t=match r.aux2 {Some(aux) if aux.ol=>"OL",Some(aux)=>crate::dmm::format(&mut buf,aux.v,aux.dec),None=>"--"};
            let f=if sf::text_width(sf::F21,t,-1)>101 {sf::F14}else{sf::F21};
            sf::label(f,rect(129,36,101,30),t,TEXT,INK,4,-1);
            sf::label(sf::F21,rect(231,36,30,30),"Ω",LILAC,INK,8,0);
        }
        let a=r.auto as u8 + r.auto_plus as u8 * 2 + r.acdc as u8 * 4 + r.cpl_auto as u8 * 8;
        if (r.mode,r.range,a)!=(self.mode,self.range,self.auto) || self.last_tone!=self.tone {
            self.last_tone=self.tone;
            if matches!(r.mode,10..=12) {ui::test_current_label(r.mode,r.range,r.mode==10 && self.ohm_on);}
            self.mode=r.mode;
            self.range=r.range;
            self.auto=a;
            if r.parts(){
                let t=if r.acdc {"AC+DC"}else if r.is_ac() {"AUTO AC"}else{"AUTO DC"};
                sf::label(sf::SC_F20,rect(13,66,123,30),t,LILAC,INK,8,0);
            }
            let y=if self.head==4 || self.head>=6 || r.parts() {66} else {52};
            let (bg,fg,font,text)=if self.tone!=0{
                (ui::SHORT_BG,0xffff,sf::ASCII26,if self.tone==2 {"BEEP"}else{"SHORT"})
            }else{(ui::BTN,if r.auto {LILAC}else{0x87bb},sf::F21,ui::range_text(r))};
            sf::rbox(rect(142,y,119,30),7,bg,INK);
            sf::glyphs(font,rect(144,y,115,30),text,fg,bg,8,-1);
        }
        true
    }

}
include!("wd22_stats.rs");
static BAR_POS:core::sync::atomic::AtomicU8=core::sync::atomic::AtomicU8::new(255);
pub fn bar(r:&Reading) {
    let m=&r.main;
    let fs=crate::bargraph::mode_full_scale(r.mode,r.range,m.dec,m.unit);
    let f=crate::bargraph::frac(m.v,fs,m.ol);
    let n=(f.unwrap_or(0.0).abs()*228.0) as u16;
    let pos=if f.is_some(){n as u8}else{254};
    let prev=BAR_POS.swap(pos,core::sync::atomic::Ordering::Relaxed);
    if prev==pos {return}
    // The whole page was cleared on entry. Only a previous pointer can
    // protrude above or below the track, which is fully painted below.
    if prev<=228 {lcd::fill_rect(22+prev as u16,179,4,10,INK)}
    lcd::fill_rect(24,182,228,4,ui::BTN);
    if n!=0 {lcd::fill_rect(24,182,n,4,LILAC)}
    if f.is_some() {lcd::fill_rect(22+n,179,4,10,TEXT)}
}

include!("wd6_motion.rs");
