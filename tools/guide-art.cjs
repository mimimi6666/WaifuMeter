// Rebuild the evergreen README illustrations only when the design changes.
// Run node tools/guide-art.cjs with Playwright installed and optionally set CHROME_PATH.
// The existing simulated screenshots and embedded artwork are covered by NOTICE.md.
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { chromium } = require('playwright')
const root = path.resolve(__dirname, '..')
const images = path.join(root, 'guide/images')
const output = name => path.join(images, name + '.png')
const png = name => 'data:image/png;base64,' + fs.readFileSync(output(name)).toString('base64')
const crest = fs.readFileSync(path.join(root, 'work/wd21-studio/index.html'), 'utf8')
  .match(/<svg class="crest"[\s\S]*?<\/svg>/)[0]

const base = `
  * {box-sizing:border-box}
  html,body {margin:0;color:#fff;background:#100f23;font-family:"Segoe UI","Microsoft JhengHei",sans-serif}
  body {position:relative;overflow:hidden;height:100vh}
  img {display:block;width:100%;height:auto}
  .center {display:flex;align-items:center}
  .mono {font-family:Consolas,monospace}
`

async function draw(page, name, width, height, css, html) {
  await page.setViewportSize({width,height})
  await page.setContent(`<!doctype html><html lang="zh-Hant"><meta charset="utf-8">
    <style>${base}${css}</style><body>${html}</body></html>`)
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.images].map(i => i.decode()))
    if (/\bWD\d+\b/i.test(document.body.innerText)) throw Error('Release number in evergreen art')
  })
  await page.screenshot({path:output(name)})
  console.log('Rendered',name,width,height)
}

// Keep stars and waveform positions stable between renders.
function background() {
  let seed = 9917
  const random = () => (seed = seed * 48271 % 2147483647) / 2147483647
  const repeat = (length, fn) => Array.from({length}, (_,i) => fn(i)).join('')
  const points = i => repeat(361, n => {
    const x = n * 4
    const y = 453 + (62-i*2.5) * Math.sin(x/74+i*.093-.2) * Math.exp(-(((x-626)/300)**2))
    return `${x},${Math.round(y*10)/10} `
  })
  const sparkles = [[659,93,2],[546,388,1],[1370,102,1.6],[711,510,1.1],[62,386,1],[1338,511,2]]
  return `<svg viewBox="0 0 1440 586" style="position:absolute;width:100%;height:100%;inset:0" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <pattern id="gr" width="36" height="36" patternUnits="userSpaceOnUse">
        <circle cx="18" cy="18" r="1.2" fill="#dcd3ff" opacity=".25"/>
      </pattern>
      <linearGradient id="pulse"><stop stop-color="#8478f2" stop-opacity=".1"/><stop offset=".35" stop-color="#9ef9e8"/>
        <stop offset=".68" stop-color="#ca98ff"/><stop offset="1" stop-color="#d8a9ff"/></linearGradient>
    </defs>
    <rect width="1440" height="586" fill="url(#gr)"/>
    ${repeat(8,i => `<circle cx="1065" cy="283" r="${270+27*i}" fill="none" stroke="#d4bcff"
      opacity="${i===2?'.45':'.16'}" stroke-dasharray="${i===3?'2 7':'none'}"/>`)}
    ${repeat(160,() => `<circle cx="${random()*1440}" cy="${random()*580}" r="${random()*1.6+.4}"
      fill="white" opacity="${random()*.65+.1}"/>`)}
    ${repeat(13,i => `<polyline points="${points(i)}" fill="none" stroke="url(#pulse)"
      stroke-width="${i===0?3:1}" opacity="${i===0?1:.24}"/>`)}
    ${sparkles.map(([x,y,r]) => `<path d="M0 -14Q1 -1 10 0Q1 1 0 14Q-1 1 -10 0Q-1 -1 0 -14"
      fill="#efeaff" transform="translate(${x} ${y}) scale(${r})"/>`).join('')}
  </svg>`
}

async function cover(page) {
  await draw(page,'waifumeter',1440,586,`
    body {background:radial-gradient(ellipse 43% 86% at 73% 45%,#7552ba 0%,#372758 56%,transparent 85%),
      radial-gradient(ellipse at 16% 111%,#263652,transparent 59%),linear-gradient(115deg,#101021,#1b1438)}
    .crest {height:86px;width:86px;margin-right:21px}
    .title {position:absolute;top:91px;left:74px}
    .credit {color:#87ebdc;font-weight:700;font-size:21px;letter-spacing:4px;line-height:1.65}
    .series {color:#cfbaff}
    .name {font:700 112px "Segoe UI";letter-spacing:-6.6px;margin-top:22px;line-height:1.12}
    .name span {background:linear-gradient(130deg,#e2caff,#c4afff 52%,#a592f8);background-clip:text;color:transparent}
    .sub {font-size:31px;color:#ece8ff;letter-spacing:3px;margin:20px 0 0 4px;font-weight:600}
    .model {font-size:22px;letter-spacing:1.5px;position:absolute;left:80px;bottom:54px;color:#bfbcd8}
    .rule {width:32px;height:2px;background:#8bf9dc;display:inline-block;vertical-align:middle;margin-right:12px}
    .unit {position:absolute;left:726px;top:77px;width:631px;border-radius:36px;border:2px solid #9587b5;
      padding:21px 21px 21px 48px;box-shadow:inset 4px 5px 8px #ada3dd38,0 8px #17152b,0 24px 50px #060415cf;
      background:linear-gradient(118deg,#443d58 0%,#262436 23%,#11121e 98%);transform:rotate(-4deg)}
    .unit img {border:4px solid #0a0915;border-radius:5px}
    .dial {display:flex;position:absolute;left:14px;top:48px;bottom:48px;flex-direction:column;
      justify-content:space-between;font-size:22px;color:#d4cfe8}
    .dial span {width:23px;text-align:center}
  `,`${background()}
    <div class="title">
      <div class="center credit">${crest}<div>OpenDM40<div class="series">DM40 SERIES</div></div></div>
      <div class="name">Waifu<span>Meter</span></div>
      <div class="sub">讓白龍娘陪你量測</div>
    </div>
    <div class="model mono"><span class="rule"></span>DM40A &nbsp; / &nbsp; DM40B &nbsp; / &nbsp; DM40C</div>
    <div class="unit">
      <div class="dial"><span>⌂</span><span>▷</span><span>Ⓐ</span><span>⊞</span></div>
      <img src="${png('tw-csv-stats')}">
    </div>`)
}

async function install(page) {
  const steps = [
    ['#8deadd','韌體','首裝包內的 .BIN','first-firmware','先更新韌體，進入量測頁'],
    ['#d3baff','角色','WDANIM.DAT','first-character','再裝基礎素材，白龍登場'],
    ['#f8c69f','語言','WDLANG.DAT','en-dmm-symbols','裝好語言包，切到 English']
  ]
  await draw(page,'install-sequence',1544,506,`
    body {display:flex;gap:24px;padding:31px 28px;background:linear-gradient(125deg,#121c2c,#201e3a,#21182b)}
    section {width:480px}
    header {height:38px;font-size:25px;font-weight:700}
    .id {color:var(--accent);font:700 30px Consolas;margin-right:16px}
    .file {font:700 28px Consolas,"Microsoft JhengHei",sans-serif;letter-spacing:.3px}
    small {font-size:21px;color:var(--accent);margin-left:auto}
    img {margin:20px 0 15px;border-radius:10px;background:#0d0c19;box-shadow:0 0 0 2px #5c527d,0 15px 34px -10px #050312a8}
    footer {font-weight:700;letter-spacing:1px;font-size:26px;color:var(--accent)}
  `,steps.map(([color,label,file,frame,caption],i) => `
    <section style="--accent:${color}">
      <header class="center"><span class="id">0${i+1}</span><span class="file">${file}</span><small>${label}</small></header>
      <img src="${png(frame)}"><footer>${caption}</footer>
    </section>`).join(''))
}

async function editor(page) {
  await page.setViewportSize({width:1400,height:960})
  await page.goto(pathToFileURL(path.join(root,'docs/index.html')).href)
  await page.locator('#busy').waitFor({state:'hidden'})
  await page.locator('#play').click()
  await page.locator('#langSelect').selectOption('zh-Hant')
  if (/\bWD\d+\b/i.test(await page.locator('.brand').innerText())) throw Error('Versioned editor heading')
  await page.locator('[data-meter-lang="3"]').click()
  await page.mouse.move(820,830)
  await page.screenshot({path:output('editor'),animations:'disabled'})
  await page.locator('#reloadClaude').click()
  await page.locator('[data-meter-lang="1"]').click()
  await page.mouse.move(850,830)
  const controls = [['#examples','選角色'],['#nav','調整配色與背景'],['.meterChoices','選儀器語言'],['#save','匯出主題']]
  const boxes = await Promise.all(controls.map(([selector]) => page.locator(selector).boundingBox()))
  boxes[2].width = 295
  const pic = await page.screenshot({clip:{x:0,y:0,width:1400,height:858},animations:'disabled'})
  const pins = boxes.map(({x,y,width:w,height:h},i) => `
    <span class="pin" style="left:${x-5}px;top:${y-4}px;width:${w+10}px;height:${h+8}px">
      <i style="${i===0?'left:-56px':i===3?'right:-50px':'right:-54px'};top:${h/2-16}px">${i+1}</i>
    </span>`).join('')
  await draw(page,'editor-steps',1432,951,`
    body {width:1400px;margin:auto;background:#191932}
    .pin {position:absolute;outline:3px solid #8effe5;border-radius:11px;box-shadow:0 0 0 7px #0f112497}
    .pin i,.num {background:#92ffe7;color:#0d202d;border-radius:50%;width:40px;height:40px;
      display:grid;place-items:center;font:800 25px Arial}
    .pin i {position:absolute;box-shadow:0 0 0 4px #101025}
    footer {position:absolute;bottom:0;left:-16px;right:-16px;height:93px;display:flex;align-items:center;
      justify-content:space-evenly;border-top:1px solid #434164;background:#201e39}
    .note {font-size:27px;font-weight:700;gap:15px}
  `,`<img src="data:image/png;base64,${pic.toString('base64')}">${pins}
    <footer>${controls.map(([,n],i) => `<span class="center note"><b class="num">${i+1}</b>${n}</span>`).join('')}</footer>`)
}

async function main() {
  const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH || undefined})
  try {
    const page = await browser.newPage({locale:'zh-TW'})
    await page.route(/^https?:/, route => route.abort())
    await cover(page)
    await install(page)
    await editor(page)
  } finally {
    await browser.close()
  }
}
main().catch(e => {console.error(e);process.exitCode=1})
