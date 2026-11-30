// Start Vite locally with VITE_API_BASE_URL=http://127.0.0.1:3001.
// Fixture mode intercepts every request to the local API origin; no production services are contacted.
import assert from 'node:assert/strict'
import { chromium, devices } from 'playwright-core'

const web = process.env.BUBBLE_TEST_WEB ?? 'http://127.0.0.1:5173'
const api = process.env.BUBBLE_TEST_API ?? 'http://127.0.0.1:3001'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true })
const event = { id: 5, groupId: 3, name: 'Saturday picnic', location: null, eventTime: null, description: null }
const group = { id: 3, name: 'Picnic crew' }
const mia = { id: 2, name: 'Mia' }
const riley = { id: 1, name: 'Riley' }
const buildMessage = (id, content, values = {}) => ({
  id, eventId: event.id, createdAt: new Date(2026, 0, 1, 12, 0, id).toISOString(),
  sender: riley, conversationId: 1, content, ...values,
})

async function fixture(context, initialSession = false) {
  let signedIn = initialSession
  const entries = [
    buildMessage(6, 'See you there!', { sender: mia }),
    buildMessage(4, 'Exact original text, not visible until expanded', {
      sender: mia, hidden: true, hiddenSummary: 'Quick note about snacks',
    }),
    buildMessage(2, 'Are we meeting at the park?'),
    buildMessage(3, 'I can bring the cooler.', { sender: mia }),
    buildMessage(7, 'Right after the other message.'),
    buildMessage(8, 'Another quick message.'),
    buildMessage(9, 'I’m back after a break.', { createdAt: new Date(2026, 0, 1, 12, 8).toISOString() }),
  ]
  const sends = []
  let disablePrivate = false
  let plannedTime = null
  await context.routeWebSocket(url => url.host === new URL(api).host, socket => {
    socket.send(JSON.stringify({ type: 'context_updated' }))
  })
  await context.route(url => url.origin === api, async route => {
    const request = route.request()
    const { pathname } = new URL(request.url())
    const cors = { 'access-control-allow-origin': web, 'access-control-allow-credentials': 'true',
      'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'Content-Type' }
    const json = (body, status = 200) => route.fulfill({ status, json: body, headers: cors })
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    switch (pathname) {
      case '/auth/login': signedIn = true; return json({ ok: true })
      case '/auth/me': return signedIn ? json({ userId: 1, name: riley.name }) : json({ error: 'Not signed in' }, 401)
      case '/auth/refresh': return json({ error: 'Not signed in' }, 401)
      case '/attributes': return json({ attributes: [] })
      case '/emoji-types': return json([])
      case '/groups': return json([group])
      case '/groups/3/events': return json([event])
      case '/groups/3/members': return json([{ userId: 1, user: riley }, { userId: 2, user: mia }])
      case '/events/5': return json(event)
      case '/roundtable': return json({ members: [], promotedMessages: [
        { id: 3, senderId: 2, senderName: 'Mia', content: 'I can bring the cooler.' },
      ] })
      case '/events/5/planner': return json({ openAtMessageId: 2, items: [
        { key: 'activity', label: 'Activity', status: 'resolved', value: 'Picnic' },
        { key: 'time', label: 'Time', status: plannedTime ? 'resolved' : 'open', value: plannedTime },
      ] })
      case '/events/5/messages':
      case '/groups/3/messages': return json(entries)
      case '/messages':
      case '/messages/private': {
        const body = request.postDataJSON()
        sends.push({ pathname, body })
        if (pathname === '/messages/private' && disablePrivate) return json({ error: 'Private messaging unavailable' }, 404)
        const entry = buildMessage(100 + sends.length, body.content, { replyToId: body.replyToId, recipientId: body.recipientId })
        entries.push(entry)
        return json(entry)
      }
      default: throw Error('Unexpected test-fixture route: ' + pathname)
    }
  })
  return { entries, sends, setPlannedTime: value => { plannedTime = value }, stopPrivate: () => { disablePrivate = true } }
}

try {
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 820 } })
  const data = await fixture(desktop)
  const page = await desktop.newPage()
  await page.goto(web + '/')
  await page.getByRole('heading', { level: 1, name: 'Group chat for making plans' }).waitFor()
  assert.equal(await page.locator('main').count(), 1)
  assert.equal(await page.locator('html').getAttribute('data-dark'), '1')
  assert.equal(await page.getByRole('link', { name: 'Try the demo' }).getAttribute('href'), '/demo')
  await page.getByRole('link', { name: 'Continue', exact: true }).click()
  await page.getByLabel('Phone', { exact: true }).fill('5550100000')
  await page.getByLabel('Password', { exact: true }).fill('test-fixture')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL('**/event')
  const message = page.getByRole('textbox', { name: 'Message', exact: true })
  const history = page.getByLabel('Message history')
  await history.getByText('See you there!').waitFor()
  assert.equal(await page.getByText('For You Filter').count(), 0)
  assert.deepEqual(await history.locator('article').evaluateAll(rows => rows.map(row => row.dataset.messageId)), ['2', '3', '4', '6', '7', '8', '9'])
  const firstOwn = history.locator('[data-message-id="7"]')
  const secondOwn = history.locator('[data-message-id="8"]')
  const laterOwn = history.locator('[data-message-id="9"]')
  const ownReply = firstOwn.getByRole('button', { name: 'Reply to Riley: Right after the other message.', exact: true })
  const ownText = firstOwn.getByText('Right after the other message.', { exact: true })
  const [firstBounds, secondBounds, laterBounds, actionBounds, bubbleBounds] =
    await Promise.all([firstOwn, secondOwn, laterOwn, ownReply, ownText].map(node => node.boundingBox()))
  assert.ok(actionBounds.y >= bubbleBounds.y + bubbleBounds.height - 1, 'Reply should sit below its message bubble')
  assert.ok(Math.abs(actionBounds.x + actionBounds.width - bubbleBounds.x - bubbleBounds.width) <= 5, 'Own Reply and bubble should be right-aligned')
  assert.ok(secondBounds.y - firstBounds.y - firstBounds.height <= 5, 'Nearby messages should be compact')
  assert.ok(laterBounds.y - secondBounds.y - secondBounds.height >= 15, 'The timeline should add space after a long pause')
  assert.equal(await firstOwn.locator('time').count(), 0, 'Do not repeat the time between nearby same-sender messages')
  assert.equal(await secondOwn.locator('time').count(), 1)
  await ownReply.focus()
  await ownReply.press('Enter')
  await page.getByRole('button', { name: 'Cancel reply' }).click()
  const collapse = history.getByRole('button', { name: 'Mia: Quick note about snacks' })
  assert.equal(await collapse.getAttribute('aria-expanded'), 'false')
  assert.equal(await history.getByText('Exact original text, not visible until expanded').count(), 0)
  await collapse.focus()
  await collapse.press('Enter')
  await history.getByText('Exact original text, not visible until expanded').waitFor()
  await history.getByRole('button', { name: 'Collapse message' }).click()

  await history.getByRole('button', { name: 'Reply to Mia: I can bring the cooler.', exact: true }).click()
  await message.fill('I’ll bring ice.')
  await page.getByRole('button', { name: 'Cancel reply' }).click()
  assert.equal(await message.inputValue(), 'I’ll bring ice.')
  await history.getByRole('button', { name: 'Reply to Mia: I can bring the cooler.', exact: true }).click()
  await page.getByRole('button', { name: 'Send message', exact: true }).click()
  await history.getByText('↪ Mia: I can bring the cooler.', { exact: true }).waitFor()
  assert.equal(data.sends.at(-1).body.replyToId, 3)

  await message.fill('@Mia Only Mia sees this')
  const finder = page.getByRole('textbox', { name: 'Find a group member' })
  await finder.fill('Mia')
  await finder.press('Enter')
  assert.equal(data.sends.length, 1)
  await page.getByRole('button', { name: '@Mia', exact: true }).click()
  await page.getByText('Private to Mia. Only you two can see it.').waitFor()
  await page.getByRole('button', { name: 'Send private message', exact: true }).click()
  await history.getByText('Private · to Mia', { exact: true }).waitFor()
  assert.equal(data.sends.at(-1).pathname, '/messages/private')
  assert.equal(data.sends.at(-1).body.recipientId, mia.id)
  assert.equal(data.sends.at(-1).body.content, 'Only Mia sees this')

  data.entries.push(buildMessage(120, 'A private response from Mia', { sender: mia, recipientId: 1 }))
  await history.getByText('A private response from Mia', { exact: true }).waitFor({ timeout: 9000 })
  await history.getByRole('button', { name: 'Reply to Mia: A private response from Mia', exact: true }).click()
  assert.equal(await page.getByRole('button', { name: 'Private @mention', exact: true }).count(), 0)
  await message.fill('Private response draft')
  await page.getByRole('button', { name: 'Cancel reply' }).click()
  assert.equal(await message.inputValue(), 'Private response draft')
  await page.getByText('Private to Mia. Only you two can see it.').waitFor()

  data.stopPrivate()
  await page.getByRole('button', { name: 'Send private message', exact: true }).click()
  await page.getByRole('alert').getByText('Private messaging unavailable').waitFor()
  assert.equal(await message.inputValue(), 'Private response draft')
  assert.equal(data.sends.length, 3)
  assert.equal(data.sends.at(-1).pathname, '/messages/private')
  assert.equal(await history.getByText('Private response draft', { exact: true }).count(), 0)

  await page.reload()
  await history.getByText('A private response from Mia', { exact: true }).waitFor()
  await history.getByText('↪ Mia: I can bring the cooler.', { exact: true }).waitFor()
  await page.getByText('Date and time not decided yet').waitFor()
  assert.equal(await page.getByText(/Event plan ·/).count(), 0)
  assert.equal(await page.locator('html').getAttribute('data-dark'), '1')
  const themeSwitch = page.getByRole('switch', { name: 'Dark mode' })
  await themeSwitch.click()
  assert.equal(await themeSwitch.getAttribute('aria-checked'), 'false')
  await page.reload()
  await page.getByText('Date and time not decided yet').waitFor()
  assert.equal(await page.locator('html').getAttribute('data-dark'), '')
  await themeSwitch.click()
  data.setPlannedTime('Saturday, 6 PM')
  await page.reload()
  const details = page.getByLabel('Event details')
  await details.getByText('Saturday, 6 PM').waitFor()
  assert.equal(await details.getByText('Saturday, 6 PM').count(), 1)
  assert.equal(await details.getByText('Date and time not decided yet').count(), 0)
  await page.getByRole('button', { name: /Round Table · Mia/ }).click()
  await history.locator('[data-message-id="3"]:focus').waitFor()
  await desktop.close()

  const mobile = await browser.newContext({ ...devices['iPhone 13'] })
  const mobileData = await fixture(mobile, true)
  const phone = await mobile.newPage()
  await phone.goto(web + '/')
  await phone.getByRole('heading', { level: 1, name: 'Group chat for making plans' }).waitFor()
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true)
  await phone.getByRole('link', { name: 'Open Chats', exact: true }).click()
  await phone.getByLabel('Message history').getByText('See you there!').waitFor()
  const mobileOwnReply = phone.getByRole('button', { name: 'Reply to Riley: Right after the other message.', exact: true })
  assert.ok((await mobileOwnReply.boundingBox()).height >= 24, 'Subtle Reply should remain a usable touch target')
  await mobileOwnReply.tap()
  await phone.getByRole('button', { name: 'Cancel reply' }).tap()
  await phone.getByRole('button', { name: /Round Table$/ }).click()
  await phone.getByRole('button', { name: /Round Table · Mia/ }).click()
  await phone.getByLabel('Message history').locator('[data-message-id="3"]:focus').waitFor()
  await phone.getByRole('button', { name: 'Private @mention' }).click()
  await phone.getByRole('button', { name: '@Mia' }).click()
  const controlsFit = await phone.getByRole('form', { name: 'Chat composer' }).evaluate(el => {
    const bounds = el.getBoundingClientRect()
    return bounds.left >= 0 && bounds.right <= innerWidth
  })
  assert.equal(controlsFit, true, 'Composer should fit a 390px mobile viewport')
  await phone.getByRole('textbox', { name: 'Message', exact: true }).fill('Mobile private message')
  await phone.getByRole('button', { name: 'Send private message' }).click()
  await phone.getByText('Private · to Mia').waitFor()
  assert.equal(mobileData.sends.at(-1).body.recipientId, mia.id)
  await phone.goto(web + '/messages')
  await phone.getByRole('combobox', { name: 'Group' }).selectOption('3')
  await phone.getByRole('button', { name: 'Mia: Quick note about snacks' }).waitFor()
  await mobile.close()
  console.log('Chat UX passed at desktop and mobile: chronology, accessible collapse, reply cancel/send/reload, audience, private delivery/404, compact spacing, and Reply placement.')
} finally {
  await browser.close()
}
