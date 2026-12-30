// The fake server and the portraits of its sample people. The real core takes this file's place.
import { createFake as server } from '../fake/fake.js'
import { sample, sampleDraft } from '../fake/sample.js'
import { firstDrafts } from '../mail/write/outbox.js'
import { draftOf } from '../mail/write/letter.js'

firstDrafts.push({ ...draftOf(sampleDraft), people: sampleDraft.to, updated: Date.UTC(2026, 3, 1, 12) / 1000 })
// A letter waits by the clock of this device, so the fake server begins with the same time.
const createFake = () => server({ data: { ...sample(), now: Math.floor(Date.now() / 1000) } })

/** The port of an app that is signed in. */
export const openApp = () => createFake().port

/** The port of a page in a browser that a phone of the member let in. It has none of `APP_ONLY`. */
export async function openPage() {
  const fake = createFake(), page = fake.browser(), phone = fake.port
  await phone.login({ password: fake.password })
  await phone.webAccessSet({ on: true })
  const { picture } = await page.webLogin({ login: 'jamie', password: fake.password, remember: false, way: 'device' })
  await phone.webRequest({ picture })
  await phone.webApprove({ remember: false })
  await page.webCollect()
  return page
}

const names = ['hana.mori', 'leo.bennett', 'amara.brooks', 'sofia.reyes', 'arjun.patel', 'claire.wilson', 'noah.ellis', 'miles.cole', 'ken.ito', 'jamie.rivera', 'lucy.walsh', 'david.park']
export const pictures = Object.fromEntries(names.map((name, i) => [name + '@example.com', `p${i}.webp`]))
