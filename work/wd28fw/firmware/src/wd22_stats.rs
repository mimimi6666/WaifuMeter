// Display only. Never feeds the acquisition, HOLD or statistics state machines.
impl Skin {
    pub fn needs_plot(&self)->bool { self.trend_on && !self.plot_valid }

    pub fn toggle_stats(&mut self) {
        self.trend_on=!self.trend_on;
        lcd::fill_rect(7,205,255,50,INK);
        self.stats_layout();
    }

    // Draw fixed labels once per page. Keep the alert badge above this strip.
    #[inline(never)]
    fn stats_layout(&mut self) {
        self.plot_valid=false;
        self.last_dec=255;
        if !self.trend_on {
            for x in [92,176] {lcd::fill_rect(x,207,1,35,0x5a2d)}
        }
        for (i,key) in ["Min","Avg","Max"].into_iter().enumerate() {
            let (x,y)=if self.trend_on {
                match i {0=>(16,234),1=>continue,_=>(16,209)}
            }else{(29+84*i as u16,205)};
            ui::zh::label(sf::F14,rect(x as i16+13,y as i16,32,16),key,LILAC,INK,8,0);
            for j in 0..5 {
                if i==1 {
                    if j%4==0 {lcd::fill_rect(x,y+5+j,9,2,LILAC)}
                }else{lcd::fill_rect(x+j,y+5+if i==0{j}else{4-j},9-2*j,1,LILAC)}
            }
        }
        self.stats(None,0);
    }

    #[inline(never)]
    pub fn stats(&mut self, st:Option<(f32,f32,f32,f32)>, dec:u8) {
        let (lo,hi,avg,_) = st.unwrap_or((f32::NAN,f32::NAN,f32::NAN,0.0));
        for (i,v) in [lo,avg,hi].into_iter().enumerate() {
            if i==1 && self.trend_on {continue}
            if self.stats[i]==v.to_bits() && self.last_dec==dec {continue}
            self.stats[i]=v.to_bits();
            let mut buf=[0;16];
            let len=if v.is_finite(){crate::dmm::format(&mut buf,v,dec).len()}else{buf[..2].copy_from_slice(b"--");2};
            if i==1 {
                if self.avg==buf && self.last_dec==dec {continue}
                self.avg=buf;
            }
            let t=core::str::from_utf8(&buf[..len]).unwrap_or("");
            let (x,y,w,a)=if self.trend_on {(60,if i==0{230}else{205},76,4)}
                else{(10+84*i as i16,222,80,8)};
            let (f,gap)=if sf::text_width(sf::ASCII26,t,0)<=w-5 {(sf::ASCII26,0)}
                else if sf::text_width(sf::ASCII26,t,-1)<=w {(sf::ASCII26,-1)}
                else {(sf::F14,-1)};
            // A previous extreme may grow many digits when changing SI prefix.
            // Never let the font renderer clip a number into a different value.
            let t=if sf::text_width(f,t,gap)>w {"--"}else{t};
            sf::label(f,rect(x,y,w,24),t,TEXT,INK,a,gap);
        }
        self.last_dec=dec;
    }

    // Use the last 108 live chart points, not another sample buffer. The
    // manual HOLD path freezes these, AutoHold keeps collecting live points.
    #[inline(never)]
    pub fn trend(&mut self,now:u64,pts:&[f32],cache:&mut ui::ChartCache) {
        let now=now as u32;
        if !self.trend_on || (self.plot_valid && now.wrapping_sub(self.plot_at)<200 && !pts.is_empty()) {return}
        let cols=cache.mini();
        let pts=&pts[pts.len().saturating_sub(cols.len())..];
        let mut lo=f32::INFINITY;
        let mut hi=f32::NEG_INFINITY;
        for &v in pts {lo=lo.min(v);hi=hi.max(v)}
        let scale=if hi>lo {28.0/(hi-lo)}else{0.0};
        let blank=cols.len()-pts.len();
        let mut prev=0;
        let ink=tint(LILAC);
        let shade=tint(0x3108);
        let bg=tint(INK);
        for (i,col) in cols.iter_mut().enumerate() {
            let (a,b)=if i<blank {(36,36)}else{
                let v=if hi==lo {17}else{((hi-pts[i-blank])*scale+3.5) as u8};
                let old=if i==blank {v}else{prev};
                prev=v;
                (v.min(old),v.max(old)+1)
            };
            let (l,r)=*col;
            *col=(a,b);
            if self.plot_valid && (l,r)==(a,b) {continue}
            let (start,end)=if self.plot_valid {(a.min(l),b.max(r).min(35))}else{(0,35)};
            if start>end {continue}
            let x=146+i as u16;
            lcd::set_window(x,211+start as u16,x,211+end as u16);
            for row in start..=end {
                lcd::data_panel(if row<a {bg}else if row>b {shade}else{ink});
            }
        }
        self.plot_valid=true;
        self.plot_at=now;
    }
}
