// Workload test for the native host LCD emulator. No MCU timing claims.
// A cost includes writes of identical pixels, not just changed pixels.
static PERF_LANG_COUNT:AtomicUsize=AtomicUsize::new(0);
static PERF_LANG_BYTES:AtomicUsize=AtomicUsize::new(0);
mod perf {
    use super::*;
    // Pixels, RAMWR windows, total 16-bit bus writes, 4 KiB reads,
    // WDLANG reads, WDLANG bytes.
    type Cost=[u64;6];
    fn counters()->Cost{
        let h=host::emu();
        [h.writes,h.wins,h.bus,READS.load(Relaxed)as u64,
            PERF_LANG_COUNT.load(Relaxed)as u64,PERF_LANG_BYTES.load(Relaxed)as u64]
    }
    #[derive(Default)]
    struct Log { sum:Cost,peak:Cost,count:u32,dirty:u32 }
    impl Log{
        fn add(&mut self,start:Cost){
            let end=counters();
            for i in 0..6{
                let n=end[i]-start[i];
                self.sum[i]+=n;
                self.peak[i]=self.peak[i].max(n);
            }
            self.count+=1;
            self.dirty+=(end[0]!=start[0])as u32;
        }
        fn report(&self,layout:&str,scene:&str,stage:&str,scope:&str,ms:u64){
            let [px,w,b,p,l,lb]=self.sum;
            let [mx,mw,mb,mp,_,_]=self.peak;
            println!("PERF\t{layout}\t{scene}\t{stage}\t{scope}\t{ms}\t{}\t{}\t{px}\t{w}\t{b}\t{p}\t{l}\t{lb}\t{mx}\t{mw}\t{mb}\t{mp}",self.count,self.dirty);
        }
    }
    fn point(scene:&str,i:u64)->Reading{
        let t=i as f32;
        let ripple=((i*13+11)%29)as f32-14.;
        let mut r=match scene{
            "diode"=>rd(12,val(0.6412+ripple*0.00005,4,"V"),None,Some(val(838.2+t*0.1,1,"Ω")),false),
            "neg"=>rd(8,val(-48.260+ripple*0.0005,3,"mA"),None,None,false),
            "ol"=>rd(10,ol(2,"MΩ"),None,None,false),
            _=>rd(1,val(match scene{
                "flat"=>5.0,
                "flat5"=>5.0284,
                "subdigit"=>5.0284+ripple*0.000002,
                "drift"=>4.50+t*0.0005,
                "step"=>if (i%100)<50 {0.1234}else{5.9876},
                "noise"|"fast"|"slow"|"hold"=>4.8176+ripple*0.0002,
                "swing"=>3.0+ripple*0.202,
                _=>panic!("unknown synthetic case")
            },4,"V"),None,None,false)
        };
        r.seq=i as _;
        r
    }
    fn graph(w:&mut dragon::Skin,now:u64,pts:&[f32],cache:&mut ui::ChartCache){
        #[cfg(wd23)] w.trend(now,pts,cache);
    }
    // Fingerprint the full bar region after each conversion, including warmup.
    // The Node harness compares the rolling result with the WD21 renderer.
    fn fingerprint(sum:&mut u64) {
        let fb=&host::emu().fb;
        for y in 179..189 {
            for &v in &fb[480*y+22..480*y+254] {
                *sum=(*sum^v as u64).wrapping_mul(0x100000001b3);
            }
        }
    }
    // Independent WD21 oracle for the 232 x 10 area. Test every position both
    // directions, OL/zero distinction and a fresh page with the same value.
    fn check_bar_cache() {
        let mut skin=dragon::Skin::default();
        let mut paints=0;
        let mut repeats=0;
        let mut prev=None;
        for n in (0..=229u16).chain((0..=229u16).rev()).chain([229,0,228,0,229,228,229,0,110,110]) {
            if paints==0 || n==110 {
                host::reset(0xa55a);
                assert!(skin.begin(1,0,0));
                prev=None;
            }
            for sign in [1.0f32,-1.0] {
                let value=(n as f32+0.25)*sign*6.0/228.0;
                let measure=if n==229 {ol(4,"V")}else{val(if n==0{0.}else{value},4,"V")};
                let r=rd(1,measure,None,None,false);
                let snapshot=counters();
                dragon::bar(&r);
                let current=counters();
                assert_eq!(&snapshot[3..],&current[3..],"bar accessed SPI");
                if prev==Some(n) {
                    repeats+=1;
                    #[cfg(wd23)] assert_eq!(current,snapshot,"redraw of identical bar {n}");
                }
                prev=Some(n);
                paints+=1;
                let fb=&host::emu().fb;
                for y in 179..189usize {
                    for x in 22..254usize {
                        let k=n as usize;
                        let expected=if n!=229 && (22+k..26+k).contains(&x){0xffdf}
                            else if (182..186).contains(&y)&&(24..252).contains(&x){
                                if n!=229 && x<24+k {0xddff}else{ui::BTN}
                            }else{0x1064};
                        assert_eq!(fb[y*480+x],expected,"bar {n} pixel {x}/{y}");
                    }
                }
            }
        }
        eprintln!("PASS: {paints} bar draws including {repeats} identical positions, OL/zero, direction changes and page re-entry.");
    }
    #[cfg(wd23)]
    fn check_switches(){
        // Exact LCD matching under repeated toggles; don't ignore the couple
        // of rows bordering the two layouts, which may retain stale glyphs.
        fn snap()->Vec<u16>{
            let screen=&host::emu().fb;
            (189..255).flat_map(|y|screen[y*480..y*480+263].iter().copied()).collect()
        }
        fn compare(before:&[u16],after:&[u16],label:&str){
            if let Some(i)=before.iter().zip(after.iter()).position(|(a,b)|a!=b) {
                panic!("{label}: stale pixel at {},{}: {:04x} vs {:04x}",i%263,189+i/263,before[i],after[i]);
            }
        }
        let mut w=dragon::Skin::default();
        let mut cache=ui::ChartCache::new();
        host::reset(0);
        assert!(w.begin(1,0,0));
        // Include the 32-bit timestamp rollover and both shrinking and expanding history.
        let mut now=(u32::MAX-99)as u64;
        for (s,dec) in [(Some((4.696,4.710,4.703,0.)),3),(Some((-0.001,0.0,-0.0002,0.)),4),
                         (Some((-599.99,599.99,0.0,0.)),2),(Some((0.0,1.0,0.5,0.)),0),(None,4)] {
            w.stats(s,dec);
            let summary=snap();
            w.toggle_stats();
            let mut prev=Vec::new();
            for n in [0,1,2,7,108,109,321,108,23,0,5,0] {
                let pts=(0..n).map(|i|(((i*41+n)%47)as f32-23.)/3.).collect::<Vec<_>>();
                w.stats(s,dec);
                if !pts.is_empty() && !prev.is_empty(){
                    let start=counters();
                    w.trend(now-1,&pts,&mut cache);
                    assert_eq!(start,counters(),"trend must throttle <200ms");
                }
                w.trend(now,&pts,&mut cache);
                let incremental=snap();
                w.toggle_stats(); w.stats(s,dec); w.trend(now,&pts,&mut cache);
                compare(&summary,&snap(),"summary after graph");
                w.toggle_stats(); w.stats(s,dec); w.trend(now,&pts,&mut cache);
                compare(&incremental,&snap(),"incremental versus full graphic");
                prev=pts;
                now+=200;
            }
            w.toggle_stats(); w.stats(s,dec);
            compare(&summary,&snap(),"summary after blank");
        }
        eprintln!("PASS: summary/graph toggles, 200 ms throttle, rollover and incremental graph pixels.");
        // Autorange replaces the chart history with a first point in the
        // new unit. The previous line must not survive until the next tick.
        for (a,b) in [(rd(1,val(1.0234,4,"V"),None,None,false),rd(3,val(380.33,2,"mV"),None,None,false)),
                      (rd(10,val(599.99,2,"Ω"),None,None,false),rd(10,val(2.7812,4,"kΩ"),None,None,false))] {
            let mut m=meter::Meter::new();
            let mut w=dragon::Skin::default();
            let mut cache=ui::ChartCache::new();
            host::reset(0);
            assert!(w.begin(a.mode,from_reading(&a),0));
            let u=m.update(&a,1000);
            assert!(w.value(&u.show.unwrap(),m.hold_state(),None));
            w.toggle_stats();
            w.stats(m.stats_disp(),a.main.dec);
            w.trend(1000,&[a.main.v;108],&mut cache);
            let u=m.update(&b,1100);
            assert!(w.value(&u.show.unwrap(),m.hold_state(),None));
            assert!(w.matches(&u.live));
            w.stats(m.stats_disp(),b.main.dec);
            w.trend(1100,&[u.live.main.v],&mut cache);
            let switched=snap();
            w.trend(1300,&[u.live.main.v],&mut cache);
            compare(&switched,&snap(),"old trace retained across autorange");
        }
        eprintln!("PASS: immediate V→mV and Ω→kΩ chart resets.");
    }
    #[cfg(wd23)]
    fn check_palette(file:&str){
        let bytes=std::fs::read(file).unwrap();
        custom_skin::load(&bytes);
        assert!(dragon_art::custom());
        let role=|i:usize|u16::from_le_bytes(bytes[424+2*i..426+2*i].try_into().unwrap());
        let (bg,fg,ink,shade)=(role(0),role(2),role(3),role(4));
        let original=[0x1064,0xffdf,0xddff,0x3108,0x5a2d];
        for col in [bg,fg,ink,shade] {assert!(!original.contains(&col));}
        for lang in 0..=2{
            ui::zh::choose(lang);
            let mut w=dragon::Skin::default();
            let mut cache=ui::ChartCache::new();
            host::reset(0);
            let r=point("flat5",0);
            assert!(w.begin(r.mode,from_reading(&r),0));
            assert!(w.value(&r,0,None));
            dragon::bar(&r);
            let st=Some((4.696,4.710,4.703,0.));
            for i in 0..3{
                if i!=0 {w.toggle_stats();}
                w.stats(st,3);
                let pts=(0..108).map(|n|point("noise",n).main.v).collect::<Vec<_>>();
                w.trend(1000+i*200,&pts,&mut cache);
                let fb=&host::emu().fb;
                let mut seen=[0;4];
                for y in 179..255 {
                    for x in 7..262{
                        let px=fb[y*480+x];
                        assert!(!original.contains(&px),"old palette #{px:04x} at {x}/{y}, lang {lang}");
                        if i==1 && (211..247).contains(&y) && (146..254).contains(&x) {
                            assert!([bg,ink,shade].contains(&px),"unexpected graph colour {px:04x}");
                        }
                        if y>=205 {for (k,c) in [bg,fg,ink,shade].into_iter().enumerate(){seen[k]+=(px==c)as u32}}
                    }
                }
                assert!(seen[0]>100 && seen[1]>30 && seen[2]>20,"missing theme components: {seen:?}");
                if i==1{assert!(seen[3]>30,"no chart shading");}
            }
        }
        eprintln!("PASS: {file}: custom RGB565 colours for summary, trend and back in TW, CN and EN.");
    }
    fn case(layout:&str,scene:&str){
        let source=scene.strip_prefix("animated-").unwrap_or(scene);
        let animate=source!=scene;
        let period:u64=if scene=="fast"{20}else{100};
        let sample=match scene{"fast"=>10,"slow"=>40,_=>ui::TREND_DEFAULT as u64*10};
        let mut w=dragon::Skin::default();
        let mut cache=ui::ChartCache::new();
        let mut bar_hash=0xcbf29ce484222325;
        let mut m=meter::Meter::new();
        let mut pts=Vec::with_capacity(ui::CHART_W as usize);
        let mut cold=Log::default();
        let mut toggle=Log::default();
        let mut all=Log::default();
        let mut mainbar=Log::default();
        let mut info=Log::default();
        let mut trace=Log::default();
        let mut motion=Log::default();
        host::reset(0);
        let mut current=point(source,0);
        let start=counters();
        assert!(w.begin(current.mode,from_reading(&current),0));
        let timestamp=1000;
        let u=m.update(&current,timestamp);
        assert!(w.value(&u.show.unwrap(),m.hold_state(),None));
        dragon::bar(&u.raw);
        fingerprint(&mut bar_hash);
        if !u.live.main.ol {pts.push(u.live.main.v);}
        w.stats(m.stats_disp(),u.live.main.dec);
        graph(&mut w,timestamp,&pts,&mut cache);
        cold.add(start);
        if layout=="wd23-trend"{
            let start=counters();
            #[cfg(wd23)] w.toggle_stats();
            w.stats(m.stats_disp(),u.live.main.dec);
            graph(&mut w,timestamp,&pts,&mut cache);
            toggle.add(start);
        }
        // Warm to full chart depth, then measure exactly 10 simulated seconds.
        // Conversion and chart clocks are independent. Track manual HOLD like
        // app.rs: no new chart data, no update of frozen digits, raw bar stays live.
        const WINDOW:u64=10000;
        let warm=((ui::CHART_W as u64 * sample+999)/1000)*1000;
        for t in (10..=warm+WINDOW).step_by(10){
            let on=t>warm;
            let now=timestamp+t;
            let frame=counters();
            if t%period==0 {
                current=point(source,t/period);
                let u=m.update(&current,now);
                if on {
                    let start=counters();
                    if let Some(r)=u.show {assert!(w.value(&r,m.hold_state(),None));}
                    dragon::bar(&u.raw);
                    mainbar.add(start);
                } else {
                    if let Some(r)=u.show { assert!(w.value(&r,m.hold_state(),None)); }
                    dragon::bar(&u.raw);
                }
                fingerprint(&mut bar_hash);
            }
            if animate{
                let start=counters();
                assert!(w.react(now,false));
                w.decorate(now);
                if on {motion.add(start);}
            }
            if t%sample==0 && !m.hold {
                let r=m.live().unwrap();
                if !r.main.ol {
                    if pts.len()==ui::CHART_W as usize {pts.remove(0);}
                    pts.push(r.main.v);
                    let st=m.stats_disp();
                    if on {
                        let start=counters();
                        w.stats(st,r.main.dec);
                        info.add(start);
                        let start=counters();
                        graph(&mut w,now,&pts,&mut cache);
                        trace.add(start);
                    }else{
                        w.stats(st,r.main.dec);
                        graph(&mut w,now,&pts,&mut cache);
                    }
                }
            }
            if t==warm && scene=="hold"{
                m.set_hold(true);assert!(w.hold(m.hold_state()));
            }
            if on { all.add(frame); }
        }
        assert_eq!(mainbar.count as u64,WINDOW/period);
        if scene=="hold"||scene=="ol" {
            assert!(info.count==0 && trace.count==0);
        }else{
            assert_eq!(info.count as u64,WINDOW/sample);
            assert_eq!(pts.len(),ui::CHART_W as usize);
        }
        if scene=="flat" {assert_eq!(info.sum[0],0,"unnecessary repaint in {layout}");}
        assert_eq!(&info.sum[3..],&[0;3],"external flash used for stats");
        assert_eq!(&trace.sum[3..],&[0;3],"external flash used for trend");
        assert!(trace.dirty<=50,"trend update frequency exceeded 5 Hz");
        if scene=="flat" || scene=="flat5" {assert_eq!(trace.sum,[0;6]);}
        if layout!="wd23-trend" {assert_eq!(trace.sum,[0;6]);}
        if layout=="wd23-trend" && scene=="noise" {assert!(trace.dirty>0);}
        if scene=="flat" {cold.report(layout,scene,"init","entry",0);}
        if toggle.count>0 && scene=="flat"{toggle.report(layout,scene,"init","switch",0);}
        println!("BAR\t{layout}\t{scene}\t{bar_hash:016x}");
        for (name,log) in [("all",all),("mainbar",mainbar),("stats",info),("graph",trace),("motion",motion)]{
            log.report(layout,scene,"steady",name,WINDOW);
        }
    }
    pub fn run(){
        load_asset(); ui::zh::choose(0); ident::set_model(0,0);
        check_bar_cache();
        #[cfg(wd23)] check_switches();
        #[cfg(wd23)]let layouts=["wd23-summary","wd23-trend"];
        #[cfg(not(wd23))]let layouts=["wd21"];
        for layout in layouts{
            for scene in ["flat","flat5","subdigit","noise","drift","step","diode","neg","slow","fast","ol","hold","animated-flat","animated-noise","animated-swing"]{
                case(layout,scene);
            }
        }
        #[cfg(wd23)]
        for file in std::env::args().skip(1){check_palette(&file);check_switches();}
    }
}
fn main(){perf::run();}
