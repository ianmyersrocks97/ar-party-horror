// Prove the shipping Sandbox UI with an isolated real HAUNT round. Do not join
// the user's server, send gameplay commands to it or use its pairing code.
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {openRoom} from './support/wave13-room.mjs'
import {aim,AWAY} from './support/wave15d-room.mjs'

const {chromium}=createRequire(import.meta.url)(process.env.HAUNT_PLAYWRIGHT_MODULE)
const code='fixture-local-only-1234'
process.env.HAUNT_GORE='1'
process.env.HAUNT_GORE_PAIR=code
const cleanup=[], errors=[]
const browser=await chromium.launch({channel:'chrome',args:['--disable-background-networking','--disable-extensions','--use-angle=d3d11','--ignore-gpu-blocklist']})
try {
  const room=await openRoom({after:cb=>cleanup.push(cb)},'scarecrow',{investigation:true,host:'127.0.0.1'})
  const lead=await room.join('Lead'), guest=await room.join('Guest')
  const page=await browser.newPage({viewport:{width:1280,height:800}})
  page.setDefaultTimeout(90000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(port=>{
    const Real=window.WebSocket
    window.WebSocket=class extends Real {
      constructor(url,...rest) {
        const endpoint=new URL(url)
        if(endpoint.origin!=='ws://127.0.0.1:3100' || endpoint.pathname!=='/socket.io/') throw Error('Unexpected socket')
        endpoint.port=port
        super(endpoint,...rest)
      }
    }
  },room.port)
  await page.goto(pathToFileURL(process.env.HAUNT_WORLD).href+'?sandbox=1',{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.ready)
  await page.keyboard.press('F7')
  const p=page.locator('#fx-panel')
  await p.locator('[data-gore-panel] summary').click()
  await p.locator('[data-gore="spawn"]').click()
  await p.locator('[data-haunt-code]').fill(code)
  await p.locator('[data-haunt-pair]').click()
  const paired=label=>p.locator('[data-haunt-status]').filter({hasText:label}).waitFor({timeout:15000})
  await paired('Waiting for round')
  await lead.phase('begin','PREP')
  await guest.wait('PREP',()=>guest.last.haunt.phase==='PREP')
  for (const player of [lead,guest]) await aim(room,player,AWAY)
  await lead.phase('start','R1')
  await paired('HAUNT linked')
  const trigger={event:'gore_trigger',type:'splatter',source:'haunt_ar',position:[0,1,0],normal:[0,1,0],force:6}
  lead.ws.send('42'+JSON.stringify(['gore_trigger',{window:lead.last.goreWindow,trigger}]))
  await p.locator('[data-gore-status]').filter({hasText:'HAUNT'}).waitFor({timeout:15000})
  const prior=guest.events.length
  await p.locator('[data-gore="gib"]').click()
  await guest.wait('desktop impact',()=>guest.events.slice(prior).some(e=>e.event==='gore_trigger'&&e.body.trigger.type==='gib'))
  await p.locator('[data-gore="actors"]').click()
  await p.locator('[data-haunt-panel]').waitFor({state:'hidden'})
  assert.equal(await p.locator('[data-haunt-code]').inputValue(),'')
  assert.deepEqual(errors,[])
  console.log('Sandbox dummy paired, received lead splatter and returned fracture to guest. Actor mode disconnected.')
} finally {
  await browser.close()
  for (const cb of cleanup.reverse()) await cb()
}
