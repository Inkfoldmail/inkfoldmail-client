// The fake server and the portraits of its sample people. The real core takes this file's place.
import { createFake } from '../fake/fake.js'

export const { port } = createFake()

const names = ['hana.mori', 'leo.bennett', 'amara.brooks', 'sofia.reyes', 'arjun.patel', 'claire.wilson', 'noah.ellis', 'miles.cole', 'ken.ito', 'jamie.rivera', 'lucy.walsh', 'david.park']
export const pictures = Object.fromEntries(names.map((name, i) => [name + '@example.com', `p${i}.webp`]))
