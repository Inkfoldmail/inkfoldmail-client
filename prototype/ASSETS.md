# The imported prototype and its assets

Everything in this folder is an unchanged copy, except this file and `IMPORT.sha256`.
`tools/verify-import.sh` checks that.

- Source: `app-prototypes/` in <https://github.com/Inkfoldmail/website>
- Source commit: `f6dc9db09453b6f1f67e76978851eb5b362bd0af`
- Imported: 2026-12-30

## Left out

| Folder | Why |
|---|---|
| `release/` | Output of the prototype's build |
| `screenshots/`, `admin/screenshots/` | Output of its capture scripts |

These three folders are most of the size of the source. Links to them in the prototype's own documents do not work here;
the files are in the source repository. Nothing that the prototype's `.gitignore` files exclude was in the source.

## The handwriting font

`assets/hand.ttf` is Handwritten Thin by phitradesign, a third-party font. Its note, `assets/phitradesign-license.txt`, says:

> Copyright © 2013 phitradesign. All rights reserved.

> "This Font is free for commercial use, but Im always happy about donations."
> This permission is for the Thin font, not the additional paid styles.

The note does not state whether the file may be passed on. The font is included by the CEO's second answer below.

## The CEO's answers

Both are of 2026-12-30:

1. On the artwork and fonts: "yes use it please".
2. Later the same day: "we wont to use everything from prototype including fonts, style colors, illustrations, animations
   everything pixel to pixel as is".

These are instructions to use the files. No text in this tree states who holds the rights to the pictures, films and
drawings. Who made each, and whether a portrait shows a real person, is not recorded.

`lucide-LICENSE.txt` is for the Lucide icons, which the client's build plan finds in `icons.js`, outside `assets/`. That file has
no Lucide marker of its own. The licence names no file in the table.

## Files in `assets/`

| File | Bytes | Kind | Covered by |
|---|---:|---|---|
| `autumn.mp4` | 586676 | film | no licence file; used on the CEO's answers above |
| `autumn.webp` | 52498 | picture | no licence file; used on the CEO's answers above |
| `dusk.mp4` | 361040 | film | no licence file; used on the CEO's answers above |
| `dusk.webp` | 30866 | picture | no licence file; used on the CEO's answers above |
| `fibers.svg` | 365 | drawing (SVG) | no licence file; used on the CEO's answers above |
| `flight-day.mp4` | 408088 | film | no licence file; used on the CEO's answers above |
| `flight-day.webp` | 13224 | picture | no licence file; used on the CEO's answers above |
| `flight-night.mp4` | 528814 | film | no licence file; used on the CEO's answers above |
| `flight-night.webp` | 16886 | picture | no licence file; used on the CEO's answers above |
| `flight.webp` | 105706 | picture | no licence file; used on the CEO's answers above |
| `hand.ttf` | 30472 | font (phitradesign Handwritten Thin) | `phitradesign-license.txt`: "free for commercial use", "All rights reserved"; the note does not state whether the file may be passed on; included by the CEO's second answer above |
| `inter-400.woff2` | 19316 | font (Inter) | `inter-OFL.txt` |
| `inter-500.woff2` | 19824 | font (Inter) | `inter-OFL.txt` |
| `inter-600.woff2` | 24036 | font (Inter) | `inter-OFL.txt` |
| `inter-OFL.txt` | 4377 | licence text | itself: SIL Open Font License 1.1, for the Inter fonts |
| `kura.webp` | 78092 | picture | no licence file; used on the CEO's answers above |
| `kyoto.webp` | 363642 | picture | no licence file; used on the CEO's answers above |
| `lake.webp` | 164686 | picture | no licence file; used on the CEO's answers above |
| `letter.webp` | 116424 | picture | no licence file; used on the CEO's answers above |
| `lucide-LICENSE.txt` | 3208 | licence text | itself: ISC, and MIT for the icons from Feather |
| `luna.webp` | 98296 | picture | no licence file; used on the CEO's answers above |
| `maple.webp` | 110416 | picture | no licence file; used on the CEO's answers above |
| `mark.svg` | 52699 | drawing (SVG) | no licence file; used on the CEO's answers above |
| `mist-192.png` | 32130 | picture | no licence file; used on the CEO's answers above |
| `mist-512.png` | 195991 | picture | no licence file; used on the CEO's answers above |
| `mochi.webp` | 82252 | picture | no licence file; used on the CEO's answers above |
| `moonlight.webp` | 232518 | picture | no licence file; used on the CEO's answers above |
| `night.mp4` | 455401 | film | no licence file; used on the CEO's answers above |
| `night.webp` | 28366 | picture | no licence file; used on the CEO's answers above |
| `ori.svg` | 51944 | drawing (SVG) | no licence file; used on the CEO's answers above |
| `p0.webp` | 7794 | picture, portrait of a person | no licence file; used on the CEO's answers above |
| `p1.webp` | 6700 | picture, portrait of a person | no licence file; used on the CEO's answers above |
| `p10.webp` | 7084 | picture, portrait of a person | no licence file; used on the CEO's answers above |
| `p11.webp` | 7308 | picture, portrait of a person | no licence file; used on the CEO's answers above |
| `p2.webp` | 7142 | picture, portrait of a person | no licence file; used on the CEO's answers above |
| `p3.webp` | 7710 | picture, portrait of a person | no licence file; used on the CEO's answers above |
| `p4.webp` | 8084 | picture, portrait of a person | no licence file; used on the CEO's answers above |
| `p5.webp` | 9264 | picture, portrait of a person | no licence file; used on the CEO's answers above |
| `p6.webp` | 7948 | picture, portrait of a person | no licence file; used on the CEO's answers above |
| `p7.webp` | 6466 | picture, portrait of a person | no licence file; used on the CEO's answers above |
| `p8.webp` | 7422 | picture, portrait of a person | no licence file; used on the CEO's answers above |
| `p9.webp` | 8536 | picture, portrait of a person | no licence file; used on the CEO's answers above |
| `phitradesign-license.txt` | 431 | licence text | itself: the note for `hand.ttf` |
| `pip.webp` | 86840 | picture | no licence file; used on the CEO's answers above |
| `portrait-luna.webp` | 470490 | picture | no licence file; used on the CEO's answers above |
| `portrait-maple.webp` | 519836 | picture | no licence file; used on the CEO's answers above |
| `portrait-mochi.webp` | 279754 | picture | no licence file; used on the CEO's answers above |
| `portrait-pip.webp` | 311158 | picture | no licence file; used on the CEO's answers above |
| `sakura.webp` | 68970 | picture | no licence file; used on the CEO's answers above |
| `spring.mp4` | 790789 | film | no licence file; used on the CEO's answers above |
| `spring.webp` | 45282 | picture | no licence file; used on the CEO's answers above |
| `still.svg` | 51388 | drawing (SVG) | no licence file; used on the CEO's answers above |
| `sumi.webp` | 58832 | picture | no licence file; used on the CEO's answers above |
| `summer.mp4` | 560797 | film | no licence file; used on the CEO's answers above |
| `summer.webp` | 36244 | picture | no licence file; used on the CEO's answers above |
| `tsuru.webp` | 59008 | picture | no licence file; used on the CEO's answers above |
