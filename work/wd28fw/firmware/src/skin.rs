// WDSKIN is data only. Load once, before the first frame or USB service.
// Face and sprite geometry stay fixed. Optional taps are clipped. Logical
// numbers outside this allow-list always use the trusted WDANIM chain/CRC.
static mut CUSTOM:u8=0;
static mut BREATHE:u8=0;
#[cfg_attr(target_os="none",link_section=".bkp_bss")]
static mut SKIN_CRC:[u32;98]=[0;98];
#[cfg_attr(target_os="none",link_section=".bkp_bss")]
static mut SKIN_PAL:[u16;256]=[0;256];
#[cfg_attr(target_os="none",link_section=".sram_bss")]
static mut MARK:[u8;1200]=[0;1200];
// Optional extensions of CRC-checked page 0. Palette index zero is
// transparent. Both sprites use the same fixed 24 x 18 area.
#[repr(C)]
#[derive(Clone,Copy)]
pub struct Companion {
    pub palette: [u16;16],
    pub pixels: [u8;216],
}
#[repr(C)]
#[derive(Clone,Copy)]
struct PetBlock {
    tag: u32,
    image: Companion,
}
#[repr(C)]
struct Extras {
    main: PetBlock,
    eye: PetBlock,
    tag: u32,
    hits: [[u8;4];2],
}
const _: () = assert!(core::mem::size_of::<Extras>() == 516);
const NONE:PetBlock=PetBlock{tag:0,image:Companion{palette:[0;16],pixels:[0;216]}};
#[cfg_attr(target_os="none",link_section=".sram_bss")]
static mut PET:Extras=Extras{main:NONE,eye:NONE,tag:0,hits:[[0;4];2]};
#[inline]
pub fn companion(blink:bool)->Option<&'static Companion>{
    // Written only by open(), before the UI can draw. A missing or
    // rejected overlay cannot reactivate data left by a previous one.
    let block=unsafe{&*core::ptr::addr_of!(PET)};
    if !custom() || block.main.tag!=u32::from_ne_bytes(*b"PET1") {return None}
    Some(if blink && block.eye.tag==u32::from_ne_bytes(*b"EYE1") {&block.eye.image} else {&block.main.image})
}
#[inline(never)]
fn valid_areas(areas:&[[u8;4];2])->bool{
    let [l,r]=areas;
    let mut apart=false;
    for k in 0..2 {
        let (min,max)=if k==0 {(39,256)} else {(8,255)};
        let (x,w,y,h)=(l[k],l[k+2],r[k],r[k+2]);
        let left_end=x as u16+w as u16;
        let right_end=y as u16+h as u16;
        if x<min || y<min || w<12 || h<12 || left_end>max || right_end>max {return false}
        apart |= left_end<=y as u16 || right_end<=x as u16;
    }
    apart
}
// Both portrait buttons own their full padded hit areas, including during gestures.
#[inline(never)]
pub fn control_hit(x:u16,y:u16)->bool{
    (427..471).contains(&x) && (159..249).contains(&y)
}
#[inline]
pub fn hanger_hit(x:u16,y:u16)->bool{y<201 && control_hit(x,y)}
#[inline]
pub fn hold_hit(x:u16,y:u16)->bool{y>=201 && control_hit(x,y)}
#[inline(never)]
pub fn horn(x:u16,y:u16)->u8{
    // A custom rectangle can overlap the status strip or controls, but cannot steal a tap.
    if (y<34 && !(310..412).contains(&x)) || (y<42 && x<295) || control_hit(x,y) {return 0}
    #[cfg_attr(target_os="none",link_section=".rodata.a2.horn")]
    static DEFAULT:[[u8;4];2]=[[71,19,43,78],[155,8,46,76]];
    let b=unsafe{&*core::ptr::addr_of!(PET)};
    let a=if custom() && b.tag==u32::from_ne_bytes(*b"HIT1") && valid_areas(&b.hits)
        {&b.hits}else{&DEFAULT};
    for i in 0..2 {
        let [u,v,w,h]=a[i];
        if x.wrapping_sub(224+u as u16)<w as u16 && y.wrapping_sub(v as u16)<h as u16 {return (i+1) as u8}
    }
    0
}
static mut ROLES:[u16;6]=[0;6];
static mut FADE:[u16;16]=[0;16];
#[inline]
pub fn custom()->bool{unsafe {CUSTOM!=0}}

#[inline(never)]
fn skin_slot(id:usize)->Option<usize>{
    Some(match id {
        1..=16=>id,156..=171=>id-139,248=>33,
        81..=95=>id-47,236..=247=>id-187,100..=137=>id-39,
        _=>return None,
    })
}
#[inline]
pub fn portrait_palette()->&'static [u16;256] {
    if custom(){unsafe {&*core::ptr::addr_of!(SKIN_PAL)}}else{&PAL}
}

#[inline(never)]
fn load_skin(dev:&mut dyn crate::msc::BlockDevice,map:&mut [u16;PAGES]) {
    use crate::upload::{SKIN_NAME,SKIN_SIZE,skin_matches};
    let mut chain=[0u16;99];
    let Some((base,1,SKIN_SIZE,99))=calbackup::chain_of(dev,&SKIN_NAME,&mut chain) else{return};
    if !skin_matches(dev,base,&chain) {return}
    let h=&diskbuf::blocks()[0];
    // All fields have been checked by upload::valid_skin_header. A
    // restore pack deliberately keeps the original WD10 mappings.
    if h[438]!=0 {return}
    let mut roles=[0u16;6];
    for (i,c) in roles.iter_mut().enumerate(){
        *c=u16::from_le_bytes([h[424+2*i],h[425+2*i]]);
    }
    for (id,block) in map.iter_mut().enumerate(){
        if let Some(k)=skin_slot(id){*block=(base+chain[k] as u32-2)as u16;}
    }
    // Only the UI task can reach these statics. Unaligned LE bytes are
    // copied once into fixed-size little-endian MCU arrays. No raw offsets.
    unsafe {
        core::ptr::copy_nonoverlapping(h.as_ptr().add(32),core::ptr::addr_of_mut!(SKIN_CRC).cast(),392);
        core::ptr::copy_nonoverlapping(h.as_ptr().add(448),core::ptr::addr_of_mut!(SKIN_PAL).cast(),512);
        core::ptr::copy_nonoverlapping(h.as_ptr().add(1024),core::ptr::addr_of_mut!(MARK).cast(),1200);
        core::ptr::copy_nonoverlapping(h.as_ptr().add(2224),core::ptr::addr_of_mut!(PET).cast(),516);
        BREATHE=h[436];
        ROLES=roles;
        for i in 0..16 {FADE[i]=mixed(roles[0],roles[3],(i as u32*h[437] as u32+7)/15);}
        BASE_READY=true; CUSTOM=1;
    }
}
// Byte codes 244..252 are absent in the built-in bitmap. They encode 1..9
// zeros. An incompatible replacement fails the compile-time assertion.
static mut BASE_READY:bool=false;
const fn pack_mark()->[u8;805] {
    let src=include_bytes!("wd_mark.bin");
    let mut code=[0;805];
    let (mut i,mut n)=(0,0);
    while i<src.len() {
        let v=src[i];i+=1;
        assert!(v<244 || v>252);
        if v==0 {
            let mut len=1;
            while i<src.len()&&src[i]==0&&len<9 {len+=1;i+=1;}
            code[n]=243+len;
        }else{code[n]=v;}
        n+=1;
    }
    assert!(i==1200 && n==805);
    code
}
#[inline(never)]
fn unpack_mark(){
    static CODE:[u8;805]=pack_mark();
    // UI main-loop only, before the first lookup with no skin.
    unsafe {
        let mut pos=0;
        let dest=&mut *core::ptr::addr_of_mut!(MARK);
        dest.fill(0);
        for &v in &CODE {
            if (244..=252).contains(&v) {pos+=(v-243) as usize;}
            // pack_mark consumes exactly 1200 bytes by const assertion.
            // Every literal corresponds to one input byte and every run
            // advances by exactly the encoded number of original zeros.
            else {*dest.get_unchecked_mut(pos)=v;pos+=1;}
        }
        BASE_READY=true;
    }
}
#[inline]
pub fn mark_byte(i:usize)->u8{
    unsafe {
        if !BASE_READY {unpack_mark()}
        MARK[i]
    }
}
#[inline]
pub fn mark_ink(old:&[u16;16],i:usize)->u16{
    if custom(){unsafe {FADE[i]}}else{old[i]}
}
// Ordered dark surfaces, then foreground inks. A non-theme background
// such as a warning keeps both members of its deliberately chosen pair.
#[inline(never)]
fn role(c:u16)->usize {
    const SWATCH:[u16;19]=[0x1064,0x20c6,0x2928,0x3108,0x314a,0x394a,
        0x3969,0x418a,0x396a,0x49cd,0x6211,0x8294,0xddff,0xde3c,0xffdf,
        0xbd9b,0xb519,0xb53b,0x5a2d];
    if custom(){for i in 0..SWATCH.len(){if c==SWATCH[i]{return i}}}
    SWATCH.len()
}
#[inline(never)]
pub fn color(c:u16)->u16{
    let r=unsafe{&*core::ptr::addr_of!(ROLES)};
    match role(c){
        0..=1=>r[0], 2..=8=>r[4], 9..=11=>mixed(r[4],r[3],7),
        12..=13=>r[3], 14=>r[2], 15..=17=>mixed(r[0],r[2],23),
        18=>mixed(r[0],r[2],10), _=>c,
    }
}
// The original key, HOLD and header artwork contains dozens of
// antialiased contour colours. Reconstruct coverage in theme space.
#[inline(never)]
pub fn sprite(c:u16)->u16 {
    if !custom(){return c}
    let r=unsafe{&*core::ptr::addr_of!(ROLES)};
    match c>>11 {
        0..=3=>r[0],
        4..=8=>r[4],
        28..=31=>r[2],
        24..=27=>r[3],
        y=>mixed(r[4],r[3],(y-8) as u32*2),
    }
}
#[inline]
pub fn value()->u16{if custom(){unsafe{ROLES[1]}}else{0xffdf}}
#[inline]
pub fn pick()->u16{if custom(){unsafe{ROLES[5]}}else{0xddff}}
#[inline]
pub fn paper()->u16{if custom(){unsafe{ROLES[0]}}else{0x1064}}

#[inline(never)]
pub fn pair(fg:u16,bg:u16)->(u16,u16){
    // A warning's text on a status background stays with the warning.
    match role(bg) {
        12=>(color(fg),pick()),
        0..=11=> (color(fg),color(bg)),
        _=>(fg,bg),
    }
}
