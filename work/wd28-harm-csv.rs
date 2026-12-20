//! Offline test for the real DLG -> virtual CSV read path. No live USB needed.
//! rustc --edition 2021 --cfg test -C opt-level=1 wd28-harm-csv.rs
#![allow(dead_code,unused_imports)]
#[path = "wd28fw/firmware/src/dlog.rs"] mod dlog;
#[path = "wd28fw/firmware/src/pack10.rs"] mod pack10;
#[path = "wd28fw/firmware/src/scope_csv.rs"] mod scope_csv;
#[path = "wd28fw/firmware/src/harmonics.rs"] mod harmonics;
#[path = "wd28fw/firmware/src/ident.rs"] mod ident;
use core::sync::atomic::{AtomicU8,Ordering::SeqCst};
static BUSY: AtomicU8 = AtomicU8::new(0);
mod screenshot {
    pub fn busy()->bool { super::BUSY.load(super::SeqCst)==1 }
    pub fn start_csv()->bool { super::BUSY.load(super::SeqCst)!=5 }
}
mod csvlog { pub fn writing()->bool { super::BUSY.load(super::SeqCst)==2 } }
mod fastlog { pub fn holds_disk()->bool { super::BUSY.load(super::SeqCst)==3 } }
mod upload { pub fn busy()->bool { super::BUSY.load(super::SeqCst)==4 } }
fn serialized()->Vec<u8>{
    let mut b=vec![0;scope_csv::len() as usize];
    for (i,s) in b.chunks_mut(512).enumerate() { scope_csv::fill((i*512) as u32,s); }
    let mut c=vec![0;b.len()];
    scope_csv::fill(0,&mut c);
    assert_eq!(b,c);
    b
}
fn close(f:&str,expected:f32){
    let x=f.parse::<f32>().unwrap();
    assert!((x-expected).abs()<=expected.abs()*0.000051,"{} != {}",f,expected);
}
fn waveform(){
    let mut b=[0u8;96];
    for i in 0..64 { pack10::set(b.as_mut_ptr(),i,(i*12) as u16); }
    let r=pack10::Codes::new(b.as_ptr(),0,64,64);
    scope_csv::set(r,1.,0.25,10000.,9,&scope_csv::Hdr::new(),true);
    let buf=serialized();
    let mut g=dlog::Gen::open(&buf[..],buf.len() as u32).unwrap();
    assert_eq!(g.info.rows,64);
    let mut csv=vec![0;g.info.csv as usize];
    g.read(0,&mut csv);
    let s=std::str::from_utf8(&csv).unwrap();
    assert!(s.starts_with("time_s,amperes\r\n"));
    assert_eq!(s.lines().count(),65);
    close(s.lines().nth(64).unwrap().split(',').nth(1).unwrap(),190.);
}
fn bins(frames:u8,weak:bool)->harmonics::Harmonics {
    let mut bank=[harmonics::Harmonics::new();6];
    for i in 0..frames {
        let mut tmp:[f32;harmonics::N]=core::array::from_fn(|k| {
            let ph=(k as f32)*std::f32::consts::TAU/160.0+0.11*i as f32;
            let x=ph.sin()+0.1*(ph*3.).sin()+0.0009*(ph*25.).sin();
            (x*if weak{4096.}else{40000.}).round()
        });
        assert!(bank[1].load(0.0000241,&mut tmp));
        for i in 0..30 {assert_eq!(bank[1].step(&tmp),i==29);}
        harmonics::publish(&mut bank);
    }
    let h=bank[0];
    assert_eq!(h.frames,frames);
    assert_eq!(h.weak_signal(),weak);
    assert_eq!(h.status,harmonics::READY);
    assert!((h.pct[1]-10.).abs()<0.02);
    assert!((h.pct[23]-0.09).abs()<0.01);
    h
}
fn main(){
    waveform();
    let mut h=bins(1,false);
    let old=serialized();
    for val in 1..=5 {
        BUSY.store(val,SeqCst);
        assert!(!scope_csv::start_harm(&h,false,1));
        if val<5 { assert_eq!(old,serialized()); }
    }
    BUSY.store(0,SeqCst);
    for status in 1..=4 {
        h.status=status;
        assert!(!scope_csv::start_harm(&h,false,1));
    }
    h.status=0;
    for avg in [0,5,255] { assert!(!scope_csv::start_harm(&h,false,avg)); }
    let mut cases=0;
    for (model,name) in ["DM40A","DM40B","DM40C"].into_iter().enumerate() {
      ident::set_model(model as u8,model as u8);
      for (amps,extra) in [(false,None),(true,None),(true,Some(0.0000000000135325)),(true,Some(9.9999999)),(false,Some(999.9999))] {
        for frames in 1..=4 {
            let mut h=bins(frames,frames%2==1);
            if let Some(rms)=extra { h.rms=rms; h.pct[0]=0.; }
            let rms=h.rms;
            assert!(scope_csv::start_harm(&h,amps,h.frames));
            h.rms=9.0; // changing the live bins cannot change the snapshot
            let buf=serialized();
            h.rms=rms;
            let n=buf.len() as u32;
            let mut g=dlog::Gen::open(&buf[..],n).unwrap();
            assert_eq!(g.info.kind,dlog::KIND_SCOPE);
            assert_eq!(g.info.valid,n);
            assert_eq!(g.info.rows,0);
            assert_eq!(g.info.csv,500);
            assert_eq!(n,552);
            let mut csv=vec![0;g.info.csv as usize];
            for (i,s) in csv.chunks_mut(17).enumerate().rev(){g.read((17*i) as u32,s);}
            let s=std::str::from_utf8(&csv).unwrap();
            assert!(s.ends_with("\r\n"));
            assert_eq!(s.lines().count(),2);
            let header=s.lines().next().unwrap().split(',').collect::<Vec<_>>();
            assert_eq!(header[..5],["H1_Hz",if amps {"H1_Arms"} else {"H1_Vrms"},"THD_F_pct","avg_frames","low_signal"]);
            let data=s.lines().nth(1).unwrap().split(',').collect::<Vec<_>>();
            assert_eq!((header.len(),data.len()),(30,30));
            assert_eq!((header[29],data[29]),("model",name));
            close(data[0],h.hz); close(data[1],rms); close(data[2],h.thd);
            assert_eq!(data[3],frames.to_string());assert_eq!(data[4],(h.weak_signal() as u8).to_string());
            for i in 0..24 {
                assert_eq!(header[5+i],format!("H{}%",i+2));
                close(data[5+i],h.pct[i]);
            }
            let mut bad=buf.clone();
            bad[40]^=1;
            assert!(dlog::Gen::open(&bad[..],n).is_none());
            assert!(dlog::Gen::open(&buf[..buf.len()-1],n-1).is_none());
            if frames==4 && !amps && model==0 && extra.is_none() {println!("{} DLG bytes -> {} CSV bytes\n{}",n,g.info.csv,s);}
            cases+=1;
        }
      }
    }
    waveform();
    println!("PASS {cases}, A/B/C, V/A, 1..4 frames, 25 harmonics, weak flag, exponent/rounding, random read, CRC, truncation, guard checks, regular scope before & after");
    // Precision through the serializer, independent of the H1 display format.
    // Inputs are post-calibration engineering values, not analog measurements.
    for (amp, value) in [(false,114.89_f32),(false,115.04),(false,115.98),
                         (true,0.013604),(true,0.023215),(true,0.00031258)] {
        let mut h=bins(4,false);
        h.rms=value;
        assert!(scope_csv::start_harm(&h,amp,4));
        let data=serialized();
        let mut g=dlog::Gen::open(&data[..],data.len() as u32).unwrap();
        let mut csv=vec![0;g.info.csv as usize];
        g.read(0,&mut csv);
        let s=std::str::from_utf8(&csv).unwrap();
        let col=|n:usize|s.lines().nth(n).unwrap().split(',').nth(1).unwrap();
        assert_eq!(col(0),if amp{"H1_Arms"}else{"H1_Vrms"});
        close(col(1),value);
        assert!((col(1).parse::<f32>().unwrap()-value).abs()<=value.abs()*0.000001);
    }
    println!("PASS 6 additional H1 precision round trips on synthetic V/A readings");
}
