// Node 22.2+ and Playwright 1.48+. Run from the repository root.
// node tools/pages-test.cjs [docs/index.html]
// Serve only this file over loopback. All other browser requests fail the test.
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const http = require('node:http')
const { crc32 } = require('node:zlib')
const { chromium } = require('playwright')

const prefix = '/WaifuMeter/'
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const hashes = {
  language: 'e9132939f830ef0d756bf41af26fe80852fa8be5de47a972f83e1bf7b57ff2ef',
  dragon: '4bf4410b85695ea768cea5b5d4392dd60290b6c507eab8173346dc7e8de24337',
  english: '05d0c59c8582189f9e4d587647e66cc2c3c1a769123400dfb7e899339612b6cb',
  claude: '3a669fd4e06d8a8f79377956f366b546b32d8943b6a601617c88ce3cc3833e43'
}

async function check(page, url, mobile) {
  const by = id => page.locator('#' + id)
  const press = el => mobile ? el.tap() : el.click()
  const meter = n => page.locator('[data-meter-lang="' + n + '"]')
  async function download(id, name) {
    const [file] = await Promise.all([page.waitForEvent('download'), press(by(id))])
    assert.equal(file.suggestedFilename(), name)
    const data = fs.readFileSync(await file.path())
    await file.delete()
    return data
  }
  const skin = () => download('save', 'WDSKIN.DAT')
  async function visit(suffix) {
    const response = await page.goto(url + suffix)
    assert.equal(response.status(), 200)
    await by('busy').waitFor({state: 'hidden'})
    await press(by('play'))
  }
  await visit('')
  const original = await skin()
  assert.equal(original.length, 99 * 4096)
  assert.equal(sha(original), hashes.dragon)
  assert.equal(await page.locator('#presets button').count(), 8)

  // Both pointer input on the LCD and keyboard-accessible buttons should
  // follow the two WD28 controls on the right. This is preview state only.
  const lcd = by('lcd')
  const tapPanel = async (x, y) => {
    const box = await lcd.boundingBox()
    const options = {position:{x:x*box.width/480,y:y*box.height/320}}
    if (mobile) await lcd.tap(options)
    else await lcd.click(options)
  }
  const checkKey = async (key,value) => assert.equal(
    await page.locator('[data-key="'+key+'"]').getAttribute('aria-pressed'),String(value),key)
  const patch = (x,y,w,h)=>lcd.evaluate((cv,r)=>{
    return Array.from(cv.getContext('2d').getImageData(...r).data).join(',')
  },[x,y,w,h])
  await checkKey('stats',false)
  const stats = await patch(7,205,255,50)
  await tapPanel(243,220)
  await checkKey('stats',true)
  const graph = await patch(7,205,255,50)
  assert.notEqual(graph,stats)
  const rec = await patch(108,190,30,15)
  await press(by('csvDemo'))
  assert.notEqual(await patch(108,190,30,15),rec)
  assert.equal(await patch(7,205,255,50),graph)
  if(mobile)await press(by('csvDemo'))
  else {
    const box = await lcd.boundingBox()
    await page.mouse.move(box.x+box.width*0.2,box.y+box.height*0.3)
    await page.mouse.down()
    await page.mouse.move(box.x+box.width*0.2,box.y+box.height*0.72,{steps:5})
    await page.mouse.up()
  }
  assert.equal(await patch(108,190,30,15),rec)
  await checkKey('stats',true)
  await page.locator('[data-key="stats"]').press('Enter')
  await checkKey('stats',false)
  assert.equal(await patch(7,205,255,50),stats)
  for(const v of [true,false]){
    await tapPanel(449,181)
    await checkKey('hanger',v)
    await tapPanel(449,226)
    await checkKey('hold',v)
  }
  assert((await skin()).equals(original),'Preview altered the skin')
  let last
  for (const [i, locale] of ['zh-Hant','zh-Hans','en'].entries()) {
    const model = 'DM40' + 'ABC'[i]
    await by('modelSelect').selectOption(model)
    await by('langSelect').selectOption(locale)
    assert.equal(await by('bezelModel').textContent(), model)
    assert((await page.title()).includes(model) && (await page.title()).endsWith('WD28'))
    assert.equal(await page.locator('html').getAttribute('lang'), locale)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    const credit=await by('artCredit').textContent()
    assert(credit.includes('ZipZipPipe') && credit.includes(['非商用','非商用','Non-commercial'][i]))
    // Check hidden help, dialog copy, option labels and accessible names as well as visible text.
    for (const [scope,limit] of [['17','200'],['18','254']]) {
      await by('hitScope').selectOption(scope)
      assert((await by('hitScope').locator('option:checked').textContent()).includes(limit))
      const ui = await page.evaluate(() => {
        const body = document.body.cloneNode(true)
        body.querySelectorAll('script,style,svg').forEach(el=>el.remove())
        return [body.textContent, ...[...body.querySelectorAll('[title],[aria-label],[placeholder],[alt]')]
          .flatMap(el => ['title','aria-label','placeholder','alt'].map(a=>el.getAttribute(a)))].join(' ')
      })
      assert(!/\bWD(?:[1-9]|1\d|20)\b/i.test(ui),'Unpublished version in editor copy: '+locale)
      assert(!/WD\d+/.test(await page.locator('.brand').textContent()),'Keep the header independent of the firmware release')
      assert(ui.includes('DM40WD28.BIN') && !/DM40WD(?!28\b)\d+\.BIN/i.test(ui),'Stale install instructions: '+locale)
      assert((await page.locator('footer').textContent()).includes('WD28'))
      assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth))
    }
    assert.equal(await page.locator('a.installGuide[href="https://github.com/mimimi6666/WaifuMeter#readme-ov-file"]').count(),2)
    await press(by('setup'))
    assert((await by('langGuide').innerText()).includes('WDLANG.DAT'))
    assert.equal(await by('langGuide').locator('li').count(), 3)
    await press(by('langGuide').locator('button'))
    const language = await download('meterPack','WDLANG.DAT')
    assert.equal(language.length, 221 * 4096)
    assert.equal(sha(language), hashes.language)
    assert((await skin()).equals(original), 'Changing the editor locale or model altered the skin')

    await press(meter(i+1))
    assert(await by('meterSet').isVisible())
    assert((await by('meterSet').textContent()).includes(['一次','一次','once'][i]))
    last = await skin()
    const expected = Buffer.from(original)
    expected.write('LG',439)
    expected[441] = i+1
    expected.writeUInt32LE(crc32(expected.subarray(0,4092)),4092)
    assert(last.equals(expected), 'Unexpected locale bytes for ' + locale)
    await press(meter(0))
  }
  assert.equal(sha(last), hashes.english)
  await press(by('reloadClaude'))
  assert.equal(sha(await skin()), hashes.claude)
  await press(by('reset'))
  assert((await skin()).equals(original))

  const [picker] = await Promise.all([page.waitForEvent('filechooser'), press(by('open'))])
  await picker.setFiles({name:'WDSKIN.DAT', mimeType:'application/octet-stream', buffer:last})
  await page.locator('[data-meter-lang="3"][aria-pressed=true]').waitFor()
  assert((await skin()).equals(last), 'Import/export changed a byte')
  for (const target of ['#templates', '#petLab']) {
    await press(page.locator('a[href="' + target + '"]'))
    await page.waitForURL(url + target)
    assert.equal(await page.locator(target).count(), 1)
    assert(await page.locator(target).isVisible())
  }
  for (const [id,suffix] of [['kit','Templates'],['petKit','Pet']]){
    const zip=await download(id,'DM40C-'+suffix+'.zip')
    assert(zip.includes('CREDITS.txt') && zip.includes('ZipZipPipe') && zip.includes('Non-commercial use only.'))
  }
  const template = await download('allSave','AI-All.png')
  assert.equal(template.readUInt32BE(16),1152)
  assert.equal(template.readUInt32BE(20),2144)
  await by('allFile').setInputFiles({name:'AI-All.png', mimeType:'image/png', buffer:template})
  await by('allDialog').waitFor()
  await press(by('allDiscard'))
  await visit('index.html')
  assert.equal(await by('langSelect').inputValue(), 'en')
  assert.equal(await by('modelSelect').inputValue(), 'DM40C')
  assert((await skin()).equals(original))
}

async function run() {
  const html = fs.readFileSync(process.argv[2] || 'docs/index.html')
  const issues = [], served = []
  const server = http.createServer((req, res) => {
    if (req.method !== 'GET' || ![prefix,prefix+'index.html'].includes(req.url)) {
      issues.push('Unexpected route')
      return res.writeHead(404).end()
    }
    served.push(req.url)
    res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'}).end(html)
  })
  await new Promise((ok,no) => server.once('error',no).listen(0,'127.0.0.1',ok))
  let browser
  try {
    console.log('Testing WD28 index SHA256 ' + sha(html))
    const origin = 'http://127.0.0.1:' + server.address().port
    browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH || undefined})
    for (const mobile of [false,true]) {
      const viewport = mobile ? {width:390,height:844} : {width:1440,height:960}
      const ctx = await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile,
        acceptDownloads:true,serviceWorkers:'block',reducedMotion:'reduce'})
      ctx.on('page',p => p.on('pageerror',e => issues.push(e.name)))
      await ctx.route(/^https?:/i,route => {
        if (new URL(route.request().url()).origin === origin) return route.continue()
        issues.push('External request')
        return route.abort()
      })
      await ctx.routeWebSocket(/.*/,socket => {issues.push('WebSocket attempted'); socket.close()})
      const page = await ctx.newPage()
      page.setDefaultTimeout(12000)
      await check(page, origin + prefix, mobile)
      await ctx.close()
      assert.deepEqual(issues, [])
      console.log('PASS ' + (mobile ? 'mobile touch' : 'desktop') +
        ' / DM40A,B,C / zh-Hant,zh-Hans,en / WD28 stats, trend, CSV, hanger, hold, WDLANG and WDSKIN hashes, import, links, credits and templates')
    }
    assert.deepEqual(served, [prefix,prefix+'index.html',prefix,prefix+'index.html'])
    console.log('PASS /WaifuMeter/ and direct index.html. No external requests or uncaught errors.')
  } finally {
    if (browser) await browser.close()
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  }
}
run().catch(e => { console.error(e.message.split('\n').slice(0,8).join('\n')); process.exitCode = 1 })
