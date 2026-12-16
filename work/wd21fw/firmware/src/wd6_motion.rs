// Main-loop event state. Times are the low 32 bits of the monotonic
// millisecond clock. Transient faces can never write DMM or alarm state.
impl Skin {
    #[inline(never)]
    fn show_face(&mut self, now:u64, face:u8) {
        self.stamp=now as u32;
        self.face=face;
        self.taps=0;
        self.fx=0;
    }

    #[inline(never)]
    pub fn pet(&mut self, now:u64) {
        let companion=self.fx==5;
        let gap=(now as u32).wrapping_sub(self.stamp);
        let repeat=self.face==2 && gap<630;
        let f=match self.face {
            5..=6=>0, // cancel only a pending change, never the current outfit
            10=>11,
            2 if repeat && self.taps==2=>12,
            _=>2
        };
        let second=repeat && self.taps==1;
        self.show_face(now,f);
        // 0 = automatic, 1 = direct interaction, 2 = second consecutive tap.
        self.taps=(f!=0) as u8 + second as u8;
        if f==2 {
            if companion {self.fx=5}
            else if self.supply==3 {self.fx=6}
        }
    }

    #[inline(never)]
    pub fn shy(&mut self,now:u64){
        if (5..=6).contains(&self.face) {self.pet(now)}
        else {self.show_face(now,13);self.taps=1}
    }

    // Called once per captured stroke. No flash writes, including on unlock.
    #[inline(never)]
    pub fn touch(&mut self,now:u64,mut k:u8) {
        if k==6 {
            self.outfit=!self.outfit;
            self.show_face(now,if self.outfit {7}else{0});
            self.taps=1;
            return
        }
        if (5..=6).contains(&self.face) || self.face==10 {self.pet(now);return}
        let age=(now as u32).wrapping_sub(self.stamp);
        if k<=2 && (self.fx^k)==3 && age<3000 {k=5}
        if k==3 {self.bond=self.bond.saturating_add(1)}
        let f=match k {1=>4,2=>13,3 if self.bond>=5=>13,3=>2,4=>12,_=>1};
        self.show_face(now,f);
        self.fx=k;
        self.taps=3;
    }

    // Animated effects consume the same indicator as the native meter.
    // Edge trigger only: don't restart on consecutive samples or HOLD.
    #[inline(never)]
    pub fn react(&mut self,now:u64,low:bool)->bool{
        // The previous pass may have been before a modal or screenshot.
        // Expire the old gesture before considering newly arrived events.
        let since=(now as u32).wrapping_sub(self.stamp);
        if since>=2100 {
            self.taps=0;
            if since>=match self.fx {1|2=>3000,5=>6600,_=>2100} {self.fx=0}
        }
        let power=if self.pins&1==0 {0}else{self.pins};
        let beep=self.tone==2;
        let short=matches!(self.tone,1|3);
        if short && !self.contact {
            self.show_face(now,5);
        }else if !short && !matches!(self.face,5..=6) {
            if self.was_held!=self.held {
                self.show_face(now,match self.held {1|3=>2,2=>14,_=>1});
                self.fx=if self.held==0 {15}else{9}
            } else if self.taps==0 {
                if self.shot {
                    self.show_face(now,1);self.fx=15;
                }else if beep && !self.last_beep {
                    self.show_face(now,1);self.fx=14;
                }else if self.was_sub!=self.sub || (self.was_mode!=self.head &&
                    !(self.sub==3 && self.was_mode/2==self.head/2 && self.head<4)) {
                    self.show_face(now,14);
                    if self.head<4 {self.fx=10+self.sub}
                    else if self.head==8 {self.fx=7}
                }else if power!=self.supply {
                    self.show_face(now,if power==3 {14}else{1});
                    self.fx=match power {3=>6,1=>7,_=>8};
                }else if self.steady==5 && self.fx==0 && self.face==0 && self.held==0 &&
                    !self.last_prov && !self.last_ol && !low && self.tone==0 {
                    self.steady=6;
                    self.show_face(now,1);self.fx=7;
                }
            }
        }
        self.shot=false;
        self.supply=power;
        self.last_beep=beep;
        self.was_sub=self.sub;
        self.was_mode=self.head;
        self.was_held=self.held;
        self.contact=short;
        let age=(now as u32).wrapping_sub(self.stamp);
        let mut f=self.face;
        if (5..=6).contains(&f) {
            f=if age<1150 {5}else if age<2530 {6}else{
                self.outfit=true;
                self.stamp=now as u32;
                self.taps=1;
                7
            };
        } else {
            // Leave the readout, SHORT detection and alert presentation alone.
            if self.taps==0 {
                if age>=2100 || matches!(f,3|4|15) {f=if age>=46000 {10}else{0}}
                if low {f=3}
                else if self.last_ol && !self.last_prov && self.mode!=255 && !short {
                    f=if matches!(self.mode,10..=12) {15}else{4}
                }
            }
        }
        self.face=f;
        motion(now,f,effect(f,age,now as u32,self.fx),self.outfit)
    }
}

#[cfg(not(target_os="none"))]
pub fn animate(now:u64)->bool {motion(now,0,0,false)}

#[inline(never)]
fn motion(now:u64, f:u8, tag:u8, outfit:bool)->bool {
    let n=now as u32;
    let pose=if outfit {5} else {0};
    let t=(n%4450)/66;
    // Reuse closed-eye patches on A. Never open a sleeping face.
    // WD20: the 16-byte blink index fits exactly below the loader marker.
    #[cfg_attr(target_os="none",link_section=".rodata.a2.wd20blink")]
    static BLINK:[u8;16]=[8,16,0,0,18,20,0,0,0,0,0,0,22,24,26,0];
    let base=BLINK[f as usize];
    let frame=if base!=0 && t<3 {base+(t==1) as u8} else {f};
    art::breathe(((n%4400)/40) as u8,pose,frame,tag)
}

fn effect(f:u8,age:u32,n:u32,fx:u8)->u8{
    let phase=(((n/550)&3) as u8)*16;
    if fx!=0 {64+fx+phase}
    else if matches!(f,1|2|4|5|6|10|11|12|13) || (f==7 && age<4660) {
        f+phase
    }else{0}
}

// Four-bit sprite, no reads from external storage. Emit only the colored
// spans to keep the number of LCD windows below the previous glint burst.
#[inline(never)]
fn pocket(y:u16,pet:bool) {
    const fn pack(rows:[&[u8;24];18])->[u8;216] {
        let mut p=[0;216];
        let mut i=0;
        while i<432 {
            let col=match rows[i/24][i%24] {
                b' '=>0,b'w'=>1,b'l'=>2,b'd'=>3,b'k'=>4,b'r'=>5,_=>panic!()
            };
            p[i/2]|=col<<((i%2)*4);
            i+=1;
        }
        p
    }
    static MINI:art::Companion=art::Companion{
        palette:[0,TEXT,0xb51d,0x30ea,0x8279,0xfcb9,0,0,0,0,0,0,0,0,0,0],
        pixels:pack([
        b"          w      w      ",
        b"          wl    lw      ",
        b"          lwlwwlwl      ",
        b"         lwwwwwwwwl     ",
        b"      wwllwwwwwwwwwlww  ",
        b"       llwwlwwwwlwwll   ",
        b"        lwwdkwwwdkwl    ",
        b"   ll    lwdkwwwdkwl    ",
        b"   wlll  lwrrwwwwrrl    ",
        b"    wllwwllwwwddwwl     ",
        b"     wlwwwllllwlll      ",
        b"    lwlwwwlwwwwwl       ",
        b"       lwwwlwwlwl       ",
        b" w    lwwwwlwwlwl       ",
        b" lw  lwwwwllwwwwl       ",
        b"  lwwwllwlwwllwl        ",
        b"   lll  lwl  lwl        ",
        b"         l    l         ",
    ])};
    // Reuse the highest floating pose for a blink, without a new redraw.
    // A touch overrides the phase. Only the original dragon uses row 6.
    let (image,blink)=match art::companion(pet || y==64){
        Some(p)=>(p,false),
        None=>(&MINI,pet),
    };
    for j in 0..18 {
        let index=|x:usize| (image.pixels[j*12+x/2]>>((x&1)*4)) & 15;
        let mut x=0;
        while x<24 {
            if index(x)==0 {x+=1;continue}
            let a=x;
            while x<24 && index(x)!=0 {x+=1}
            let row=y+j as u16;
            lcd::set_window(269+a as u16,row,268+x as u16,row);
            for i in a..x {
                let col=index(i);
                lcd::data_panel(if blink && j==6 && (col==3 || col==4) {TEXT}
                    else {image.palette[col as usize]});
            }
        }
    }
}

// 12-bit rows. Bound the effect to the unoccupied edges of the portrait.
// The following pose restores the original background without LCD readback.
#[inline(never)]
fn mark(x:u16,y:u16,id:usize,colour:u16) {
    #[cfg_attr(target_os="none",link_section=".rodata.a2.marks")]
    static ICON:[[u16;12];11]=[
        [0,0x318,0x7bc,0xffe,0xffe,0xffe,0x7fc,0x3f8,0x1f0,0xe0,0x40,0],
        [0x020,0x020,0x020,0x070,0x0f8,0x7ff,0x0f8,0x070,0x020,0x020,0x020,0],
        [0x038,0x070,0x0e0,0x1e0,0x3c0,0x7fc,0x0f8,0x0f0,0x1c0,0x180,0x300,0x200],
        [0x18c,0x18c,0x18c,0x18c,0x18c,0x108,0x108,0,0,0x18c,0x18c,0],
        [0,0,0x1fc,0x1fc,0x00c,0x018,0x030,0x060,0x0c0,0x1fc,0x1fc,0],
        [0x040,0x142,0x044,0x008,0x000,0x700,0x007,0,0x010,0x022,0x041,0x080],
        [0x020,0x124,0x0a8,0x222,0x124,0x7ff,0x124,0x222,0x0a8,0x124,0x020,0],
        [0,0x003,0x01f,0x07f,0x061,0x061,0x061,0x067,0x1e7,0x1e0,0x0c0,0],
        [0x102,0x186,0x1fe,0x3ff,0x16d,0x1ff,0x67e,0x33c,0x1fc,0x0fc,0x048,0],
        [0,0,0,0x7fe,0x7fe,0,0,0x666,0x666,0,0,0],
        [0,0,0,0x380,0x6c0,0xc62,0x036,0x01c,0,0,0,0]
    ];
    for (j,&row) in ICON[id].iter().enumerate(){
        let mut bits=row;
        while bits!=0 {
            let i=bits.trailing_zeros() as u16;
            lcd::set_window(x+11-i,y+j as u16,x+11-i,y+j as u16);
            lcd::data_panel(colour);
            bits &= bits-1;
        }
    }
}

impl Skin {
    #[inline(never)]
    pub fn decorate(&self,now:u64){
        let k=(now as u32/550%4) as u16;
        let up=k*3;
        let age=(now as u32).wrapping_sub(self.stamp);
        let tag=effect(self.face,age,now as u32,self.fx);
        if tag==0 || !art::accent_ready(tag){return}
        self.draw_marks(k,up,age)
    }

    #[inline(never)]
    fn draw_marks(&self,k:u16,up:u16,age:u32){
        let rose=0xfe5d;
        let gold=0xff36;
        if self.fx!=0 {
            // Left and right accents stay within the existing four cleanup bands.
            const DUO:[[u8;2];15]=[
                [1,5],[5,0],[1,0],[2,3],[8,0],[2,0],[1,1],[5,5],
                [6,6],[9,9],[10,10],[9,10],[10,9],[7,7],[6,5]
            ];
            let [l,r]=DUO[(self.fx-1) as usize];
            if l==8 {
                pocket(73-up,self.face==2);
            } else {mark(280,66-up,l as usize,if l==2 {gold}else{TEXT});}
            mark(448,48+up,r as usize,if r==0 {rose}else{0x9f5f});
            return
        }
        match self.face {
            1|2|13=>{
                mark(446,64-up,0,rose);
                if self.face!=1 {mark(460,49+2*k,1,TEXT);mark(456,80-up,0,rose)}
            },
            4|6=>mark(278,71-up,3,gold),
            5=>{mark(276,75-up,2,gold);mark(454,60+up,2,LILAC);mark(288,115+up,5,TEXT)},
            7 if age<4660=>{
                // A burst of glints on the first four post-change frames.
                for &(x,y) in &[(275,79),(284,143),(448,49),(458,107),(273,207),(456,163)] {
                    mark(x,y+up,if k%2==0 {1}else{5},if k<2 {gold}else{TEXT})
                }
            },
            10=>{mark(447,69-up,4,LILAC);mark(460,53-up,4,TEXT)},
            11|12=>mark(445,59+up,5,rose),
            _=>{}
        }
    }
}
