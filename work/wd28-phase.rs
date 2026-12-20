//! Offline checks for the measured two-cycle overlay. No hardware, no calibration writes.
#![allow(dead_code)]
#[path="wd28fw/firmware/src/harmonics.rs"] mod h;
use h::*;
use std::f64::consts::TAU;
fn main() {
    let mut tests=0;
    let mut worst=0.0f64;
    let mut err=0.0f64;
    for f in [47.55,48.,49.98,50.,50.2,52.45,57.55,59.99,60.,60.04,62.,62.45] {
        for j in 0..128 {
            let phase=j as f64*TAU/128.;
            for r in [0.,0.016,0.27] {
                let mut x=[0.;N];
                let mut raw=[0.;TAIL];
                let mut a=Harmonics::new();
                let sample=|i:usize| {
                    let t=i as f64*TAU*f/9600.+phase;
                    (98000.+75000.*(t.sin()+r*(3.*t+0.9).sin())).round() as f32
                };
                for (i,v) in x.iter_mut().enumerate(){*v=sample(i);}
                assert!(a.load_cal(1.,&mut x,(1.022,32.),&mut raw));
                while !a.step(&x){}
                assert_eq!(a.status,READY,"{f} {j} {r}");
                let p=9600./a.hz as f64;
                let pos=TAIL as f64-a.rise as f64-2.*p;
                assert!(pos>=0. && pos+2.*p<=TAIL as f64-1.);
                let theta=((N-TAIL) as f64+pos)*TAU*f/9600.+phase;
                assert!(theta.cos()>0.999);
                worst=worst.max(theta.sin().abs()*p/TAU);
                err=err.max((a.h1_peak_codes() as f64/75000.-1.).abs());
                assert!((a.thd as f64 -100.*r).abs()<0.04);
                let left=sample(N-TAIL)-raw[0];
                for k in 0..TAIL {assert!(((sample(N-TAIL+k)-raw[k])-left).abs()<0.02);}
                tests+=1;
            }
        }
    }
    println!("{tests} traces 47.55..62.45 Hz: max H1 crossing offset {worst:.6} samples; raw H1 peak error {:.6}%",100.*err);
    assert!(worst<0.06 && err<0.0001);
    println!("PASS unwindowed raw minus DC, two cycles in bounds, phase and peak");
}
