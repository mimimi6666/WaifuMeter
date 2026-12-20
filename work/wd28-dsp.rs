//! Synthetic 50/60 Hz measurements. Run with wd28-check-dsp.ps1.
#![allow(dead_code)]
#[path="wd28fw/firmware/src/harmonics.rs"] mod new;
use new::*;
use std::f64::consts::{TAU,SQRT_2};
fn input(f:f64,pk:f64,dc:f64,phi:f64,extra:&[(usize,f64)]) -> Vec<f32>{
    (0..N).map(|n|{
        let t=TAU*f*n as f64/9600.+phi;
        let sig=t.sin()+extra.iter().map(|&(k,a)| (k as f64*t).sin()*a*0.01).sum::<f64>();
        (dc+sig*pk).round().clamp(-262144.,262143.) as f32
    }).collect()
}
fn measure(mut v:Vec<f32>,gain:f32)->Harmonics {
    let mut h=Harmonics::new();
    if h.load(gain,&mut v) {
        assert!(!h.load(gain,&mut v));
        let n=(1..=30).find(|_|h.step(&v)).unwrap();
        assert!(n==30 || (n==5 && h.status==NO_LOCK));
        assert!(!h.step(&v));
    }
    h
}
fn main() {
    // Synthetic per-row calibration. Apply one offset to total AC power's
    // square root, then recover the fundamental of a known distorted signal.
    for idx in 0..12 {
        let peak=95_000.;
        let h3=0.40;
        let gain=(1.+idx as f64*0.005)*1e-5;
        let offset=0.0008*(idx+1) as f64;
        let mut samples=input(60.,peak,20_000.,0.5,&[(3,h3*100.)]);
        let mut h=Harmonics::new();
        assert!(h.load_cal(1.,&mut samples,(gain as f32,offset as f32),&mut [0.;TAIL]));
        while !h.step(&samples) {}
        assert_eq!(h.status,READY);
        let expected=peak*gain/SQRT_2-offset/(1.+h3*h3).sqrt();
        assert!((h.rms as f64-expected).abs()<1e-5);
        assert!((h.thd-40.).abs()<0.001);
    }
    println!("PASS 12 synthetic gain and offset pairs, DC removed, 40% H3");
    let mut max=[0f64;4];let mut count=0;
    for (rms,pk,w) in [(6.587f64,150000.,vec![(2,5.3676),(4,5.3524),(6,2.6838)]),
       (0.8f64,95000.,vec![(3,-42.),(5,21.),(7,-11.),(9,5.),(11,-2.8),(13,1.2),(15,-0.4)])]{
       let want=w.iter().map(|&(_,x)| x*x).sum::<f64>().sqrt();
       for f in [50.,60.] {
        for shift in [-2.,-1.2,-0.11,0.,0.2,0.7,1.5,2.] {
         for phase in [0.,0.31,1.8,3.] {
          for sign in [1.,-1.] {
            let h=measure(input(f+shift,pk,9000.,phase,&w),(sign*rms*SQRT_2/pk) as f32);
            assert_eq!(h.status,READY);
            let mx=(2..=25).map(|j|{
                let y=w.iter().find(|&&(n,_)|j==n).map_or(0.,|&(_,v)|v.abs());
                (h.pct[j-2] as f64-y).abs()
            }).fold(0f64,f64::max);
            for (a,b) in max.iter_mut().zip([(h.hz as f64-f-shift).abs(),(h.rms as f64/rms-1.).abs()*100.,(h.thd as f64-want).abs(),mx]){*a=a.max(b);}
            count+=1;
          }
         }
        }
       }
    }
    println!("{} mixed waveforms, max errors [Hz, H1 relative %, THD pp, largest bin pp] {:?}",count,max);
    assert!(max[0]<0.01 && max[1]<0.05 && max[2]<0.05 && max[3]<0.06);
    for (freq,pk,status,weak) in [(50.,0.,NO_LOCK,false),(50.,1200.,NO_LOCK,false),(60.,3000.,READY,true),(60.,10000.,READY,false),(55.,32000.,NO_LOCK,false),(50.,261120.,CLIPPED,false),(60.,300000.,CLIPPED,false),(100.,120000.,NO_LOCK,false)]{
        let h=measure(input(freq,pk,0.,0.,&[]),1.);
        assert_eq!((h.status,h.weak_signal()),(status,weak));
    }
    let mut peak=0f32;
    for freq in [50.,60.] {
        let mut aft=0.;
        for i in 0..256 {
            let phi=TAU*i as f64 /256.;
            let v=input(freq,20480.,0.,phi,&[]);
            let b=measure(v,1.);
            assert!(b.status==READY);
            aft+=b.thd;
            let small=measure(input(freq,20480.,-15000.,phi,&[(2,0.05),(3,0.08),(5,0.025),(25,0.02)]),1.);
            for (k,x) in [(2,0.05),(3,0.08),(5,0.025),(25,0.02)] {peak=peak.max((small.pct[k-2]-x).abs());}
        }
        println!("{} Hz, 256 phases, pure sine 20480 peak codes, mean apparent THD {:.6}%",freq,aft/256.);
        assert!(aft/256. < 0.002);
    }
    println!("Injected small tones over 512 cases, largest absolute error {:.6} pp",peak);
    assert!(peak<0.001);
    let mut b=[Harmonics::new();6];
    for i in 1..=12 {
        let a=i as f64 * 0.1;
        b[1]=measure(input(60.,60000.,0.,0.,&[(3,a)]),1.);
        publish(&mut b);
        let n=i.min(4);
        assert_eq!(b[0].frames,n as u8);
        let target=(((i+1-n)..=i).map(|q|(q*q) as f64).sum::<f64>()/n as f64).sqrt()*0.1;
        assert!((b[0].pct[1] as f64-target).abs()<0.001);
    }
    for (f,pk,extra) in [(50.,60000.,1.),(50.,30000.,1.),(50.,30000.,6.)] {
        b[1]=measure(input(f,pk,0.,0.,&[(3,extra)]),1.);
        publish(&mut b);assert_eq!(b[0].frames,1);
    }
    for s in [CLIPPED,NO_LOCK,NEED_DATA] {
        b[1].status=s;publish(&mut b);assert_eq!(b[0].frames,0);
        b[1]=measure(input(50.,30000.,0.,0.,&[(3,1.)]),1.);
        publish(&mut b);assert_eq!(b[0].frames,1);
    }
    println!("PASS 256 mixed cases, 512 pure sine, 512 small-harmonic cases, status & averaging transitions");
}
