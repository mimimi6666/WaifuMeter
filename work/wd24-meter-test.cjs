const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path'),z=require('node:zlib')
const {chromium}=require('playwright')
process.chdir(__dirname)
const out='wd24-editor-shots/'
fs.mkdirSync(out,{recursive:true})
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true})
 try{
 const p=await browser.newPage({viewport:{width:1400,height:965},acceptDownloads:true})
 p.setDefaultTimeout(6000)
 const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,132))})
 const by=s=>p.locator(s),tap=s=>by(s).click()
 await p.goto(require('node:url').pathToFileURL(path.resolve('../outputs/WD24/WaifuMeter.html')).href)
 await by('#busy').waitFor({state:'hidden'})
 const download=async(s,n='WDSKIN.DAT')=>{
  const [f]=await Promise.all([p.waitForEvent('download'),tap(s)])
  assert.equal(f.suggestedFilename(),n)
  return fs.readFileSync(await f.path())
 }
 const opt=k=>'[data-meter-lang="'+k+'"]'
 const active=async k=>assert.equal(await by(opt(k)).getAttribute('aria-pressed'),'true')
 const snap=async name=>{await p.mouse.move(3,3);await p.evaluate(()=>window.scrollTo(0,0));await p.screenshot({path:out+name+'.png'})}
 const pixels=()=>by('#lcd').evaluate(el=>el.toDataURL('image/png'))
 await tap('#play');await active(0)
 const original=await download('#save')
 assert(original.equals(fs.readFileSync('wd17-demo/White-Dragon.dat')))
 await tap(opt(3));await active(3)
 const english=await download('#save')
 assert.equal(english.readUIntLE(439,3),0x03474c)
 if(fs.existsSync(out+'English.dat')){
   assert(english.equals(fs.readFileSync(out+'English.dat')),'English.dat fixture changed')
   console.log('PASS English.dat exported and unchanged')
 }else fs.writeFileSync(out+'English.dat',english)
 await snap('Meter-English')
 assert((await download('#meterPack','WDLANG.DAT')).equals(fs.readFileSync('wd24fw/firmware/src/WDLANG.DAT')))
 const assertCaptionInk=async selected=>{
  // Every 48x18 text mask must contain exactly two colors. Unselected
  // captions use the text role, never the accent color used by the icons.
  const state=await p.evaluate(selected=>{
    const ctx=document.getElementById('lcd').getContext('2d')
    const ev=[]
    const css=c=>rgb(c).join()
    for(let i=0;i<7;i++){
     const data=ctx.getImageData(15+67*i,291,48,18).data,colors=new Set()
     for(let k=0;k<data.length;k+=4)colors.add([data[k],data[k+1],data[k+2]].join())
     const t=model.theme
     if(colors.size!==2||!colors.has(css(i===selected?t[0]:t[2]))||!colors.has(css(i===selected?t[5]:t[4])))ev.push([i,[...colors]])
     const mark=i<2||i===6||(i===2&&panel.submode(2))
     if(mark||((i===4||i===5)&&panel.submode(i))){
       const ink=ctx.getImageData(7+67*i+(mark?30:5),mark?269:267,mark?26:54,mark?16:18).data
       const actual=new Set()
       for(let k=0;k<ink.length;k+=4)actual.add([ink[k],ink[k+1],ink[k+2]].join())
       if(actual.size!==2||!actual.has(css(i===selected?t[0]:t[3]))||!actual.has(css(i===selected?t[5]:t[4])))ev.push(['mark',i,[...actual]])
     }
    }
    return ev
  },selected)
  assert.deepEqual(state,[])
 }
 const frames=[]
 for(const i of [1,2,3]){
  await tap(opt(i));await active(i)
  const file=await download('#save')
  assert.equal(file.readUIntLE(439,3),(i<<16)|0x474c)
  assert.equal(file.readUInt32LE(4092),z.crc32(file.subarray(0,4092)))
  assert(file.subarray(0,439).equals(original.subarray(0,439))&&file.subarray(442,4092).equals(original.subarray(442,4092))&&file.subarray(4096).equals(original.subarray(4096)))
  await assertCaptionInk(0)
  frames.push(await pixels())
 }
 assert.equal(new Set(frames).size,3)
 await by('#langSelect').selectOption('zh-Hans');await active(3);assert(english.equals(await download('#save')))
 await tap('#undo');await active(2)
 await tap(opt(0));assert(original.equals(await download('#save')))
 await tap('#open');await by('#file').setInputFiles({name:'WDSKIN.DAT',mimeType:'application/octet-stream',buffer:english})
 await by(opt(3)+'[aria-pressed="true"]').waitFor()
 assert(english.equals(await download('#save')))
 const key=async i=>{
    const rect=await by('#lcd').boundingBox()
    await p.mouse.click(rect.x+(39+67*i)*rect.width/480, rect.y+285*rect.height/320)
    await assertCaptionInk(i)
 }
 for (const preset of ['dragon','claude']){
    if(preset==='claude'){
      // Restore the saved submodes through actual taps before changing character.
      for (const i of [2,2,4,4,5,5,0,0]) await key(i)
      assert.equal(await p.evaluate(()=>[0,1,2,4,5].every(i=>!panel.submode(i))),true)
      await tap('#reloadClaude');await active(3);await assertCaptionInk(0)
    }
    for(const i of [0,0,0,1,1,1,1,2,2,3,4,4,5,5,6,6,6,0]) await key(i)
    assert.equal(await p.evaluate(()=>panel.submode(4)===1&&panel.submode(5)===1),true)
    for(const i of [1,2,3]){
      await tap(opt(i));await active(i)
      await assertCaptionInk(0)
      await key(5);await key(4);await key(0)
    }
    fs.writeFileSync(out+'meter-'+preset+'-icons.png',Buffer.from((await pixels()).split(',')[1],'base64'))
    console.log('PASS '+preset+' on three languages: °C/F + continuity + coupling use accent, selected dark; labels use text')
 }
 console.log('PASS text and background color roles on all seven buttons, including submodes and power')
 await tap('#keyMenu');await by('#modelSelect').selectOption('DM40C');await snap('Home-EN')
 await by('#langSelect').selectOption('en')
 await p.setViewportSize({width:390,height:865});await snap('Mobile')
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
 assert.deepEqual(errors,[])
 console.log('PASS live LCD x3, WD24 language pack exact, language-only header bytes and CRC, import, undo and template selection')
 }finally{await browser.close()}
})().catch(e=>{console.error(e.stack.slice(0,430));process.exitCode=1})