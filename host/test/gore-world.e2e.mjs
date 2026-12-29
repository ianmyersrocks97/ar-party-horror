import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {openRoom} from './support/wave13-room.mjs'
import {aim,AWAY} from './support/wave15d-room.mjs'
const require=createRequire(import.meta.url)
const {chromium}=require(process.env.HAUNT_PLAYWRIGHT_MODULE)
import {execFileSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
const path=process.env.HAUNT_WORLD,logs=process.env.HAUNT_PROOF_DIR,fixture=process.env.HAUNT_TRIGGER
assert(path && logs && fixture,'Specify HAUNT_WORLD, HAUNT_TRIGGER and HAUNT_PROOF_DIR')
const memory=[]
function sample(){
  try{const used=Number(execFileSync('nvidia-smi',['--query-gpu=memory.used','--format=csv,noheader,nounits'],{encoding:'utf8'}).trim());if(Number.isFinite(used))memory.push(used)}catch{}
}
sample()
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=d3d11','--enable-gpu','--disable-extensions','--ignore-gpu-blocklist','--disable-background-networking']})
const cleanup=[]
try{
 const code='fixture-local-only-1234';process.env.HAUNT_GORE='1';process.env.HAUNT_GORE_PAIR=code
 const room=await openRoom({after:cb=>cleanup.push(cb)},'scarecrow',{investigation:true,port:3100,host:'127.0.0.1'})
 const lead=await room.join('Lead'),guest=await room.join('Guest')
 await lead.phase('begin','PREP')
 for(const p of [lead,guest])await aim(room,p,AWAY)
 await lead.phase('start','R1')
 const page=await browser.newPage({viewport:{width:1280,height:720}})
 const errors=[]
 page.on('pageerror',err=>{errors.push(err.message); console.log('ERROR',err.message.slice(0,190))})
 page.on('console',msg=>{if(msg.type()==='error')console.log(msg.text().slice(0,245))})
 await page.goto(pathToFileURL(path).href+'#impact',{timeout:90000})
 await page.waitForFunction(()=>document.querySelector('#lab-state')?.textContent.match(/Ready|FPS/)||globalThis.failed,null,{timeout:45000})
 console.log('loaded',await page.locator('#lab-state').textContent({timeout:3000}))
 await page.waitForTimeout(2300)
 await page.screenshot({path:join(logs,'v48-world.png')})
 sample()
 await page.fill('#lab-code',code);await page.click('#lab-pair')
 await page.waitForFunction(()=>document.querySelector('#lab-link').textContent==='HAUNT linked',null,{timeout:6000})
 const trigger=JSON.parse(readFileSync(fixture,'utf8'))
 lead.ws.send('42'+JSON.stringify(['gore_trigger',{window:lead.last.goreWindow,trigger}]))
 await page.waitForFunction(()=>document.querySelector('#lab-link').textContent.includes('Received'),null,{timeout:5000})
 console.log('Unity event',await page.innerText('#lab-link'))
 await page.waitForTimeout(180);await page.screenshot({path:join(logs,'v48-mirror.png')})
 await page.click('[data-action="gib"]')
 const prior=lead.events.length
 await page.mouse.click(640,290)
 await lead.wait('impact',()=>lead.events.slice(prior).some(e=>e.event==='gore_trigger'&&e.body.trigger.type==='gib'))
 console.log('desktop event returned')
 await page.waitForTimeout(180);await page.screenshot({path:join(logs,'v48-gibs.png')})
 await page.waitForTimeout(1200);console.log(await page.innerText('#lab-state'))
 await page.click('#lab-reset')
 for(let i=0;i<10;i++){
  await page.mouse.click(640,290)
  await page.waitForTimeout(100)
  if(i%3===0)sample()
  await page.click('#lab-reset')
 }
 console.log('Whole GPU usage samples incl desktop in MiB',memory)
 await page.click('[data-action="crater"]')
 await page.mouse.click(910,453)
 await page.waitForTimeout(240)
 await page.screenshot({path:join(logs,'v48-crater.png')})
 await page.keyboard.press('F8');assert.equal(await page.locator('#impact-lab').count(),0)
 await page.keyboard.press('F8');await page.waitForSelector('#impact-lab')
 await page.click('#lab-exit'); assert.deepEqual(errors,[])
 console.log('PASS')
}finally{await browser.close();for (const cb of cleanup.reverse())await cb()}
