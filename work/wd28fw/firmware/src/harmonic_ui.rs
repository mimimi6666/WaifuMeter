//! WD28. Full-screen inspector on the isolated DMM Wave stream.
//! Never joins the voltage and current paths. Percent is relative to H1.
use crate::{lcd,stockfont::{self as sf,rect,SC_F16,SC_F20,ASCII26},scope_ui::{Buf,fmt_v},harmonics::{Harmonics as Spectrum,READY,CLIPPED,NO_LOCK}};
const BG:u16=0x1064;
const SUB:u16=0xbd9b;
const LINE:u16=0x2928;
const KEY:u16=0x314a;
const WHITE:u16=0xffdf;
const ACC:u16=0xddff;
const CUR:u16=0x87bb;

// Overlay shares the FFT's TCM allocation. The next raw capture never
// overwrites either displayed curve, including while paused or saving CSV.
#[repr(C)]
pub struct Plot {
    pub raw:[f32;crate::harmonics::TAIL],
    measured:[u8;469],
    sine:[u8;469],
}
impl Plot {
    pub const EMPTY:Self=Self{raw:[0.;crate::harmonics::TAIL],measured:[0;469],sine:[0;469]};
    #[inline(never)]
    pub fn capture(&mut self,h:&Spectrum) {
        let peak=h.h1_peak_codes();
        let dt=(2.*9600./468.)/h.hz;
        let start=self.raw.len() as f32-h.rise-468.*dt;
        let mut max=peak;
        for &v in &self.raw { max=max.max(v.abs()); }
        let gain=72./max;
        for i in 0..=468 {
            let pos=start+i as f32*dt;
            let k=(pos as usize).min(self.raw.len()-2);
            let v=self.raw[k]+(self.raw[k+1]-self.raw[k])*(pos-k as f32);
            let reference=crate::fft::sin_i((i*2048+117)/234)*peak;
            self.measured[i]=(179.5-v*gain) as u8;
            self.sine[i]=(179.5-reference*gain) as u8;
        }
    }

    #[inline(never)]
    fn band(&self, i:u16,ok:bool,ink:u16) {
        let x=i*39/2;
        let end=(i+1)*39/2;
        lcd::fill_rect(6+x,100,end-x,159,BG);
        for y in [143,179,215] { lcd::fill_rect(6+x,y,end-x,1,LINE); }
        if i%3==0 { lcd::fill_rect(6+x,100,1,159,LINE); }
        if !ok {return}
        for k in x..end {
            for (a,c) in [(&self.measured,ink),(&self.sine,ACC)] {
                if c==ACC && k%8>=5 {continue}
                let y=a[k as usize];
                let z=a[k as usize+1];
                lcd::fill_rect(k+6,y.min(z) as u16,1,y.abs_diff(z) as u16+if c==ACC{1}else{2},c);
            }
        }
    }
}

#[inline(never)]
fn tag(x:i16,y:i16,w:i16,h:i16,s:&str,fg:u16,bg:u16) {
    sf::label(if h>=34 {ASCII26} else if h>=25 {SC_F20} else {SC_F16},rect(x,y,w,h),s,fg,bg,8,0);
}
#[inline(never)]
fn button(x:i16,y:i16,w:i16,h:i16,s:&str,fg:u16,bg:u16){
    sf::rbox(rect(x,y,w,h),6,bg,BG);
    tag(x+3,y+4,w-6,h-8,s,fg,bg);
}
fn unit(amp:bool)->&'static str { if amp {"A"}else{"V"} }
#[inline(never)]
fn label(n:u8)->Buf {
    let mut b=Buf::new();
    b.push("H").push(crate::dmm::format(&mut [0;16],n as f32,0)); b
}
#[inline(never)]
fn num(v:f32,dec:u8,end:&str)->Buf {
    let mut b=Buf::new();
    b.push(crate::dmm::format(&mut [0;16],v,dec)).push(end); b
}
#[inline(never)]
pub fn draw(h:&Spectrum,amps:bool,hold:bool,selected:u8,dirty:u32,index:u8,auto:u8,direct:bool,dc:bool,plot:Option<&Plot>) {
    let ok=h.status==READY;
    // Scale is in tenths of one percent. A 0.1% plot makes fine bins visible.
    let mut scale=100;
    if ok {
        let peak=h.pct.iter().fold(0f32,|a,&b|a.max(b));
        for step in [1u16,3,10,30,60,100,200,500,1000,10000] {
            scale=step;
            if peak*10.<=step as f32 {break;}
        }
    }
    let ink=if amps {0xfe0d}else{CUR};
    if dirty==u32::MAX {
        lcd::fill_screen(BG);
        button(5,4,65,37,if direct{"MENU"}else{"< WAVE"},WHITE,LINE);
        field(77,4,120,37,KEY);
        if dc {tag(82,5,93,34,"DC V",WHITE,KEY);}
        else {word(rect(82,10,93,25),mode(amps),WHITE,KEY);}
        chevron(179,20,false,ACC);
        let hi=if auto==0 {ACC}else{CUR};
        field(204,4,176,37,hi);
        tag(207,8,76,28,if auto==0 {"MAN"}else if auto==1{"AUTO+"}else{"AUTO"},BG,hi);
        tag(282,5,74,34,range(amps,index,dc),BG,hi);
        chevron(360,20,false,BG);
        lcd::fill_rect(6,94,468,1,KEY);
        lcd::fill_rect(6,265,468,1,KEY);
    }
    if dirty&(1<<24)!=0{
        if dirty & (1<<26)!=0 {
            button(387,4,87,37,if hold{"HOLD"}else{"RUN"},BG,if hold{ACC}else{CUR});
            button(5,50,67,34,"THD-F",ACC,KEY);
        }
        let th=num(h.thd,if h.thd<0.1 {3} else {2},"%");
        tag(73,46,117,43,if ok{th.as_str()}else{match h.status{CLIPPED=>"CLIP",NO_LOCK=>"NO LOCK",_=>"..."}},if h.status==CLIPPED{WARN}else{WHITE},BG);
        let mut b=Buf::new(); b.push("H1 ");
        if ok {crate::scope_ui::fmt_v_cut(&mut b,h.rms,unit(amps),-2);}
        let f=num(h.hz,2," Hz");
        tag(191,46,120,20,if ok{f.as_str()}else{"-- Hz"},SUB,BG);
        tag(191,67,120,22,if ok{b.as_str()}else{"H1 --"},WHITE,BG);
        let weak=h.weak_signal();
        let mut a=Buf::new();
        a.push("AVG ").push(num(h.frames as f32,0,"").as_str());
        tag(312,46,85,20,if weak{"LOW SIG"}else if ok{a.as_str()}else{"H2-H25"},if weak{WARN}else{CUR},BG);
        let fs=num(scale as f32*0.1,(scale<10) as u8,"% FS");
        tag(312,67,85,22,if plot.is_some(){"2 CYC"}else{fs.as_str()},ACC,LINE);
        if dirty&(1<<26)!=0 {
            if hold && ok {
                button(402,46,72,42,"CSV",BG,ACC);
            } else {
                let (fg,bg)=if plot.is_some(){(BG,ACC)}else{(ACC,KEY)};
                field(402,46,72,42,bg);
                word(rect(406,53,64,28),PlotWave,fg,bg);
            }
        }
    }
    if dirty&(1<<26)!=0 && dirty&(1<<25)!=0 {
        lcd::fill_rect(6,271,468,42,BG);
        if plot.is_some(){
            lcd::fill_rect(18,291,32,3,ink);
            word(rect(53,277,90,30),Measured,ink,BG);
            for j in 0..4 {lcd::fill_rect(164+9*j,291,6,2,ACC);}
            word(rect(203,277,108,30),SineRef,ACC,BG);
            button(324,271,150,42,"H2-H25",BG,ACC);
        } else {
            button(6,271,44,42,"<",ACC,LINE);
            button(430,271,44,42,">",ACC,LINE);
        }
    }
    for i in 0..24 {
        if dirty & (1<<i)==0 {continue}
        if let Some(p)=plot {
            p.band(i as u16,ok,ink);
            if i==23 && h.status==CLIPPED {
                field(150,159,180,40,WARN);
                word(rect(156,166,168,26),Range,BG,WARN);
            }
            continue
        }
        let x=6+(i as i16%12)*39;
        let y=100+(i as i16/12)*82;
        let active=i as u8+2==selected;
        let bg=if active{KEY}else{BG};
        let p=if ok{h.pct[i]}else{0.};
        let c=if active {ink}else{ACC};
        let height=if ok{(p*400./scale as f32+0.5) as u16}else{0}.min(40);
        let v=num(p,if p<9.995{2}else if p<99.95{1}else{0},"");
        tag(x,y,39,18,if ok{v.as_str()}else{"--"},if active{c}else{WHITE},bg);
        let (x1,y1)=(x as u16,y as u16+18);
        if i<12 {lcd::fill_rect(x1,177,39,5,BG);}
        if matches!(h.status,CLIPPED|NO_LOCK) && (3..9).contains(&i) {
            if i==3 {
                if h.status==CLIPPED {
                    field(x,y+18,234,40,WARN);
                    word(rect(x+8,y+25,216,26),Range,BG,WARN);
                } else {tag(x,y+18,234,40,"50 / 60 Hz",SUB,BG);}
            }
        } else {
        lcd::fill_rect(x1,y1,39,40,bg);
        if height<20 {lcd::fill_rect(x1+3,y1+20,33,1,if active{0x5a2d}else{LINE});}
        lcd::fill_rect(x1+8,y1+40-height,23,height,c);
        }
        lcd::fill_rect(x1,y1+40,39,1,if active{c}else{0x5a2d});
        tag(x,y+59,39,18,label(i as u8+2).as_str(),if active{BG}else{SUB},if active{ACC}else{LINE});
    }
    if plot.is_none() && dirty & (1<<25)!=0 {
        let n=selected.clamp(2,25);
        let p=h.pct[(n-2) as usize];
        let mut b=Buf::new();
        if ok {fmt_v(&mut b,h.rms*p*0.01,unit(amps));}
        let freq=num(h.hz*n as f32,1," Hz");
        let part=num(p,if p<1.{3}else if p<99.995{2}else{1}," %");
        tag(54,277,55,30,label(n).as_str(),ink,BG);
        tag(110,277,112,30,if ok{freq.as_str()}else{"--"},WHITE,BG);
        tag(223,277,106,30,if ok{b.as_str()}else{"--"},WHITE,BG);
        tag(330,277,98,30,if ok{part.as_str()}else{"--"},ink,BG);
    }
}

use crate::harm_text::{draw as word,Word::{self,*}};
const WARN:u16=0xfe0d;
const MENU:[Word;7]=[MenuDmm,MenuScope,MenuGen,Harmonics,MenuCombo,MenuGallery,MenuSettings];

fn mode(amp:bool)->Word {if amp {AcA}else{AcV}}
fn range(amp:bool,i:u8,dc:bool)->&'static str {
    if !dc && !amp && i==5 {"750V"} else {
        crate::ui::range_items(if amp{crate::dmm::Button::Amp}else{crate::dmm::Button::Volt})[i as usize].0
    }
}
#[inline(never)]
fn field(x:i16,y:i16,w:i16,h:i16,bg:u16){
    sf::rbox(rect(x,y,w,h),7,bg,BG);
}
#[inline(never)]
fn chevron(x:u16,y:u16,up:bool,c:u16){
    for j in 0..6 {
        let yy=if up {5-j}else{j};
        lcd::fill_rect(x+j,y+yy,2,2,c);
        lcd::fill_rect(x+10-j,y+yy,2,2,c);
    }
}
pub fn menu_hit(x:u16,y:u16,more:bool)->Option<usize>{
    if !(11..259).contains(&x){return None}
    if (264..315).contains(&y){return Some(7)}
    if !(54..254).contains(&y){return None}
    let idx=((y-54)/50) as usize;
    if more { [Some(4),Some(5),Some(3),None][idx] }
    else {Some([0,1,2,6][idx])}
}

#[inline(never)]
pub fn menu(more:bool) {
    lcd::fill_rect(0,0,262,320,crate::dragon_art::paper());
    tag(8,6,163,40,"WaifuMeter",WHITE,BG);
    tag(177,10,78,30,crate::ident::model_name(),ACC,BG);
    for i in 0..if more {3i16} else {4} {
        let y=56+50*i;
        let n=i as usize+if more{4}else{0};
        let (fg,bg)=if n==3{(BG,ACC)}else{(WHITE,KEY)};
        field(12,y,244,45,bg);
        if n==3 {
            for (j,h) in [8,22,15,5].into_iter().enumerate() {
                lcd::fill_rect(28+6*j as u16,y as u16+33-h,4,h,BG);
            }
        } else if n<3 || n==6 {
            let g=char::from_u32(0x20+n.min(3) as u32).unwrap_or(' ');
            sf::glyphs(crate::ui::ICONS,rect(21,y+6,34,32),g.encode_utf8(&mut [0;4]),fg,bg,8,0);
        } else {
            let yy=y as u16+11;
            if n==4 {
                for dy in [0,13] { lcd::fill_rect(25,yy+dy,26,10,fg);lcd::fill_rect(27,yy+dy+2,22,6,bg); }
            } else {
                for j in 0..4 { lcd::fill_rect(26+13*(j%2),yy+13*(j/2),10,10,fg); }
            }
        }
        word(rect(58,y+10,132,25),MENU[n],fg,bg);
        tag(215,y+8,32,28,">",fg,bg);
    }
    field(12,265,244,46,LINE);
    word(rect(18,275,119,26),if more{Prev}else{More},ACC,LINE);
    tag(137,275,67,26,if more{"2/2"}else{"1/2"},WHITE,LINE);
    chevron(223,286,more,ACC);
}

// Panels are rendered only on a touch / explicit invalidation. No backdrop
// or extra framebuffer, no proportional scrolling while polling samples.
#[inline(never)]
pub fn panel(k:u8,ctrl:Option<(bool,u8,u8)>,dc:bool) {
    lcd::fill_screen(BG);
    let (amp,i,auto)=ctrl.unwrap_or((false,0,3));
    let entry=k==2;
    let ranges=k>=5;
    let a=k==4;
    if ranges && dc {tag(10,4,124,34,"DC V",WHITE,BG);}
    else {word(rect(10,9,124,26),if entry {Harmonics}else if ranges {mode(amp)}else{mode(a)},WHITE,BG);}
    if ranges {
        word(rect(136,9,104,26),Range,ACC,BG);
        tag(245,9,115,26,if auto==0{"MAN"}else if auto==1{"AUTO+"}else{"AUTO"},CUR,BG);
        tag(360,9,110,26,range(amp,i,dc),WHITE,BG);
        let on=k==5;
        let (fg,bg)=if on {(BG,CUR)}else{(WHITE,KEY)};
        field(10,51,460,50,bg);
        tag(22,62,100,26,"AUTO",fg,bg);
        word(rect(130,62,215,26),Auto,fg,bg);
        if on {tag(407,62,50,26,"*",fg,bg)}
        word(rect(12,103,108,21),Manual,SUB,BG);
        for j in 0..6u8 {
            let x=10+155*(j%3) as i16;
            let y=126+60*(j/3) as i16;
            let (fg,bg)=if k==j+6{(BG,ACC)}else{(WHITE,KEY)};
            button(x,y,150,55,range(amp,j,dc),fg,bg);
        }
    } else {
        word(rect(312,9,153,26),Stopped,ACC,BG);
        if entry {
            for a in [false,true] {
                let x=if a {245}else{10};
                let (fg,bg)=if ctrl.is_some() && amp==a {(BG,ACC)}else{(WHITE,KEY)};
                field(x,58,225,190,bg);
                tag(x+20,82,185,45,if a{"A ~"}else{"V ~"},fg,bg);
                word(rect(x+8,137,209,26),mode(a),fg,bg);
                tag(x+12,182,201,30,if a{"A + COM"}else{"V + COM"},fg,bg);
            }
        } else {
            field(10,66,131,178,LINE);
            for j in 0..3 {
                let y=81+54*j;
                let col=if j==1{WHITE}else if (j==2)==a{0xf9ee}else{KEY};
                sf::rbox(rect(19,y,29,29),14,col,LINE);
                sf::rbox(rect(25,y+6,17,17),8,BG,col);
                tag(52,y,84,29,["V","COM","A mA"][j as usize],WHITE,LINE);
            }
            word(rect(148,71,328,27),Check,WHITE,BG);
            tag(151,108,324,42,if a{"A + COM"}else{"V + COM"},WHITE,BG);
            word(rect(148,160,328,27),if a{Series}else{Volt},WARN,BG);
            tag(150,199,325,28,"AUTO",CUR,BG);
        }
    }
    lcd::fill_rect(10,42,460,1,KEY);
    field(10,268,170,46,KEY);
    field(188,268,282,46,CUR);
    word(rect(14,278,162,26),if entry{Home}else{Cancel},WHITE,KEY);
    if ranges{
        word(rect(199,278,128,26),Confirm,BG,CUR);
        tag(327,277,129,28,if k==5{"AUTO"}else{range(amp,k-6,dc)},BG,CUR);
    }else{
        word(rect(196,278,266,26),if entry {Back}else{Confirm},BG,CUR);
    }
}
