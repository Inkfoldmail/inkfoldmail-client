/**
 * Makes the two builds by copying `src/`: the page, without the screens that only the app may have, and the app, with all.
 *   node tools/build/build.js            both, into dist/page and dist/app
 * There is no bundler: the browser loads the modules as they are.
 */
import { cpSync, existsSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))

/** The folders of C09, C10, C17 and C18. */
export const APP_ONLY = ['account/join', 'account/devices', 'account/web', 'account/recover']

/** The password and the new password of C08. The rest of that folder is in both builds. */
export const APP_SESSION = 'account/session/app'

/**
 * @param {'page'|'app'} target
 * @param {string} out this folder is emptied first
 * @param {string} [src]
 */
export function build(target, out, src = join(root, 'src')) {
  const other = target === 'page' ? 'app' : 'page'
  const without = [`app/start-${other}.js`, 'fake/testing.js', ...(target === 'page' ? ['app/cards-app.js', APP_SESSION, ...APP_ONLY] : [])]
  rmSync(out, { recursive: true, force: true })
  cpSync(src, out, {
    recursive: true,
    filter: file => !/\.test\.js$|\.DS_Store$/.test(file) && !without.includes(relative(src, file).replaceAll('\\', '/')),
  })
  renameSync(join(out, `app/start-${target}.js`), join(out, 'app/start.js'))
  checkImports(out)
}

/** A module that is missing would only show in the browser, as an empty window. */
function checkImports(out) {
  for (const file of readdirSync(out, { recursive: true }).filter(f => f.endsWith('.js'))) {
    const code = readFileSync(join(out, file), 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '')
    for (const [, fixed, asked] of code.matchAll(/^(?:(?:import|export|\})[^'"\n]*\bfrom\s*|import\s*)['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]/gm)) {
      const name = fixed ?? asked
      if (!name.startsWith('.') || !existsSync(resolve(out, dirname(file), name))) throw new Error(`${file} imports ${name}, which this build does not have`)
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const target of ['page', 'app']) build(target, join(root, 'dist', target))
  console.log('built dist/page and dist/app')
}
