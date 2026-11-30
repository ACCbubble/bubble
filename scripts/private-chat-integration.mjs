// Run against a disposable local Bubble frontend/backend and empty PostgreSQL fixture.
// Optional CHROMIUM_PATH points to a local Chromium executable. Never runs on production.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const web = 'http://127.0.0.1:5173'
const api = 'http://127.0.0.1:3000'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true })
try {
  const actors = []
  for (const [index, name] of ['Ada Alpha', 'Bea Baker', 'Cam Cooper'].entries()) {
    const context = await browser.newContext()
    const phone = `${Date.now()}${index}`
    const password = 'disposable-private-chat-fixture'
    const post = async (path, data) => {
      const response = await context.request.post(api + path, { data })
      assert.ok(response.ok(), path + ': ' + await response.text())
      return response.json()
    }
    const { id } = await post('/auth/register', { name, phone, password })
    await post('/auth/login', { phone, password })
    actors.push({ id, context, post, phone })
  }
  const [ada, bea, cam] = actors
  const group = await ada.post('/groups', { name: 'Private chat integration' })
  const event = await ada.post('/groups/' + group.id + '/events', { name: 'Picnic' })
  for (const member of [bea, cam]) await ada.post('/groups/' + group.id + '/invite', { phone: member.phone })
  await ada.post('/messages', { eventId: event.id, senderId: ada.id, content: 'A public control message' })
  const pages = []
  for (const actor of actors) {
    const page = await actor.context.newPage()
    await page.addInitScript(({ groupId, eventId }) => {
      localStorage.setItem('bubble_groupId', String(groupId))
      localStorage.setItem('bubble_eventId', String(eventId))
    }, { groupId: group.id, eventId: event.id })
    await page.goto(web + '/event')
    await page.getByText('A public control message', { exact: true }).waitFor()
    pages.push(page)
  }
  const [sender, recipient, thirdParty] = pages
  await sender.getByRole('textbox', { name: 'Message', exact: true }).fill('@Bea Private picnic detail')
  await sender.getByRole('button', { name: '@Bea Baker', exact: true }).click()
  await sender.getByRole('button', { name: 'Send private message' }).click()
  await sender.getByText('Private · to Bea Baker', { exact: true }).waitFor()
  await recipient.getByText('Private picnic detail', { exact: true }).waitFor()
  const incoming = await recipient.getByRole('button', { name: 'Reply to Ada Alpha: Private picnic detail', exact: true }).isEnabled()
  if (incoming) {
    await recipient.getByRole('button', { name: 'Reply to Ada Alpha: Private picnic detail', exact: true }).click()
    await recipient.getByRole('textbox', { name: 'Message', exact: true }).fill('Private reply detail')
    await recipient.getByRole('button', { name: 'Send private message' }).click()
    await sender.getByText('Private reply detail', { exact: true }).waitFor()
  }
  for (const page of pages) {
    await page.reload()
    await page.getByText('A public control message', { exact: true }).waitFor()
  }
  await sender.getByText('Private picnic detail', { exact: true }).waitFor()
  await recipient.getByText('Private picnic detail', { exact: true }).waitFor()
  assert.equal(await thirdParty.getByText('Private picnic detail', { exact: true }).count(), 0)
  assert.equal(await thirdParty.getByText('Private reply detail', { exact: true }).count(), 0)
  for (const route of ['/events/' + event.id + '/messages', '/groups/' + group.id + '/messages']) {
    const response = await cam.context.request.get(api + route)
    assert.ok(response.ok())
    const entries = await response.json()
    assert.equal(entries.some(row => row.content === 'Private picnic detail' || row.content === 'Private reply detail'), false)
  }
  assert.equal(incoming, true, 'Private messages must be replyable by the other participant')
  console.log('Private chat passed against real backend: same-group audience filter, inline private reply parity, and reload persistence.')
} finally {
  await browser.close()
}
