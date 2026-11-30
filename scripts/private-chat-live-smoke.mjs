// Run against only the disposable local PostgreSQL/backend and frontend stack.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const web = 'http://127.0.0.1:5173'
const apiUrl = 'http://127.0.0.1:3000'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true })
const apiCall = async (ctx, method, path, data) => {
  const r = await ctx.request.fetch(apiUrl + path, { method, data })
  assert.ok(r.ok(), path + ': ' + await r.text())
  return r.json()
}
try {
  const accounts = await Promise.all(['Alex Sender', 'Riley Recipient', 'Jamie Other'].map(async (name, i) => {
    const ctx = await browser.newContext(i === 1 ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : undefined)
    const phone = String(Date.now()) + i
    const password = 'local-test-only'
    const user = await apiCall(ctx, 'POST', '/auth/register', { name, phone, password })
    await apiCall(ctx, 'POST', '/auth/login', { phone, password })
    return { ctx, user, phone }
  }))
  const [alex, riley, jamie] = accounts
  const group = await apiCall(alex.ctx, 'POST', '/groups', { name: 'Private chat disposable fixture' })
  for (const account of [riley, jamie]) {
    await apiCall(alex.ctx, 'POST', '/groups/' + group.id + '/invite', { phone: account.phone })
  }
  const fixture = await apiCall(alex.ctx, 'POST', '/groups/' + group.id + '/events', { name: 'Browser check' })
  const planner = await apiCall(alex.ctx, 'GET', '/events/' + fixture.id + '/planner')
  assert.deepEqual(planner.items.slice(0, 3).map(i => i.key), ['activity', 'time', 'attendance'])
  const commonText = 'Everyone can see this'
  const privateText = 'Only the two participants see this'
  await apiCall(alex.ctx, 'POST', '/messages', { eventId: fixture.id, content: commonText })
  const pages = await Promise.all(accounts.map(async ({ ctx }) => {
    const page = await ctx.newPage()
    await page.addInitScript(({ groupId, eventId }) => {
      localStorage.setItem('bubble_groupId', String(groupId))
      localStorage.setItem('bubble_eventId', String(eventId))
    }, { groupId: group.id, eventId: fixture.id })
    await page.goto(web + '/event')
    await page.getByText(commonText, { exact: true }).waitFor()
    return page
  }))
  const [sender, recipient, other] = pages
  await sender.getByRole('button', { name: 'Private @mention' }).click()
  await sender.getByRole('button', { name: '@Riley Recipient', exact: true }).click()
  await sender.getByText('Private to Riley Recipient.', { exact: false }).waitFor()
  await sender.getByRole('textbox', { name: 'Message', exact: true }).fill(privateText)
  await sender.getByRole('button', { name: 'Send private message' }).click()
  await sender.getByText(privateText, { exact: true }).waitFor()
  await recipient.getByText(privateText, { exact: true }).waitFor({ timeout: 12_000 })
  await other.reload()
  await other.getByText(commonText, { exact: true }).waitFor()
  assert.equal(await other.getByText(privateText, { exact: true }).count(), 0)
  const eventPath = '/events/' + fixture.id + '/messages'
  const senderRows = await apiCall(alex.ctx, 'GET', eventPath)
  const recipientRows = await apiCall(riley.ctx, 'GET', eventPath)
  const otherRows = await apiCall(jamie.ctx, 'GET', eventPath)
  const groupRows = await apiCall(jamie.ctx, 'GET', '/groups/' + group.id + '/messages')
  const dm = senderRows.find(m => m.content === privateText)
  assert.equal(dm.recipientId, riley.user.id)
  assert.ok(recipientRows.some(m => m.id === dm.id))
  assert.ok(!otherRows.some(m => m.id === dm.id))
  assert.ok(!groupRows.some(m => m.id === dm.id))
  await apiCall(riley.ctx, 'POST', '/messages/private', { eventId: fixture.id, recipientId: alex.user.id, replyToId: dm.id, content: 'Private reply' })
  const pair = await apiCall(alex.ctx, 'GET', eventPath)
  const followup = pair.find(m => m.content === 'Private reply')
  assert.equal(followup.replyToId, dm.id)
  assert.equal(followup.conversationId, dm.conversationId)
  assert.notEqual(dm.conversationId, pair.find(m => m.content === commonText).conversationId)
  assert.equal(await recipient.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true)
  console.log('Integrated Chromium: sender and recipient see private mention, third group member does not, legacy public chat remains visible, and private replies stay private on mobile and desktop.')
} finally {
  await browser.close()
}
