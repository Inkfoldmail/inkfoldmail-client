import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { APP_ONLY as APP_PORT } from '../../src/port/port.js'
import { APP_ONLY, APP_SESSION, build } from './build.js'

const root = fileURLToPath(new URL('../../', import.meta.url))
const src = join(root, 'src')
const tmp = mkdtempSync(join(tmpdir(), 'inkfold-build-'))
test.after(() => rmSync(tmp, { recursive: true, force: true }))

const files = dir => readdirSync(dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile())
  .map(e => join(e.parentPath, e.name).slice(dir.length + 1)).sort()
const digest = dir => files(dir).map(f => `${f} ${createHash('sha256').update(readFileSync(join(dir, f))).digest('hex')}`)
const read = (dir, file) => readFileSync(join(dir, file), 'utf8')
const page = join(tmp, 'page'), app = join(tmp, 'app')
build('page', page)
build('app', app)

test('two runs give the same files', () => {
  for (const [target, first] of [['page', page], ['app', app]]) {
    const again = join(tmp, target + '-again')
    build(target, again)
    assert.deepEqual(digest(again), digest(first))
  }
})

test('a run leaves nothing of the run before', () => {
  const out = join(tmp, 'stale')
  build('page', out)
  writeFileSync(join(out, 'old.js'), '')
  build('page', out)
  assert.ok(!existsSync(join(out, 'old.js')))
})

test('neither build has a test, and nothing reads a module of Node', () => {
  for (const dir of [page, app]) for (const f of files(dir).filter(f => f.endsWith('.js'))) {
    assert.doesNotMatch(f, /\.test\.js$/)
    assert.doesNotMatch(read(dir, f), /from 'node:/, f)
  }
})

test('every font, picture and film that the frame names is in both builds', () => {
  for (const dir of [page, app]) {
    const named = new Set(), has = f => existsSync(join(dir, 'style/assets', f))
    for (const css of ['style', 'workspace']) for (const [, f] of read(dir, `style/${css}.css`).matchAll(/url\(([^)]*)\)/g)) {
      assert.match(f, /^assets\/[\w.-]+$/, 'an address outside our own folder')
      named.add(f.slice(7))
    }
    for (const f of files(dir).filter(f => /\.(js|html)$/.test(f))) for (const [name] of read(dir, f).matchAll(/[\w-]+\.(?:webp|mp4|svg|woff2|ttf|png)\b/g)) named.add(name)
    // The names that the code puts together.
    for (const key of ['spring', 'summer', 'autumn', 'dusk', 'night', 'flight-day', 'flight-night']) named.add(key + '.webp').add(key + '.mp4')
    for (const key of ['mochi', 'pip', 'maple', 'luna', 'kura', 'tsuru', 'sumi', 'letter']) named.add(key + '.webp')
    for (let i = 0; i < 12; i++) named.add(`p${i}.webp`)
    named.delete('kyoto.webp') // the sample letter's photo: a name in a letter, not a file of the frame
    assert.ok(named.size > 40)
    assert.deepEqual([...named].filter(f => !has(f)), [])
    for (const licence of ['inter-OFL.txt', 'lucide-LICENSE.txt', 'phitradesign-license.txt']) assert.ok(has(licence), licence)
  }
})

test('styles, assets and icons are the prototype\'s, byte for byte', () => {
  const proto = join(root, 'prototype')
  for (const css of ['style.css', 'workspace.css']) assert.equal(read(page, 'style/' + css), read(proto, css))
  assert.deepEqual(digest(join(page, 'style/assets')), digest(join(proto, 'assets')))
  assert.ok(read(page, 'ui/icons.js').includes('export ' + read(proto, 'icons.js').trim()))
})

test('the courier flies as in the prototype: only the first lines, one name and the last lines differ', () => {
  const lines = text => text.split('\n').map(l => l.trimEnd()).filter(Boolean)
  const ours = lines(read(page, 'ui/courier.js')), theirs = lines(read(root, 'prototype/courier.js'))
  assert.deepEqual(ours.filter(l => !theirs.includes(l)), [
    "// The prototype's `courier.js` as a module: the drawing is unchanged, `run` is told whether it is night.",
    "import { asset } from './parts.js'",
    'export function draw(c,A,t,arriving,copy){',
    'export async function run(canvas,arriving,copy,done,dark){',
  ])
  assert.deepEqual(theirs.filter(l => !ours.includes(l)), ['const Courier=(()=>{', 'function draw(c,A,t,arriving,copy){', 'async function run(canvas,arriving,copy,done){', 'return {run,draw}', '})();'])
})

/** `src/` as it will be when the four app-only cards are in. */
function later(change = () => {}) {
  const dir = mkdtempSync(join(tmp, 'src-'))
  cpSync(src, dir, { recursive: true, filter: f => !f.includes('assets') })
  for (const folder of APP_ONLY) {
    mkdirSync(join(dir, folder), { recursive: true })
    writeFileSync(join(dir, folder, 'screen.js'), `export const only = '${folder}'\n`)
  }
  writeFileSync(join(dir, 'app/cards-app.js'), APP_ONLY.map(f => `import '../${f}/screen.js'\n`).join(''))
  change(dir)
  return dir
}

test('the page has none of the app-only screens, the app has all', () => {
  assert.deepEqual(APP_ONLY, ['account/join', 'account/devices', 'account/web', 'account/recover'])
  const from = later(), pageOut = join(tmp, 'later-page'), appOut = join(tmp, 'later-app')
  build('page', pageOut, from)
  build('app', appOut, from)
  const names = /account\/(join|devices|web|recover)|cards-app/
  for (const f of files(pageOut)) {
    assert.doesNotMatch(f, names)
    if (f.endsWith('.js')) assert.doesNotMatch(read(pageOut, f).replace(/^\s*(\/\/|\*|\/\*).*$/gm, ''), names, f)
  }
  for (const folder of APP_ONLY) assert.ok(existsSync(join(appOut, folder, 'screen.js')), folder)
  for (const f of files(page)) assert.doesNotMatch(f, names)
})

test('the page has no password form and no new password, and no screen there names the calls', () => {
  assert.equal(APP_SESSION, 'account/session/app')
  assert.ok(existsSync(join(app, APP_SESSION, 'new-password.js')) && existsSync(join(app, APP_SESSION, 'sign-in.js')))
  assert.deepEqual(files(page).filter(f => f.startsWith('account/session/')), ['account/session/session.js', 'account/session/texts.js'])
  for (const f of files(page).filter(f => f.endsWith('.js') && !/^(port|fake)\//.test(f))) {
    const code = read(page, f).replace(/^\s*(\/\/|\*|\/\*).*$/gm, '')
    assert.doesNotMatch(code, /passwordSet|new-?password|signInForm|type="password"/i, f)
    if (f !== 'app/sample.js') assert.doesNotMatch(code, /\.login\(/, f)
  }
})

test('a page that asks for an app-only screen does not build', () => {
  const from = later(dir => writeFileSync(join(dir, 'app/cards.js'), "import '../account/join/screen.js'\n"))
  assert.throws(() => build('page', join(tmp, 'wrong'), from), /app\/cards\.js.*account\/join\/screen\.js/)
})

test('the page starts with the port of a page, the app with that of an app', async () => {
  // The built start file runs as it is; only `main.js`, which needs a window, tells here what it was given.
  const started = async target => {
    const out = join(tmp, 'started-' + target)
    build(target, out)
    writeFileSync(join(out, 'app/main.js'), 'export const start = given => { globalThis.given = given }\nexport const loadNavigation = () => {}')
    writeFileSync(join(out, 'package.json'), '{"type":"module"}')
    globalThis.localStorage ??= {}
    await import(pathToFileURL(join(out, 'app/start.js')))
    return globalThis.given
  }
  const page = (await started('page')).port, app = (await started('app')).port
  assert.ok(APP_PORT.length > 20)
  assert.deepEqual(APP_PORT.filter(name => name in page), [])
  assert.deepEqual(APP_PORT.filter(name => !(name in app)), [])
  for (const port of [page, app]) assert.equal((await port.sessionGet()).address, 'jamie.rivera@example.com')
})

test('the page keeps nothing in the browser', () => {
  for (const f of files(page).filter(f => f.endsWith('.js'))) {
    assert.doesNotMatch(read(page, f).replace(/^\s*(\/\/|\*|\/\*).*$/gm, ''), /localStorage|sessionStorage|indexedDB|document\.cookie|serviceWorker/, f)
  }
})

test('the policy is this one, word for word', () => {
  assert.equal(read(root, 'tools/build/policy.txt'), "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' blob: data:; "
    + "font-src 'self'; media-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'\n")
})

test('the page carries the policy; only the part that a page cannot carry is left to the server', () => {
  const policy = read(root, 'tools/build/policy.txt').trim()
  const own = read(page, 'index.html').match(/Content-Security-Policy" content="([^"]*)"/)[1]
  assert.equal(own + "; frame-ancestors 'none'", policy)
})

test('one file hands HTML to the browser, and no markup has script or style inside', () => {
  const sinks = /innerHTML|outerHTML|insertAdjacentHTML|createContextualFragment|DOMParser|setHTML|srcdoc|document\.write|setAttribute\(\s*['"`](?:style|on)|\beval\(|new Function/
  const inline = /[\s"]style\s*=\s*["']|\son[a-z]+\s*=\s*["']|<style|<script(?![^>]*\bsrc=)/
  for (const f of files(src).filter(f => /\.(js|html)$/.test(f) && !f.endsWith('.test.js'))) {
    const code = read(src, f).replace(/^\s*(\/\/|\*|\/\*).*$/gm, '')
    if (f !== 'ui/html.js') assert.doesNotMatch(code, sinks, f)
    assert.doesNotMatch(code, inline, f)
    if (!['ui/html.js', 'ui/parts.js'].includes(f)) assert.doesNotMatch(code, /\btrusted\b/, f)
  }
})

test('no file names another host', () => {
  for (const f of files(app).filter(f => /\.(js|css|html)$/.test(f))) {
    const hosts = [...read(app, f).matchAll(/\b(?:https?|wss?):\/\/([\w.-]+)/g)].map(m => m[1])
    assert.deepEqual(hosts.filter(h => !/(^|\.)example(\.com|\.org|\.net)?$/.test(h)), [], f)
  }
})
