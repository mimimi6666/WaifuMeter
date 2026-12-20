//! WD28 50/60 Hz spectral estimate on 200 ms of isolated DMM Wave data.
//! No sample buffers are owned here. The caller lends fft::Work exclusively
//! from load to completion and invalidates the job on source or range change.
//! H2..25 as percent of H1, excluding DC and without a noise gate.
//! The ADC stream is signed, -262144..262143. No screen-code quantisation.

pub const N: usize = 1920;
// At 47.5 Hz (minimum lock) three periods plus interpolation fit in 610.
pub const TAIL: usize = 610;
pub const READY: u8 = 0;
pub const WORKING: u8 = 1;
pub const NO_LOCK: u8 = 2;
pub const CLIPPED: u8 = 3;
pub const NEED_DATA: u8 = 4;

#[derive(Clone, Copy)]
#[repr(C)]
pub struct Harmonics {
    pub hz: f32,
    pub rms: f32,
    pub pct: [f32; 24],
    pub thd: f32,
    gain: f32,
    ratio: f32,
    job: u8,
    pub status: u8,
    pub frames: u8,
    // Raw absolute peak (includes DC) in units of 1024 codes. Fits tail padding.
    pub peak: u8,
    /// Positive H1 zero crossing in samples back from the end of the block.
    pub rise: f32,
}

// Identical to the scope measurement helper, allowing ICF on ARM.
fn sqrt(x: f32) -> f32 {
    if x <= 0.0 {
        return 0.0;
    }
    let mut y = f32::from_bits((x.to_bits() >> 1) + 0x1FBD_1DF5);
    for _ in 0..3 {
        y = 0.5 * (y + x / y);
    }
    y
}

// 2 - 2 cos(x), stable near zero. |x| <= pi/2.
#[inline(never)]
fn coefficient(x: f32) -> f32 {
    let u = x * x;
    u * (1. + u * (-1./12. + u * (1./360. + u * (-1./20160. + u / 1814400.))))
}

// Reinsch form of Goertzel, with a small coefficient for the low bins.
fn amplitude(tmp: &[f32], hz: f32) -> (f32,f32,f32,f32) {
    let k = coefficient(hz * (core::f32::consts::TAU / 9600.));
    let (mut q, mut d) = (0., 0.);
    for &x in tmp {
        d += x - k * q;
        q += d;
    }
    (sqrt(d * d + k * q * (q - d)),k,q,d)
}

// The Goertzel states give the H1 projection at samples N and N-1.
// Run the real sinusoid backwards for at most one period. This rejects
// extra zero crossings from distortion and avoids atan2 or another DFT.
fn rising(k:f32,q:f32,d:f32)->f32 {
    let mut a=d-0.5*k*q;
    let mut b=d+0.5*k*(q-d);
    for j in 1..205 {
        let c=(2.-k)*b-a;
        if b>=0. && c<0. {return j as f32+b/(b-c)}
        a=b;
        b=c;
    }
    1.
}

impl Harmonics {
    // Below 1/32 of the acquisition range, flag limited dynamic range.
    // Raw ADC code width is not effective resolution or an error bound.
    pub fn weak_signal(&self) -> bool {
        self.status == READY && self.ratio > 100. / (2048. * N as f32)
    }

    pub const fn new() -> Self {
        Self { hz: 0., rms: 0., pct: [0.; 24], thd: 0., gain: 0., ratio: 0., job: 0, status: NEED_DATA, frames: 0, peak: 0, rise: 0. }
    }

    // One fresh 200 ms window, placed directly in the FFT workspace by
    // the Wave consumer. Raw integers and their sum fit in i32 exactly.
    #[cfg(not(target_os="none"))]
    pub fn load(&mut self, units_per_code: f32, tmp: &mut [f32]) -> bool {
        self.load_cal(units_per_code,tmp,(units_per_code,0.),&mut [0.;TAIL])
    }

    pub fn load_cal(&mut self, units_per_code:f32, tmp:&mut [f32], cal:(f32,f32), raw:&mut [f32;TAIL])->bool {
        if self.status == WORKING {return false}
        self.status = NEED_DATA;
        if tmp.len() < N || !(units_per_code.abs() > 0.) || !units_per_code.is_finite() {return false}
        let mut sum = 0i32;
        let mut peak = 0u32;
        let mut energy = 0.;
        for &v in &tmp[..N] {
            let code = v as i32;
            peak = peak.max(code.unsigned_abs());
            if peak >= 261120 {self.status = CLIPPED; return false}
            sum += code;
            energy += v*v;
        }
        self.peak = (peak >> 10) as u8;
        // Transient total including DC for range decisions only. Bin 1
        // replaces it with H1 before READY, never expose this as H1.
        self.rms = sqrt(energy / N as f32) * units_per_code.abs();
        let mean = sum as f32 / N as f32;
        // Preserve the actual time-domain samples before Hann weighting.
        raw.copy_from_slice(&tmp[N-TAIL..N]);
        for x in raw { *x-=mean; }
        let mut ac=0.;
        for (i, v) in tmp[..N].iter_mut().enumerate() {
            let x = (i as f32 - N as f32 * 0.5) * (core::f32::consts::PI / N as f32);
            let w = 1. - 0.5 * coefficient(x);
            let z=*v-mean;
            ac+=z*z;
            *v = z * w * w;
        }
        // The RMS offset is a single correction to total AC magnitude.
        // Apportion proportionally, not once per bin; keep DC out of it.
        let codes=sqrt(ac / N as f32);
        let gain=if codes>0. { cal.0.abs()-cal.1/codes } else {0.};
        self.gain = gain * (2. * core::f32::consts::SQRT_2 / N as f32);
        self.job = 0;
        self.frames = 1;
        self.status = WORKING;
        true
    }

    /// One bin per call. True on the transition to a finished job, including
    /// failures. Read hz, rms, pct and thd only when status == READY.
    pub fn step(&mut self, tmp: &[f32]) -> bool {
        if self.status != WORKING { return false; }
        if tmp.len() < N { self.status = NEED_DATA; return true; }
        let j = self.job as usize;
        self.job += 1;
        let hz = if j < 5 { 45. + 5. * j as f32 } else { (j - 4) as f32 * self.hz };
        let (a,k,q,d) = amplitude(&tmp[..N], hz);
        if j < 5 {
            self.pct[j] = a;
            if j == 4 {
                // Three-bin interpolation for a periodic Hann window.
                let b = &self.pct;
                let c = if b[1] >= b[3] { 1 } else { 3 };
                let (l,m,r) = (b[c-1], b[c], b[c+1]);
                let offset = 10. * (r - l) / (l + 2.*m + r);
                // Require at least ~2048 raw peak codes before interpolation.
                if m < 512. * N as f32 || m < 2.*b[4-c] || l > m || r > m || !(offset.abs() <= 2.5) {
                    self.status = NO_LOCK;
                    return true;
                }
                self.hz = 45. + 5.*c as f32 + offset;
            }
        } else if j == 5 {
            if !(self.gain>0. && self.gain.is_finite()) {self.status=NO_LOCK;return true;}
            self.rise=rising(k,q,d);
            self.rms = self.gain * a;
            self.ratio = 100. / a;
            self.thd = 0.;
        } else {
            let p = a * self.ratio;
            self.pct[j-6] = p;
            self.thd += p*p;
            if j == 29 {
                self.thd = sqrt(self.thd);
                self.status = READY;
                return true;
            }
        }
        false
    }

    pub fn h1_peak_codes(&self)->f32 { (400. / N as f32)/self.ratio }
}

// Keep the four latest independent windows in the unused FFT result
// storage. Average power in physical units before normalising. This is
// deliberately not a noise gate: no small bin gets rounded down to zero.
pub fn publish(bank: &mut [Harmonics; 6]) {
    let [out, cur, hist @ ..] = bank;
    if cur.status != READY {
        out.status = cur.status;
        out.frames = 0;
        return;
    }
    let mut n = out.frames.min(3) as usize;
    if (cur.hz - out.hz).abs() > 0.25
        || (cur.rms - out.rms).abs() > out.rms * 0.10
        || (cur.thd - out.thd).abs() > 1.0 {
        n = 0;
    }
    hist.copy_within(0..n, 1);
    hist[0] = *cur;
    out.frames = n as u8 + 1;
    out.status = READY;
    out.hz = 0.;
    out.ratio = 0.;
    out.pct.fill(0.);
    let mut power = 0.;
    for f in &hist[..=n] {
        out.hz += f.hz;
        out.ratio = out.ratio.max(f.ratio);
        let p = f.rms * f.rms;
        power += p;
        for (v, &a) in out.pct.iter_mut().zip(&f.pct) { *v += a * a * p; }
    }
    out.hz /= out.frames as f32;
    out.rms = sqrt(power / out.frames as f32);
    let mut sum = 0.;
    for v in &mut out.pct {
        sum += *v;
        *v = sqrt(*v / power);
    }
    out.thd = sqrt(sum / power);
}
