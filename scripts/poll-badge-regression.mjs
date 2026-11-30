// Run against the real local Bubble frontend/backend with a disposable Postgres database.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const web = 'http://127.0.0.1:5173'
const api = 'http://127.0.0.1:3001'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium', args: ['--no-sandbox'] })
const stamp = String(Date.now()).slice(-7)
const owner = { name: 'Riley', phone: '555' + stamp, password: 'test-only-password' }
const peer = { name: 'Mia', phone: '556' + stamp, password: 'test-only-password' }
const outsider = { name: 'Alex', phone: '557' + stamp, password: 'test-only-password' }
const json = data => ({ headers: {'content-type': 'application/json'}, data })
const context = await browser.newContext({ viewport: {width: 1280, height: 850} })
const stranger = await browser.newContext()
const eventually = async (fn, max = 18000) => {
  const expires = Date.now() + max
  do {
    if (await fn()) return
    await new Promise(resolve => setTimeout(resolve, 250))
  } while (Date.now() < expires)
  throw new Error('Expected condition never appeared')
}
try {
  for (const person of [owner, peer, outsider]) {
    const signUp = await fetch(api + '/auth/register', {method:'POST', headers: {'content-type':'application/json'}, body:JSON.stringify(person)})
    assert.ok(signUp.ok, await signUp.text())
  }
  assert.ok((await stranger.request.post(api + '/auth/login', json(outsider))).ok())
  const page = await context.newPage()
  const clientErrors = []
  page.on('pageerror', error => clientErrors.push(error.message))
  await page.goto(web + '/sign-in')
  await page.getByLabel('Phone', { exact: true }).fill(owner.phone)
  await page.getByLabel('Password', { exact: true }).fill(owner.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL('**/event')
  await page.getByRole('button', {name:'+ New', exact:true}).click()
  await page.getByPlaceholder('e.g. College Friends').fill('Regression friends')
  const createdGroup = page.waitForResponse(r => r.url()===api+'/groups' && r.request().method()==='POST')
  await page.getByRole('button',{name:'Create', exact:true}).click()
  const group = await (await createdGroup).json()
  assert.ok(group.id)
  await page.getByLabel('Event name', {exact:true}).fill('Open planning regression')
  await page.getByLabel('Initial message', {exact:true}).fill("Let's get together.")
  const createdEvent = page.waitForResponse(r => r.url()===api+'/groups/'+group.id+'/events' && r.request().method()==='POST')
  await page.getByRole('button',{name:'Create Event',exact:true}).click()
  const event = await (await createdEvent).json()
  assert.ok(event.id)
  const history = page.getByLabel('Message history')
  for (const label of ['Time?', 'Where?', 'What are we doing?']) {
    await history.getByText(label, {exact:true}).waitFor()
  }
  const polls = async () => (await context.request.get(api+'/events/'+event.id+'/polls')).json()
  assert.deepEqual((await polls()).map(p => p.setupField).sort(), ['description','eventTime','location'])
  const timeCard = history.locator('article').filter({hasText:'Time?'})
  await timeCard.getByLabel('Suggest a date and time').fill('2027-01-15T18:00')
  await timeCard.getByRole('button',{name:'Add suggestion'}).click()
  await eventually(async () => {
    const e = await (await context.request.get(api+'/events/'+event.id)).json()
    return Boolean(e.eventTime?.startsWith('2027-01-'))
  })
  await timeCard.getByText('1 vote',{exact:false}).waitFor()
  async function send(content) {
    await page.getByRole('textbox',{name:'Message',exact:true}).fill(content)
    await page.getByRole('button',{name:'Send message',exact:true}).click()
    await history.getByText(content,{exact:true}).first().waitFor()
  }
  await send('where should we go?')
  await eventually(async () => (await polls()).some(p => p.question==='where should we go?' && p.allowsSuggestions && p.options.length===0))
  await history.locator('article').filter({hasText:'where should we go?'}).getByRole('button',{name:'Add suggestion'}).waitFor()
  await send('Pizza or tacos?')
  await eventually(async () => (await polls()).some(p => p.question==='Pizza or tacos?' && p.options.map(o=>o.optionText).join(',')==='Pizza,tacos'))
  await send('Can you send me the address?')
  assert.equal((await polls()).length, 5)
  await send('I can bring the cooler.')
  const round = async () => (await context.request.get(api+'/roundtable?eventId='+event.id)).json()
  await eventually(async () => (await round()).members?.[0]?.emojis.some(b => b.topQuotes.includes('bring the cooler')))
  await eventually(async () => (await round()).members?.[0]?.emojis.some(b => b.topQuotes.includes('Can you send me the address?')))
  const creatorBadge = page.getByText('✅', {exact:true})
  await creatorBadge.first().hover()
  await page.getByText('Event Suggester',{exact:true}).first().waitFor()
  assert.equal(await page.getByText('“Event Suggester”',{exact:true}).count(),0)
  const emojiBadge = page.getByText('🎒', {exact:true})
  await emojiBadge.first().hover()
  await page.getByText('“bring the cooler”',{exact:true}).first().waitFor()
  await send("I can't make it tonight.")
  await eventually(async () => (await round()).members?.[0]?.emojis.some(b => b.topQuotes.includes("I can't make it tonight.")))
  const auth = await (await context.request.get(api+'/auth/me')).json()
  const timePoll = (await polls()).find(p=>p.setupField==='eventTime')
  assert.equal((await stranger.request.get(api+'/polls/'+timePoll.id+'/results')).status(),403)
  assert.equal((await stranger.request.post(api+'/polls/'+timePoll.id+'/votes',json({userId:auth.userId,optionId:timePoll.options[0].id}))).status(),403)
  const polished = await context.request.post(api+'/groups/'+group.id+'/events',json({ name:'Fully planned',
    initialMessage:'Fully planned picnic at Riverside Park on January 15 at 3pm.' }))
  assert.ok(polished.ok(), await polished.text())
  const complete = await polished.json()
  assert.equal((await (await context.request.get(api+'/events/'+complete.id+'/polls')).json()).length,0)
  await page.getByRole('button', {name:'+ New', exact:true}).click()
  await page.getByLabel('Event name',{exact:true}).fill('Round Table recovery')
  await page.getByLabel('Initial message',{exact:true}).fill("Let's meet up.")
  const queuedRecovery = page.waitForResponse(r => r.url()===api+'/groups/'+group.id+'/events' && r.request().method()==='POST')
  await page.getByRole('button', {name:'Create Event', exact:true}).click()
  const recovery = await (await queuedRecovery).json()
  await history.getByText("Let's meet up.", {exact:true}).waitFor()
  // Reproduce the production chat exactly; the test backend returns a provider 401.
  for (const message of ['Im not going','Im bringiing food','im bringing steak and water','im bringing food','im bringing my dog']) {
    await send(message)
  }
  const codes = await (await context.request.get(api+'/emoji-types')).json()
  await eventually(async () => {
    const member = (await (await context.request.get(api+'/roundtable?eventId='+recovery.id)).json()).members?.find(member => member.name === 'Riley')
    const names = (member?.emojis ?? []).map(badge => codes.find(type => type.id === badge.emojiId)?.name)
    return JSON.stringify(names.sort()) === JSON.stringify(['bringing_drinks','bringing_food','bringing_pet','not_coming'])
  })
  for (const emoji of ['❌','🍕','🥤','🐶']) await page.locator('svg text').getByText(emoji, {exact:true}).waitFor()
  assert.deepEqual(clientErrors, [])
  console.log('Browser passed: login, event setup, vote & timeline, open/choice polls, neutral questions, badges, no quotes, model fallback and poll access.')
} finally {
  await browser.close()
}
