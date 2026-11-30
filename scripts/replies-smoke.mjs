// Run only against a disposable local Bubble backend/database and local frontend.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const front = 'http://127.0.0.1:5173'
const back = 'http://127.0.0.1:3000'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
})
try {
  const context = await browser.newContext()
  const api = context.request
  const post = async (path, data) => {
    const r = await api.post(back + path, { data })
    assert.ok(r.ok(), path + ': ' + await r.text())
    return r.json()
  }
  const phone = String(Date.now())
  const password = 'local-smoke-only'
  const user = await post('/auth/register', { name: 'Reply Tester', phone, password })
  await post('/auth/login', { phone, password })
  const group = await post('/groups', { name: 'Reply smoke group' })
  const event = await post('/groups/' + group.id + '/events', {
    name: 'Reply smoke event', initialMessage: 'First setup message',
  })
  const other = await post('/groups/' + group.id + '/events', { name: 'Another event' })
  const page = await context.newPage()
  await page.addInitScript(({ groupId, eventId }) => {
    localStorage.setItem('bubble_groupId', String(groupId))
    localStorage.setItem('bubble_eventId', String(eventId))
  }, { groupId: group.id, eventId: event.id })
  await page.goto(front + '/event')
  const reply = page.getByRole('button', { name: 'Reply to Reply Tester: First setup message', exact: true })
  await reply.click()
  await page.getByText('Replying to Reply Tester: First setup message', { exact: false }).waitFor()
  const input = page.getByPlaceholder('Type a message...')
  await input.fill('Draft survives cancel')
  await page.getByRole('button', { name: 'Cancel reply' }).click()
  assert.equal(await input.inputValue(), 'Draft survives cancel')
  await reply.click()
  await input.fill('An event reply')
  await page.getByRole('button', { name: 'Send message' }).click()
  await page.getByText('An event reply', { exact: true }).waitFor()
  await page.getByText('↪ Reply Tester: First setup message', { exact: true }).waitFor()
  await page.reload()
  await page.getByText('↪ Reply Tester: First setup message', { exact: true }).waitFor()
  const timeline = await (await api.get(back + '/events/' + event.id + '/messages')).json()
  const parent = timeline.find(m => m.content === 'First setup message')
  const child = timeline.find(m => m.content === 'An event reply')
  assert.ok(parent.conversationId > 0)
  assert.equal(child.conversationId, parent.conversationId)
  assert.equal(child.replyToId, parent.id)
  assert.deepEqual(Object.keys(parent.sender).sort(), ['id', 'name'])
  await post('/messages', { eventId: other.id, senderId: user.id, content: 'Other event parent' })
  await page.goto(front + '/messages')
  await page.getByRole('button', { name: 'Reply smoke group', exact: true }).click()
  await page.locator('div').filter({ hasText: /^Reply Tester: Other event parent Reply$/ })
    .getByRole('button', { name: 'Reply', exact: true }).click()
  await page.getByPlaceholder('type a message', { exact: true }).fill('A group-view reply')
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await page.getByText('↪ Reply Tester: Other event parent', { exact: true }).waitFor()
  const otherTimeline = await (await api.get(back + '/events/' + other.id + '/messages')).json()
  assert.equal(otherTimeline[1].replyToId, otherTimeline[0].id)
  console.log('Browser smoke passed: setup parent, cancel, send, reload, scoped group reply, and safe sender payload.')
} finally {
  await browser.close()
}
