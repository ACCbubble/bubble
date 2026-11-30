// Run against local Vite. All API calls are fixture-intercepted.
import assert from 'node:assert/strict'
import { chromium, devices } from 'playwright-core'

const web = process.env.BUBBLE_TEST_WEB ?? 'http://127.0.0.1:5173'
const api = process.env.BUBBLE_TEST_API ?? 'http://127.0.0.1:3001'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true })

async function fixture(mode, options) {
  const context = await browser.newContext(options)
  let session = mode
  let refreshes = 0
  let registrationFails = false
  const auth = []
  await context.routeWebSocket(url => url.host === new URL(api).host, socket => {
    socket.send(JSON.stringify({ type: 'context_updated' }))
  })
  await context.route(url => url.origin === api, route => {
    const req = route.request()
    const cors = { 'access-control-allow-origin': web, 'access-control-allow-credentials': 'true',
      'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'Content-Type' }
    const json = (body, status = 200) => route.fulfill({ status, json: body, headers: cors })
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const { pathname } = new URL(req.url())
    switch (pathname) {
      case '/auth/me': return session === 'active' ? json({ userId: 9, name: 'Riley' }) : json({ error: 'Unauthorized' }, 401)
      case '/auth/refresh':
        refreshes++
        if (session === 'expired') { session = 'active'; return json({ ok: true }) }
        return json({ error: 'Unauthorized' }, 401)
      case '/auth/register':
      case '/auth/demo-signup':
        auth.push({ pathname, body: req.postDataJSON() })
        if (registrationFails) return json({ error: 'Phone is already registered' }, 409)
        if (pathname.endsWith('demo-signup')) session = 'active'
        return json(pathname.endsWith('demo-signup') ? { groupId: 3, eventId: 5 } : { ok: true })
      case '/auth/login': session = 'active'; auth.push({ pathname, body: req.postDataJSON() }); return json({ ok: true })
      case '/emoji-types':
      case '/groups':
        return json([])
      default: throw new Error('Unexpected fixture route: ' + pathname)
    }
  })
  return { context, auth, refreshes: () => refreshes, rejectRegistration: value => { registrationFails = value } }
}

async function fill(account) {
  await account.getByLabel('Name', { exact: true }).fill('Riley')
  await account.getByLabel('Phone', { exact: true }).fill('5550100009')
  await account.getByLabel('Password', { exact: true }).fill('test-only-secret')
}

try {
  const guest = await fixture('anonymous', { ...devices['iPhone 13'] })
  const page = await guest.context.newPage()
  await page.goto(web + '/')
  const account = page.getByRole('region', { name: 'Create your Bubble account' })
  await account.waitFor()
  assert.equal(await page.getByRole('heading', { name: 'How it works' }).count(), 0)
  assert.equal(await page.getByText('Sign in', { exact: true }).count(), 0)
  assert.equal(await page.getByRole('link', { name: 'Open Chats' }).count(), 0)
  assert.equal(await page.getByRole('link', { name: 'Create account', exact: true }).getAttribute('href'), '#create-account')
  await page.getByRole('link', { name: 'Continue', exact: true }).click()
  await page.waitForURL('**/sign-in')
  await page.getByRole('heading', { name: 'Sign in' }).waitFor()
  assert.equal(await page.getByRole('link', { name: /create an account|sign up/i }).count(), 0)
  await page.goto(web + '/sign-up')
  await page.waitForURL('**/#create-account')
  await account.waitFor()
  assert.equal(await page.getByRole('heading', { name: 'How it works' }).count(), 0)
  await fill(account)
  guest.rejectRegistration(true)
  await account.getByRole('button', { name: 'Create account', exact: true }).click()
  await account.getByRole('alert').getByText('Phone is already registered').waitFor()
  guest.rejectRegistration(false)
  await account.getByRole('button', { name: 'Create account', exact: true }).click()
  await page.waitForURL('**/event')
  assert.deepEqual(guest.auth.map(call => call.pathname), ['/auth/register', '/auth/register', '/auth/login'])
  const menu = page.getByRole('button', { name: /account menu/i })
  await menu.click()
  assert.equal(await page.getByText(/^(sign up|create account)$/i).count(), 0)
  await page.goto(web + '/')
  await page.getByRole('link', { name: 'Open Chats', exact: true }).click()
  await page.waitForURL('**/event')
  await guest.context.close()

  const expired = await fixture('expired')
  const returning = await expired.context.newPage()
  await returning.goto(web + '/')
  await returning.getByRole('link', { name: 'Open Chats', exact: true }).waitFor()
  assert.equal(expired.refreshes(), 1)
  assert.equal(await returning.getByRole('region', { name: 'Create your Bubble account' }).count(), 0)
  assert.equal(await returning.getByText('Sign in', { exact: true }).count(), 0)
  await expired.context.close()

  const demo = await fixture('anonymous')
  const demoPage = await demo.context.newPage()
  await demoPage.goto(web + '/?join=demo#create-account')
  await demoPage.waitForURL('**/demosignup')
  assert.equal(await demoPage.getByRole('heading', { name: 'Group chat for making plans' }).count(), 0)
  const demoAccount = demoPage.getByRole('region', { name: 'Create an account to join the demo' })
  await fill(demoAccount)
  await demoAccount.getByRole('button', { name: 'Create account', exact: true }).click()
  await demoPage.waitForURL('**/event')
  assert.deepEqual(demo.auth.map(call => call.pathname), ['/auth/demo-signup'])
  assert.equal(await demoPage.evaluate(() => localStorage.getItem('bubble_eventId')), '5')
  await demo.context.close()

  console.log('Landing auth passed: anonymous, signed in, expired session, errors, legacy signup, demo signup, account menu, and mobile.')
} finally {
  await browser.close()
}
