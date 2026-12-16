// Synthetic RAM medium. No firmware/bootloader is run here.
const BSPI:usize=4096;
const ROOT:usize=5*BSPI;
const END:usize=9*BSPI;
const NAME:&[u8;11]=if cfg!(skin){b"WDSKIN  DAT"}else if cfg!(asset){b"WDANIM  DAT"}else if cfg!(fw){b"DM40WD18BIN"}else{b"DM40WD17BIN"};
const UPDATE:bool=cfg!(fw)||cfg!(back);
const TARGET:&[u8;11]=if UPDATE {b"DM40FW  BIN"}else{NAME};
use std::sync::atomic::{AtomicBool,Ordering::SeqCst};
static FAIL_ROOT:AtomicBool=AtomicBool::new(false);
static READ_ERROR:AtomicBool=AtomicBool::new(false);
static FAIL_WRITE:AtomicBool=AtomicBool::new(false);
fn put16(s:&mut [u8],i:usize,n:u16){s[i..i+2].copy_from_slice(&n.to_le_bytes())}
fn put32(s:&mut [u8],i:usize,n:u32){s[i..i+4].copy_from_slice(&n.to_le_bytes())}
fn record(s:&mut [u8],name:&[u8;11],c:u16,z:u32){
    s[..32].fill(0);s[..11].copy_from_slice(name);s[11]=0x20;
    put16(s,26,c);put32(s,28,z)
}
fn add_fixture(b:&mut [u8],name:&[u8;11],blob:&[u8])->usize{
    let slot=(ROOT..END).step_by(32).find(|&p|b[p]==0).unwrap();
    let cl:Vec<_>=(2usize..4089).filter(|&k| b[BSPI+2*k..BSPI+2*k+2]==[0,0]).take(blob.len().div_ceil(BSPI)).collect();
    assert_eq!(cl.len(),blob.len().div_ceil(BSPI));
    record(&mut b[slot..],name,cl[0] as u16,blob.len() as u32);b[slot+11]=6;
    for (j,&c) in cl.iter().enumerate(){
        for f in [BSPI,3*BSPI]{put16(b,f+c*2,*cl.get(j+1).unwrap_or(&65535) as u16)}
        let n=(blob.len()-j*BSPI).min(BSPI);
        b[(c+7)*BSPI..(c+7)*BSPI+n].copy_from_slice(&blob[j*BSPI..j*BSPI+n]);
    }
    slot
}
fn make_skin(seed:u32)->Vec<u8>{
    let mut data=vec![0;99*BSPI];
    let mut seed=seed;
    for byte in &mut data[BSPI..]{
        seed=seed.wrapping_mul(1664525).wrapping_add(1013904223);
        *byte=(seed>>24) as u8;
    }
    data[..4].copy_from_slice(b"WD11");
    put32(&mut data,4,0x10063);
    for (i,c) in [0x1064,0xffdf,0xffdf,0xddff,0x3108,0xddff].into_iter().enumerate(){
        put16(&mut data,424+2*i,c)
    }
    data[436]=4;data[437]=4;
    crc_skin(&mut data);
    data
}
fn crc_skin(data:&mut [u8]){
    for i in 1..99{
        let crc=calbackup::crc32(&data[i*BSPI..(i+1)*BSPI]);
        put32(data,28+4*i,crc);
    }
    let crc=calbackup::crc32(&data[..4092]);put32(data,4092,crc);
}
fn nfree(b:&[u8])->usize{
    (2..4089).filter(|&k| b[BSPI+2*k..BSPI+2*k+2]==[0,0]).count()
}
fn old(case:&str)->bool{
    case.starts_with("replacement_")||matches!(case,"replace"|"twice"|"duplicate"|"full_replace"|"readback"|"writefail"|"corrupt_old"|"foreign"|"duplicate_root"|"directory"|"broken_old"|"restore")
}
fn model(case:&str,payload:&[u8])->Vec<u8>{
    let mut b=vec![0;4096*BSPI];
    b[0]=0xeb;put16(&mut b,11,4096);b[13]=1;put16(&mut b,14,1);
    b[16]=2;put16(&mut b,17,512);put16(&mut b,19,4096);b[21]=0xf8;
    put16(&mut b,22,2);b[510]=0x55;b[511]=0xaa;
    for i in [BSPI,3*BSPI]{b[i..i+4].copy_from_slice(&[0xf8,0xff,0xff,0xff])}
    for (id,name) in [b"CALIB   BIN",b"BOOTDATABIN",b"UID     BIN",b"_SETTINGBIN",b"S001    BMP",b"MEASURE CSV"].into_iter().enumerate(){
        add_fixture(&mut b,name,&vec![id as u8+3;4*BSPI]);
    }
    add_fixture(&mut b,b"WDZH    DAT",&fs::read("../wd18fw/firmware/src/WDZH.DAT").unwrap());
    if !cfg!(asset){add_fixture(&mut b,b"WDANIM  DAT",&fs::read("../WDANIM.DAT").unwrap());}
    if !cfg!(skin){add_fixture(&mut b,b"WDSKIN  DAT",&make_skin(29));}
    if old(case){
        let mut prev=if case=="duplicate"{payload.to_vec()}else{make_skin(14)};
        if case=="corrupt_old"{prev[128*40]^=1}
        if case=="foreign"{prev.fill(46)}
        let off=add_fixture(&mut b,TARGET,&prev);
        if case=="directory"{b[off+11]=0x10}
        if case=="duplicate_root"{add_fixture(&mut b,TARGET,&prev);}
        if case=="broken_old"{
            let cl=fatren::le16(&b,off+26) as usize;
            for f in [BSPI,3*BSPI]{put16(&mut b,f+cl*2,0xffff)}
        }
    }
    if matches!(case,"full_root"|"full_replace"){
        for p in (ROOT..END).step_by(32){if b[p]==0{record(&mut b[p..],b"IGNORED TXT",0,0)}}
    }
    for f in [BSPI,3*BSPI]{
        for k in 2..4089{
            if case=="full"||(case.ends_with("fragmented")&&(k<2000||k%2==0)){
                if b[f+2*k..f+2*k+2]==[0,0]{put16(&mut b,f+2*k,0xffff)}
            }
        }
    }
    b
}
fn material(b:&[u8],name:&[u8;11])->Vec<u8>{
    let mut entries=b[ROOT..END].chunks_exact(32).filter(|e|&e[..11]==name);
    let e=entries.next().expect("missing file");
    assert!(entries.next().is_none());
    assert_eq!(e[11],if UPDATE{32}else{6});
    let mut cl=fatren::le16(e,26) as usize;
    let size=fatren::le32(e,28) as usize;
    let mut data=vec![];
    for _ in 0..size.div_ceil(BSPI){
        assert!((2..4089).contains(&cl));
        data.extend_from_slice(&b[(cl+7)*BSPI..(cl+8)*BSPI]);
        cl=fatren::le16(b,BSPI+cl*2) as usize;
    }
    assert!(cl>=0xfff8);data.truncate(size);data
}
fn same_resources(before:&[u8],after:&[u8]){
    assert_eq!(&before[..BSPI],&after[..BSPI]);
    assert!(&after[BSPI..3*BSPI]==&after[3*BSPI..ROOT],"FAT mismatch");
    for (a,b) in before[ROOT..END].chunks_exact(32).zip(after[ROOT..END].chunks_exact(32)){
        if a[0]==0||&a[..11]==TARGET{continue}
        assert_eq!(a,b);
        let mut cl=fatren::le16(a,26) as usize;
        while (2..4089).contains(&cl){
            let start=(cl+7)*BSPI;
            assert!(&before[start..start+BSPI]==&after[start..start+BSPI]);
            let idx=BSPI+cl*2;
            assert_eq!(fatren::le16(before,idx),fatren::le16(after,idx));
            cl=fatren::le16(before,idx) as usize;
        }
    }
}
fn pass(case:&str)->bool{
    matches!(case,"good"|"fragmented"|"blocked"|"park"|"eject"|"replace"|"twice"|"duplicate"|"same_session"|"full_replace"|"zero_tail"|"replacement_park"|"replacement_fragmented"|"restore")
}
fn exercise(d:&mut vdisk::VDisk,case:&str,t:u64,payload:&[u8]){
    use msc::BlockDevice;
    let mut file=payload.to_vec();
    match case{
        "bad_crc" | "replacement_bad_header"=>file[177]^=1,
        "last_bad" | "replacement_crc"=>*file.last_mut().unwrap()^=1,
        "invalid_magic"=>{file[0]=b'X';crc_skin(&mut file)},
        "invalid_version"=>{file[5]=1;crc_skin(&mut file)},
        "crc_mismatch"=>{file[40]^=4;let crc=calbackup::crc32(&file[..4092]);put32(&mut file,4092,crc)},
        "replacement_bright_bg"=>{put16(&mut file,424,0xffff);crc_skin(&mut file)},
        "replacement_bright_btn"=>{put16(&mut file,432,0xffff);crc_skin(&mut file)},
        "replacement_dim_value"=>{put16(&mut file,426,0);crc_skin(&mut file)},
        "replacement_dim_text"=>{put16(&mut file,428,0);crc_skin(&mut file)},
        "replacement_dim_labels"=>{put16(&mut file,430,0);crc_skin(&mut file)},
        "replacement_dim_pick"=>{put16(&mut file,434,0);crc_skin(&mut file)},
        "replacement_fade"=>{file[437]=11;crc_skin(&mut file)},
        "replacement_depth"=>{file[436]=5;crc_skin(&mut file)},
        "replacement_flag"=>{file[438]=2;crc_skin(&mut file)},
        _=>()
    }
    let n=file.len().div_ceil(32768) as u32;
    let step=if case.ends_with("fragmented"){2}else{1};
    let c=(2..65000).find(|&c|c%256+n*step<256 && (c..c+n*step).all(|c|matches!(vdisk::owner(c),vdisk::Owner::Free))).unwrap();
    let mut sec=[0u8;512];
    let first=vdisk::DATA_START+(c-2)*vdisk::SPC;
    let fat=vdisk::FAT_START+c/256;
    let root=vdisk::ROOT_START;
    let slot=(vdisk::ROOT_N+1)*32;
    assert!(d.read_block(root,&mut sec));
    if case=="wrong_name"{
        record(&mut sec[slot..],b"WDSKIN  BIN",c as u16,file.len() as u32);
        assert!(!d.write_block(root,&sec));return
    }
    record(&mut sec[slot..],NAME,c as u16,0);
    assert!(d.write_block(root,&sec),"root prepare: {:?}",vwrite::state());
    let z=match case{"art_size"=>250*BSPI,"skin_size"=>99*BSPI,"wrong_size"|"replacement_short"=>file.len()-1,_=>file.len()};
    record(&mut sec[slot..],NAME,c as u16,z as u32);
    if z!=file.len(){assert!(!d.write_block(root,&sec));return}
    assert!(d.write_block(root,&sec));
    assert!(d.read_block(fat,&mut sec));
    for i in 0..n{
        let k=c+i*step;
        put16(&mut sec,(k%256*2) as usize,if i==n-1||case=="chain"{0xffff}else{(k+step)as u16});
    }
    assert!(d.write_block(fat,&sec));
    let ns=file.len().div_ceil(512);
    file.resize(ns*512,0);
    for (i,s) in file.chunks_exact(512).enumerate(){
        if matches!(case,"incomplete"|"replacement_partial")&&i==30||case=="last_missing"&&i+1==ns{continue}
        if case.ends_with("park")&&i==385{
            vwrite::poll(t+vwrite::PARK_MS+1,false);
            assert_eq!(vwrite::take_resource(),None);
            assert!(!vwrite::staging());
        }
        let sidx=i as u32;
        let ok=d.write_block(first+(sidx/vdisk::SPC)*vdisk::SPC*step+sidx%vdisk::SPC,s);
        if !ok&&(case=="full"||case.ends_with("power_cut")){return}
        assert!(ok,"sector {i} {:?}",vwrite::state());
    }
    let t=t+if case.ends_with("park"){vwrite::PARK_MS+1}else{0};
    assert!(!(case=="full"||case.ends_with("power_cut")));
    vwrite::poll(t+260,false);
    assert_eq!(vwrite::take_resource(),None);
    if case=="eject"{vwrite::release();}
    if case=="blocked"{
        vwrite::poll(t+400,true);
        assert_eq!(vwrite::take_resource(),None);
    }
    if case=="readback"{READ_ERROR.store(true,SeqCst)}
    if case=="writefail"{FAIL_WRITE.store(true,SeqCst)}
    vwrite::poll(t+500,false);
    let expected=if matches!(case,"incomplete"|"chain"|"last_missing"|"replacement_partial"){None}
        else{Some(pass(case)||case=="decline")};
    if UPDATE{
        assert_eq!(vwrite::take_resource(),None);assert!(!vwrite::take_install());
        assert_eq!(vwrite::take_dialog(),expected);
        if expected==Some(true){
            vwrite::answer(case!="decline");
            assert_eq!(vwrite::take_install(),case!="decline");
            if case=="decline"{vwrite::poll(t+1500,false)}
        }
        if case=="park"{vwrite::release_all(false);vwrite::poll(t+600,false)}
        return
    }
    assert_eq!(vwrite::take_resource(),expected,"case {case}, candidate {:?}",vwrite::state());
    assert_eq!(vwrite::take_resource(),None);assert_eq!(vwrite::take_dialog(),None);assert!(!vwrite::take_install());
    if case=="same_session"||case=="readback"{
        assert!(d.write_block(first,&[0;512]));
        vwrite::poll(t+1000,false);assert_eq!(vwrite::take_resource(),None);
    }
    if case.ends_with("park"){
        vwrite::release_all(false);vwrite::poll(t+600,false);
    }
}
fn main(){
    use msc::BlockDevice;
    let arg=env::args().nth(1).unwrap();let case=arg.as_str();
    let mut payload=env::args().nth(2).map(|path|fs::read(path).unwrap()).unwrap_or_else(||make_skin(27));
    if case=="zero_tail"{payload[91*BSPI..].fill(0);crc_skin(&mut payload)}
    if case=="restore"{payload[438]=1;crc_skin(&mut payload)}
    let flash=vec![0xff;1<<20];
    let body:&'static [u8]=Vec::leak(flash[0x4000..0x4000+calbackup::FW_MAX_BODY].to_vec());
    MEM.set(vec![(0x0800_0000,flash),(0x1FFF_7A10,vec![0;12]),(0x1FFF_7800,vec![0;528]),(0x1FFF_C000,vec![0;32])]).unwrap();
    let before=model(case,&payload);
    *SPI.lock().unwrap()=before.clone();
    dlog::set_disk(spi_read);
    let dev=Box::leak(Box::new(SpiDev{writes:0,cut:if case.ends_with("power_cut"){Some(2)}else{None},dead:false}));
    vwrite::set_dev(dev);
    vdisk::init(mem_read,body);vdisk::boot_refresh();
    let mut d=vdisk::VDisk;
    vwrite::poll(5,false);assert!(vwrite::read_only());
    assert!(!d.write_block(vdisk::ROOT_START,&[0;512]));
    vwrite::set_read_only(false);vwrite::on_bus_reset();
    exercise(&mut d,case,5,&payload);
    if case=="twice"{
        assert_eq!(material(&SPI.lock().unwrap(),TARGET),payload);
        vwrite::release_all(false);vwrite::poll(1100,false);vwrite::poll(1200,false);
        payload=make_skin(111);
        exercise(&mut d,"good",1200,&payload);
    }
    assert_eq!(vwrite::take_dialog(),None);assert!(!vwrite::take_install());
    let spi=SPI.lock().unwrap();
    same_resources(&before,&spi);
    if pass(case)||case=="readback"{
        assert!(material(&spi,TARGET)==payload,"file content mismatch");
        if case!="readback"{
            let used=if old(case){0}else{payload.len().div_ceil(BSPI)};
            assert_eq!(nfree(&before)-used,nfree(&spi),"net FAT allocation");
        }
    }else if case=="decline"{
        assert!(!spi[ROOT..END].chunks_exact(32).any(|e|&e[..11]==TARGET));
        assert_eq!(nfree(&before),nfree(&spi));
    }else if case=="writefail"{
        assert!(material(&spi,TARGET)==material(&before,TARGET));
    }else{
        assert!(&spi[..END]==&before[..END],"root/FAT changed on reject");
    }
    println!("PASS {case} on {}, free clusters {}",std::str::from_utf8(NAME).unwrap(),nfree(&spi));
}
