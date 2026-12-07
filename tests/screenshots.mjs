// Takes the App Store screenshots of Scan to PDF from the local test container with headless Chrome.
// Usage: node tests/screenshots.mjs http://127.0.0.1:8095 screenshots
// Needs a local Nextcloud with the app, the SANE test backend and the account admin/admin (only for such a test container),
// language English, tag "ocr" as last choice of admin and a few entries in the list of latest scans
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const [base, out] = process.argv.slice(2)
const WIDTH = 1568
const profile = mkdtempSync(join(tmpdir(), 'stp-shots-'))
const chrome = spawn('google-chrome', ['--headless=new', '--remote-debugging-port=9339', `--user-data-dir=${profile}`, '--lang=en-US', '--hide-scrollbars', `--window-size=${WIDTH},783`, 'about:blank'], { stdio: 'ignore' })
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

let target
for (let i = 0; i < 50 && !target; i++) {
	await wait(200)
	target = await fetch('http://127.0.0.1:9339/json').then((r) => r.json()).then((list) => list.find((t) => t.type === 'page')).catch(() => null)
}
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((resolve) => ws.addEventListener('open', resolve))
let id = 0
const pending = new Map()
ws.addEventListener('message', (event) => {
	const msg = JSON.parse(event.data)
	if (msg.id && pending.has(msg.id)) {
		pending.get(msg.id)(msg)
		pending.delete(msg.id)
	}
})
const send = (method, params = {}) => new Promise((resolve) => {
	const n = ++id
	pending.set(n, resolve)
	ws.send(JSON.stringify({ id: n, method, params }))
})
const js = async (expression) => {
	const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
	if (r.result?.exceptionDetails) {
		throw new Error(JSON.stringify(r.result.exceptionDetails))
	}
	return r.result?.result?.value
}
const go = async (path) => {
	await send('Page.navigate', { url: base + path })
	await wait(3500)
}
const size = (height) => send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height, deviceScaleFactor: 1, mobile: false })
const shoot = async (file) => {
	const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 90 })
	writeFileSync(join(out, file), Buffer.from(r.result.data, 'base64'))
	console.log('saved', file)
}

await send('Page.enable')
// English dates, and the times of the list match the file names, which are in UTC
await send('Emulation.setLocaleOverride', { locale: 'en-US' })
await send('Emulation.setTimezoneOverride', { timezoneId: 'UTC' })
await size(783)
await go('/login')
// Test account of the local container
await js(`(() => {
	const set = (sel, v) => { const i = document.querySelector(sel); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, v); i.dispatchEvent(new Event('input', { bubbles: true })) }
	set('#user', 'admin'); set('#password', 'admin')
	setTimeout(() => document.querySelector('button[type=submit]').click(), 200)
})()`)
await wait(4000)

// Dialog
await go('/apps/files/')
await js(`(async () => {
	const wait = (ms) => new Promise((r) => setTimeout(r, ms))
	document.activeElement?.blur()
	;[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'New').click()
	await wait(800)
	const e = [...document.querySelectorAll('[role=menuitem], button, li')].find((b) => b.textContent.trim() === 'Scan to PDF')
	;(e.querySelector('button') ?? e).click()
	await wait(2000)
	document.activeElement?.blur()
})()`)
await wait(500)
await shoot('dialog.jpg')

// Settings, the whole page
await go('/settings/admin/scantopdf')
await wait(2000)
const height = await js(`(() => {
	const content = document.querySelector('#app-content') ?? document.body
	return Math.ceil(content.getBoundingClientRect().top + content.scrollHeight + 16)
})()`)
await size(height)
await wait(1500)
await shoot('settings.jpg')

ws.close()
chrome.kill()
