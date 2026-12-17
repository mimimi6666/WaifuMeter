// Synthetic readings. The host renderer provides the same RGB565 pixels as
// the firmware for all ranges. Each sample stores only the changed LCD area.
fn save_meter(name:&str,x:usize,y:usize,w:usize,h:usize) {
    let mut data=Vec::with_capacity(w*h*2);
    let fb=&host::emu().fb;
    for row in y..y+h {
        for p in &fb[row*480+x..row*480+x+w] {data.extend_from_slice(&p.to_le_bytes());}
    }
    std::fs::write(format!("{name}.rgb"),data).unwrap();
}
fn panel_meter(name:&str,r:&Reading,sub:u8,on:bool){
    host::reset(0);
    let mut w=dragon::Skin::default();
    w.ohm_on=on;
    let mem=dmm::submem::note(0,r.mode,sub);
    assert!(w.begin(r.mode,sub,mem));
    let delta=7.0*10f32.powi(-(r.main.dec as i32));
    let (lo,hi)=if name=="V0-r6" {(5.0120,5.0461)}else{(r.main.v-delta,r.main.v+delta)};
    display(&mut w,r,0,false,lo,hi);
    if r.mode==15 {w.sensor("TC K")}
    let mut wave=Vec::new();
    let mut stats=None;
    if !r.main.ol {
        let anchors=[0.32f32,0.30,0.44,0.36,0.42,0.39,0.04,0.0,0.26,0.29,0.45,0.36,0.43,0.48,0.39,0.55,1.0,0.73,0.75,0.59,0.63,0.43,0.35,0.36,0.39,0.47,0.49];
        for k in 0..108 {
            let idx=k/4;
            let a=anchors[idx];let b=anchors[(idx+1).min(26)];
            let v=a+(b-a)*(k%4)as f32/4.0+if k%4==0{0.0}else{0.035*(k as f32*2.6).sin()};
            wave.push(lo+v.clamp(0.0,1.0)*(hi-lo));
        }
        wave[107]=r.main.v;
        let avg=(wave.iter().map(|&v|v as f64).sum::<f64>()/wave.len() as f64) as f32;
        stats=Some((lo,hi,avg,0.0));
    }
    w.stats(stats,r.main.dec);
    save_meter(name,0,34,263,221);
    w.toggle_stats();
    w.stats(stats,r.main.dec);
    w.trend(1000,&wave,&mut ui::ChartCache::new());
    save_meter(&format!("{name}_graph"),7,205,255,50);
    if name=="V0-r6"{
        for lang in 0..3 {
            ui::zh::choose(lang);
            w.toggle_stats();
            for i in 0..3 {save_meter(&format!("label_{lang}_{i}"),42+i*84,205,32,16)}
            w.toggle_stats();
            for i in 0..2 {save_meter(&format!("label_{lang}_{}",i+3),29,209+i*25,32,16)}
        }
        ui::zh::choose(0);
        ui::wd_rec(&ui::Status{csv:true,rec_dim:false,..status(0)});
        save_meter("record",108,190,30,15);
    }
}
fn panel_dmm(){
    for is_a in [false,true]{
        let btn=if is_a{Button::Amp}else{Button::Volt};
        let tag=if is_a {"A"}else{"V"};
        for sub in 0..4{
            for idx in 0..8 {
                let (dc,rng,unit,dec,d,a)=if is_a{
                    match idx{
                        0=>(9u8,0,"µA",2,48.26,3.21),
                        1=>(9,1,"µA",1,482.6,32.1),
                        3=>(8,1,"mA",2,48.26,3.21),
                        4=>(7,0,"A",4,0.0483,0.0032),
                        5=>(7,1,"A",3,0.048,0.003),
                        _=>(8,0,"mA",3,48.260,3.215)
                    }
                }else{
                    match idx{
                        0=>(3,0,"mV",3,5.028,0.818),
                        1=>(3,1,"mV",2,50.28,8.18),
                        3=>(1,1,"V",3,5.028,0.818),
                        4=>(1,2,"V",2,5.03,0.82),
                        5=>(1,3,"V",1,5.0,0.8),
                        _=>(1,0,"V",4,5.0284,0.8176)
                    }
                };
                let mode=if sub==1 {dc-if is_a {3}else{1}}else{dc};
                let main=match sub{1=>a,2=>f32::sqrt(d*d+a*a),_=>d};
                let mut r=rd(mode,val(main,dec,unit),(sub>=2).then_some(val(a,dec,unit)),(sub>=2).then_some(val(d,dec,unit)),sub==2);
                r.auto=idx>=6;r.auto_plus=idx==6;r.range=rng;r.cpl_auto=sub==3;
                assert_eq!(ui::range_text(&r),ui::range_items(btn)[idx].0);
                panel_meter(&format!("{tag}{sub}-r{idx}"),&r,sub,false);
            }
        }
    }
    for (tag,button,mode) in [("ohm",Button::Ohm,10),("ohm-on",Button::Ohm,10),("cap",Button::Cap,13)]{
        for idx in 0..8 {
            let (u,dec,n)=if mode==10{
                match idx{
                    0=>("Ω",3,4.703),1=>("Ω",2,47.03),3=>("kΩ",2,4.70),4=>("kΩ",1,47.0),
                    5=>("MΩ",3,0.470),6=>("MΩ",2,0.47),_=>("kΩ",3,4.703)
                }
            }else{
                match idx {
                    1=>("nF",1,22.1),2=>("µF",3,0.022),3=>("µF",2,0.22),4=>("µF",1,2.2),
                    5=>("µF",0,22.),6=>("µF",0,221.),_=>("nF",2,22.08)
                }
            };
            let mut r=rd(mode,val(n,dec,u),None,None,false);
            let range=ui::range_items(button)[idx];
            r.auto=idx==7;
            if let Some(n)=range.1{r.range=n as i8}
            assert_eq!(ui::range_text(&r),range.0);
            panel_meter(&format!("{tag}-r{idx}"),&r,0,tag=="ohm-on");
        }
    }
    for (tag,m,v,aux) in [
        ("diode",12,val(0.6412,4,"V"),Some(val(838.2,1,"Ω"))),
        ("cont",11,val(54.28,2,"Ω"),None),
        ("temp",15,val(25.6,1,"°C"),None),
        ("hz",14,val(1.000,3,"kHz"),None),
        ("ol",10,ol(2,"MΩ"),None)
    ]{
        panel_meter(tag,&rd(m,v,None,aux,false),0,false)
    }
}
fn main(){
    load_asset();
    let s=std::fs::read(std::env::args().nth(1).unwrap()).unwrap();
    custom_skin::load(&s);
    ui::zh::choose(0);
    panel_dmm();
}
