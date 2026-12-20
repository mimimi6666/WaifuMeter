//! Temporary full-screen H2..H25 inspector for one live DMM Wave stream.
//! The Wave engine still drains the ISR ring, detects gaps, applies its
//! scaling and handles range changes. V/A changes are committed only between streams.
use super::*;
use crate::harmonics::{self, N, READY, NEED_DATA, WORKING};
const IDLE: u16 = N as u16 + 1;
use super::scope_page::{harm_bins,harm_work};

const HEADER: u32 = 1 << 24;
const BADGE: u32 = 1 << 26;
const FOOTER: u32 = 1 << 25;
const ALL: u32 = (1 << 26) - 1;

pub(super) struct Page {
    due: u64,
    holes: u32,
    last_result: u32,
    filled: u16,
    dirty: u32,
    old_mode: scope::TrigMode,
    old_tb: u8,
    selected: u8,
    amps: bool,
    direct: bool,
    dc: bool,
    index: u8, // ascending ranges on the screen, independent of DMM item order
    auto: u8, // 0 locked, 1 AUTO+, 3 AUTO
    small: u8, // consecutive low-peak windows
    guard: u8, // inhibit reversing a recent automatic step up
    trip: u32, // low-current shunt ceiling in calibrated raw codes
    overload: bool,
    cal:(f32,f32),
    overlay:bool,

}

fn item(amps: bool, i:u8) -> u8 {
    if amps {i} else {[5,0,1,2,3,4][i as usize]}
}

impl Page {
    pub(super) fn dc(&self)->bool {self.dc}
    pub(super) fn control(&self) -> (bool,u8,u8) { (self.amps,self.index,self.auto) }
    pub(super) fn scale(&mut self, a:crate::dmm::Ad2Scale, auto:Option<u8>, meter:&crate::dmm::Dmm) {
        self.cal=meter.harmonic_cal(a);
        let row=a.item;
        self.trip=if self.amps && row<4 {
            let limit=if row<2 {0.006} else {0.6};
            ((limit / a.per_code.abs()) as u32).min(257000)
        } else {u32::MAX};
        self.overload=false;
        self.index=if self.amps {row} else if row==5 {0} else {row+1};
        self.auto=auto.unwrap_or(0);
    }

    // During HOLD and modal pages the DMA path can still be live.
    // No peripheral write here. Request the high-current shunt next poll.
    pub(super) fn observe(&mut self, peak:u32) {
        self.overload |= peak > self.trip;
    }
    pub(super) fn overloaded(&self)->bool { self.overload }
    pub(super) fn retreat(&mut self) {
        self.restart();
        self.guard=8;
    }
    fn limit(&self,i:u8)->f32 {
        if self.dc && i==5 {1000.} else if self.amps { [0.0006,0.006,0.06,0.6,6.,10.][i as usize] }
        else { [0.06,0.6,6.,60.,600.,750.][i as usize] }
    }

    // AD2 range transitions only at the normal Wave request boundary.
    // Fast up for saturation. Require four complete, quiet windows to
    // step down. AUTO+ keeps the meter's more conservative V / mA floor.
    pub(super) fn autorange(&mut self, clip:bool) -> Option<u8> {
        let i=self.index;
        let up=clip || self.small==255;
        let mut to=i;
        if up {
            // A clipped mV row may have a DC bias invisible on AC V.
            // Do not loop back until an explicit new AUTO selection.
            if !self.amps && i==1 {self.guard=255;}
            else if self.guard!=255 {self.guard=8;}
            self.small=0;
            if self.amps && i<4 && (clip || i%2==1) {to=4;}
            else if i<5 { to+=1; }
        } else if self.small>=4 {
            self.small=0;
            let floor=if self.auto==1 || self.guard==255 {2} else {0};
            if i>floor {to-=1;}
        }
        if i!=to {Some(item(self.amps,to))} else {None}
    }

    // A new range starts a new ADC stream. Discard both the old scale's
    // partial bins and the last completed result.
    pub(super) fn restart(&mut self) {
        let [shown, job, ..] = harm_bins();
        // Do not starve the bars by queuing the same header every
        // pass if the stream keeps reporting overruns.
        if shown.status != NEED_DATA {self.dirty = ALL;}
        shown.frames = 0;
        job.status = NEED_DATA;
        shown.status = NEED_DATA;
        self.small = 0;
        self.due = 0;
        self.filled = IDLE;
        self.holes = crate::logger::wave::dropped();
        self.last_result = 0;
    }

    #[inline(never)]
    pub(super) fn paint(&mut self, hold: bool, full: bool) {
        let bits = if full {
            u32::MAX
        } else {
            // Spread the two large text blocks over consecutive passes.
            // Fold one column into the footer pass, keeping the same cadence.
            let labels = self.dirty & (HEADER | FOOTER | BADGE);
            let cols = self.dirty & (HEADER-1);
            if labels==HEADER|FOOTER { HEADER }
            else if labels & (HEADER|BADGE)!=0 {labels}
            else {labels | (cols & cols.wrapping_neg())}
        };
        self.dirty &= !bits;
        let (bank,p)=harm_work();
        crate::harmonic_ui::draw(&bank[0], self.amps, hold, self.selected, bits, self.index,self.auto,self.direct,self.dc,self.overlay.then_some(p));
    }

    // Held only inside RingSrc::drain on the main loop. The arena is
    // revalidated once per drain, never touched by the AD2 interrupt.
    pub(super) fn sink(&mut self) -> Option<(&mut u16, &'static mut [f32])> {
        if self.filled as usize >= N { return None; }
        if let Some(buf) = crate::diskbuf::fft_work(false) {
            Some((&mut self.filled, &mut buf[..N]))
        } else {
            self.restart();
            None
        }
    }

    #[inline(never)]
    pub(super) fn tick(&mut self, sc: &Scope, now: u64, fs: Option<u32>) {
        // Discard the entire average on a gap, stale stream or range change.
        if sc.s.run && (crate::logger::wave::dropped() != self.holes ||
            (self.last_result != 0 && (now as u32).wrapping_sub(self.last_result) >= 1200) ||
            (self.due != 0 && now >= self.due + 900)) {
            self.restart();
        }
        // After the first live frame, follow the stream, not the Auto
        // trigger cadence. Drain the next window while painting the last
        // result, retaining neither a pointer nor a second sample buffer.
        if sc.s.run && self.filled == IDLE && now >= self.due
            && (fs == Some(9600) || (self.due != 0 && sc.wave_fs() == 9600))
            && crate::diskbuf::fft_work(true).is_some() {
            self.filled = 0;
            self.due = now + 300;
        }
        if self.dirty != 0 {
            self.paint(!sc.s.run, false);
            return;
        }
        if !sc.s.run || self.filled as usize != N { return; }
        let (bank,plot) = harm_work();
        let job = &mut bank[1];
        let Some(tmp) = crate::diskbuf::fft_work(false) else {
            self.restart();
            return;
        };
        // At most three bins per pass (less work than one bar). WaveScale.b is per group of
        // 512 raw codes. The offset disappears when removing DC.
        if job.status == WORKING {
            if !(0..3).any(|_| job.step(tmp)) {return}
        } else {
            let started=job.load_cal(sc.wave_scale_now().b / 512.,tmp,self.cal,&mut plot.raw);
            if started {
                let full=self.limit(self.index);
                let over=job.rms>full;
                if self.auto!=0 && self.index<5 && (over || job.peak>=220) {
                    self.small=255;
                    return;
                }
                if over {
                    job.status=harmonics::CLIPPED;
                    self.small=0;
                } else if self.auto!=0 {
                    // Scale by the actual AD2 transfer function. The last
                    // current and voltage rows have unusually large ADC spans.
                    if self.guard!=255 { self.guard=self.guard.saturating_sub(1); }
                    let next=self.limit(self.index.saturating_sub(1));
                    let code=sc.wave_scale_now().b.abs()/512.;
                    // Preserve the top of the peak bucket. A narrow spike
                    // must not push the next shunt beyond its useful range.
                    let quiet=job.peak<=14 && job.rms>code*128. &&
                        job.rms < next*0.7 &&
                        (job.peak as f32+1.) * 1024. * code < next*0.85;
                    self.small=if (self.guard==0 || self.guard==255) && quiet {
                        self.small.saturating_add(1)
                    } else {0};
                }
                if !over {return;}
            }
        }
        self.filled = IDLE;
        self.last_result = now as u32;
        if bank[1].status != bank[0].status || bank[1].status == READY {
            if bank[1].status==READY { plot.capture(&bank[1]); }
            harmonics::publish(bank);
            self.dirty = ALL;
        }
    }
}

impl App {
    #[inline(never)]
    pub(super) fn harm_open(&mut self, now: u64) {
        let mut s = self.scope.s;
        self.reset_harmonic_view();
        self.harm = Some(Page {
            old_mode: s.mode, old_tb: s.tb as u8,
            holes: 0, last_result: 0, filled: IDLE,
            amps: self.scope.wave_scale_now().amps,
            selected: 2, due: 0, dirty: 0, index:0,auto:0,direct:false,dc:self.dmm.sub()==0,small:0,guard:0,trip:u32::MAX,overload:false,cal:(0.,0.),overlay:false,
        });
        let h=self.harm.as_mut().unwrap();
        if let Some(a)=self.dmm.ad2_scale() {h.scale(a,self.wave_auto,&self.dmm);}
        h.restart();
        s.run=true;
        s.tb = 17; // 5 ms/div, 9600 S/s. Direct AD2 before pack10.
        s.mode = scope::TrigMode::Auto;
        self.scope_set(s, now);
        self.redraw = true;
    }

    pub(super) fn harm_close(&mut self, now: u64) {
        if let Some(h) = &self.harm {
            let mut s = self.scope.s;
            s.tb = h.old_tb as usize;
            s.mode = h.old_mode;
            self.harm = None;
            self.panel=0;
            self.scope_set(s, now);
            self.redraw = true;
        }
    }

    #[inline(never)]
    pub(super) fn harm_gesture(&mut self, clk: &mut Clock, g: Gesture) {
        let Some(h) = &mut self.harm else { return };
        if self.scope.hold { return; }
        let p = match g {
            Gesture::Tap(p) => p,
            Gesture::KeyDown(0) => return self.show(View::Menu, clk),
            Gesture::KeyDown(1) => crate::touch::Point { x: 430, y: 20 },
            _ => return,
        };
        if p.y < 45 {
            if p.x < 75 {
                if h.direct { self.show(View::Menu,clk); } else { self.harm_close(clk.now_ms()); }
            } else if p.x < 202 {
                self.harm_panel(2);
            } else if p.x < 385 {
                let panel=if h.auto==0 {6+h.index} else {5};
                self.harm_panel(panel);
            } else {
                let mut s = self.scope.s;
                s.run = !s.run;
                if s.run {
                    h.restart();
                    h.dirty |= HEADER | BADGE;
                } else {
                    h.filled = IDLE;
                    harm_bins()[1].status = NEED_DATA;
                    h.dirty |= HEADER | BADGE;
                }
                self.scope_set(s, clk.now_ms());
            }
            return;
        }
        if p.x >= 400 && p.y < 94 && !self.scope.s.run && harm_bins()[0].status==READY {
            let cur = &harm_bins()[0];
            if crate::scope_csv::start_harm(cur, h.amps, cur.frames) {
                self.scope.hold = true;
                self.toast(clk.now_ms(), "Saving CSV...", true);
            } else {
                self.toast(clk.now_ms(), "CSV save failed", false);
            }
            return;
        }
        if (90..265).contains(&p.y) && harm_bins()[0].status==harmonics::CLIPPED {
            let panel=if h.auto==0 {6+h.index} else {5};
            self.harm_panel(panel);
            return;
        }
        if p.y<94 || h.overlay {
            h.overlay=!h.overlay;
            h.dirty |= ALL | BADGE;
            return;
        }
        let old = h.selected;
        let new = match (p.x, p.y) {
            (6..=473, 100..=263) => 2 + ((p.x - 6) / 39 + 12 * ((p.y - 100) / 82)) as u8,
            (0..=57, 264..) => if old > 2 { old - 1 } else { 25 },
            (422.., 264..) => if old < 25 { old + 1 } else { 2 },
            _ => return,
        };
        h.selected = new;
        h.dirty |= FOOTER | (1 << (old - 2)) | (1 << (new - 2));
    }
    // 0/1 are the home pages. 2 selects an input, 3/4 confirm V/A.
    // 5 chooses AUTO and 6..11 choose an ascending manual range.
    pub(super) fn menu_turn(&mut self, more:bool) {
        if self.panel!=(more as u8) {
            self.panel=more as u8;
            // No asset reload and no full-screen animation on each swipe.
            if !self.redraw { crate::harmonic_ui::menu(more); }
        }
    }

    pub(super) fn harm_panel(&mut self, panel:u8) {
        self.panel=panel;
        self.redraw=true;
    }

    /// Executed only by the main loop between stopping the old logger
    /// and starting the new one, never by a gesture or by the AD2 ISR.
    #[inline(never)]
    pub fn harm_input(&mut self, clk:&mut Clock, amps:bool) {
        if self.panel != (if amps {4} else {3}) {
            self.wave_req=None;
            return;
        }
        let direct=self.harm.as_ref().map_or(true,|h|h.direct);
        if self.scope.wave_on() {
            self.wave_close(clk,false);
            self.wave_req=None;
        }
        // Wake the isolated rail first, including a MENU opened from GEN.
        if self.view==View::Menu {self.show(View::Dmm,clk);}
        self.panel=0;
        self.dmm.select(clk,if amps {4} else {0});
        self.func_changed();
        self.wave_open(clk);
        if self.scope.wave_on() {
            self.wave_auto=Some(3);
            self.harm_open(clk.now_ms());
            if let Some(h)=&mut self.harm { h.direct=direct; }
            self.scope.take_wave_restart();
            self.wave_req=None;
        }
    }

    #[inline(never)]
    pub(super) fn panel_gesture(&mut self,clk:&mut Clock,g:Gesture) {
        if self.scope.hold && self.harm.is_some() {return}
        let p=match g {
            Gesture::Tap(p)=>p,
            Gesture::KeyDown(0)=>crate::touch::Point{x:80,y:290},
            _=>return,
        };
        let (x,y)=(p.x,p.y);
        let panel=self.panel;
        if (268..316).contains(&y) && (8..472).contains(&x) {
            if x<180 {
                if panel==2 && self.harm.is_some(){ self.show(View::Menu,clk);return }
                self.harm_panel(if panel==3 || panel==4 {2} else {0});
            } else if x>=188 {
                match panel {
                    2 => self.harm_panel(0),
                    3|4 => {
                        if crate::csvlog::active() || (self.harm.is_none() &&
                            (self.logger_busy || crate::hy3131::streaming())) {
                            self.toast(clk.now_ms(),"Stop recording first",false);
                            return;
                        }
                        // No input changes until the user explicitly confirms.
                        self.wave_req=Some(WaveReq::Input(panel==4));
                    }
                    _ => {
                        if let Some(h)=&mut self.harm {
                            let auto=panel==5;
                            let i=if auto {h.index} else {panel-6};
                            self.wave_auto=if auto {Some(3)} else {None};
                            h.guard=0;
                            h.restart();
                            self.wave_req=Some(WaveReq::Range(item(h.amps,i)));
                            self.panel=0;
                            let mut sc=self.scope.s;
                            sc.run=true;
                            self.scope_set(sc,clk.now_ms());
                            self.redraw=true;
                        }
                    }
                }
            }
        } else if panel==2 && (58..250).contains(&y) {
            if (10..235).contains(&x) {self.harm_panel(3)}
            if (245..470).contains(&x) {self.harm_panel(4)}
        } else if panel>=5 && (10..470).contains(&x) {
            if (51..102).contains(&y) { self.harm_panel(5) }
            if (126..244).contains(&y) && (x-10)%155<150 && (y-126)%60<56 {
                self.harm_panel(6+(((y-126)/60)*3+(x-10)/155) as u8)
            }
        }
    }
}
