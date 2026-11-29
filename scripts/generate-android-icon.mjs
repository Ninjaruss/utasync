#!/usr/bin/env node
// Generates the Android launcher icon from the SAME source as the PWA mark:
// public/icon.svg, whose "echo 歌" paths were produced by scripts/generate-logo.mjs
// (docs/superpowers/specs/2026-08-01-logo-design.md).
//
// Why generate rather than paste: the glyph is 1.3 kB of path data that appears
// twice (the mark and its echo are the same outline at two offsets). Copying it
// by hand into the Android tree would let the two platforms' logos drift apart
// silently. This reads the committed SVG, so there is one source of truth and no
// font download — generate-logo.mjs already baked the outlines in.
//
// Usage: node scripts/generate-android-icon.mjs
//
// Writes, under android/app/src/main/res:
//   drawable/ic_launcher_foreground.xml   mark + echo, fitted to the safe zone
//   drawable/ic_launcher_monochrome.xml   mark only, for Android 13+ themed icons
//   values/ic_launcher_background.xml     the tile colour
//   mipmap-anydpi-v26/ic_launcher.xml     adaptive icon (background/foreground/monochrome)
//   mipmap-anydpi-v26/ic_launcher_round.xml
//
// No density-bucket PNGs are emitted: minSdk is 26, so every supported device
// reads the adaptive icon. A 512x512 PNG is still needed for the *store listing*,
// which is uploaded, not packaged — public/icon.svg renders it.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE = path.join(root, 'public', 'icon.svg')
const RES = path.join(root, 'android', 'app', 'src', 'main', 'res')

// An adaptive icon is a 108x108dp canvas of which only the central 72x72dp is
// guaranteed to survive the launcher's mask; the rest is parallax/bleed room.
const CANVAS_DP = 108
const SAFE_DP = 72

/** Pull the tile colour and the two glyph layers out of the PWA mark. */
function readSource() {
  const svg = fs.readFileSync(SOURCE, 'utf8')

  const viewBox = svg.match(/viewBox="0 0 (\d+) (\d+)"/)
  if (!viewBox || viewBox[1] !== viewBox[2]) {
    throw new Error(`${SOURCE}: expected a square viewBox, got ${viewBox?.[0]}`)
  }
  const viewport = Number(viewBox[1])

  const tile = svg.match(/<rect[^>]*fill="(#[0-9a-fA-F]{6})"/)
  const ink = svg.match(/<g fill="(#[0-9a-fA-F]{6})"/)
  if (!tile || !ink) throw new Error(`${SOURCE}: could not find the tile and ink colours`)

  const layers = [
    ...svg.matchAll(
      /<path\s+transform="translate\(([-\d.]+)\s+([-\d.]+)\)"(?:\s+opacity="([\d.]+)")?\s+d="([^"]+)"/g,
    ),
  ].map((m) => ({ tx: Number(m[1]), ty: Number(m[2]), alpha: m[3], d: m[4] }))

  // The mark is the one drawn at full opacity; the echo is the faded copy behind it.
  const mark = layers.find((l) => l.alpha === undefined)
  const echo = layers.find((l) => l.alpha !== undefined)
  if (layers.length !== 2 || !mark || !echo) {
    throw new Error(`${SOURCE}: expected one full-opacity path and one faded echo`)
  }
  if (mark.d !== echo.d) {
    throw new Error(`${SOURCE}: the echo is no longer the same outline as the mark`)
  }
  return { viewport, tile: tile[1], ink: ink[1], mark, echo }
}

/**
 * Bounding box of a layer in viewport coordinates.
 *
 * Taken over every coordinate pair in the path data, control points included, so
 * for curves this is a superset of the true outline — it can only ever report the
 * artwork as LARGER than it is, which makes the fit below conservative rather than
 * optimistic. The generator asserts the result against the known tile, so a path
 * format this simple reader cannot handle fails the build instead of shipping a
 * mis-scaled icon.
 */
function bounds({ tx, ty, d }) {
  const commands = new Set(d.match(/[A-Za-z]/g))
  for (const c of commands) {
    if (!'MLCZ'.includes(c)) throw new Error(`unsupported path command "${c}" in ${SOURCE}`)
  }
  const nums = d.match(/-?\d*\.?\d+/g).map(Number)
  if (nums.length % 2 !== 0) throw new Error(`odd coordinate count in ${SOURCE}`)
  const xs = []
  const ys = []
  for (let i = 0; i < nums.length; i += 2) {
    xs.push(nums[i] + tx)
    ys.push(nums[i + 1] + ty)
  }
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }
}

const { viewport, tile, ink, mark, echo } = readSource()

// The mark sits dead centre of the PWA tile and the echo is offset up and to the
// right, so the artwork as a whole is NOT centred. Centre the mark (the thing a
// user reads) and let the echo lean, exactly as the mark does everywhere else.
const markBox = bounds(mark)
const centre = viewport / 2
const markCentre = { x: (markBox.minX + markBox.maxX) / 2, y: (markBox.minY + markBox.maxY) / 2 }
if (Math.abs(markCentre.x - centre) > 1 || Math.abs(markCentre.y - centre) > 1) {
  throw new Error(
    `${SOURCE}: the mark is no longer centred in its tile ` +
      `(${markCentre.x}, ${markCentre.y} vs ${centre}) — re-derive the fit below`,
  )
}

// Two separate limits, because the launcher's mask is not always a square.
//
//  - The mark must survive a CIRCLE of the safe zone's diameter, which is the
//    harshest common mask (Pixel). 歌 is a dense glyph whose strokes run to the
//    edge of its box, so fitting its WIDTH to the safe square puts its corners
//    outside that circle and the mask cuts through real strokes — checked by
//    rendering it. What has to fit the circle is therefore the distance to the
//    mark's bounding-box CORNER, not its half-width.
//  - The echo may lean outside the circle (it is a 25% ghost, and a mask trimming
//    it is the effect working), but not outside the safe square itself.
const echoBox = bounds(echo)
const corner = Math.hypot((markBox.maxX - markBox.minX) / 2, (markBox.maxY - markBox.minY) / 2)
const reach = Math.max(
  ...[markBox, echoBox].flatMap((b) => [
    Math.abs(b.minX - centre),
    Math.abs(b.maxX - centre),
    Math.abs(b.minY - centre),
    Math.abs(b.maxY - centre),
  ]),
)
// Both limits are the same distance from centre: half the safe zone.
const fit = (SAFE_DP / 2 / Math.max(corner, reach)) * (viewport / CANVAS_DP)
const scale = Number(fit.toFixed(4))
if (!(scale > 0 && scale <= 1)) throw new Error(`computed a nonsensical icon scale: ${scale}`)

const generated = `<!-- GENERATED by scripts/generate-android-icon.mjs from public/icon.svg. Do not edit. -->`

const layer = ({ tx, ty, d, alpha }, colour) =>
  `    <group android:translateX="${tx}" android:translateY="${ty}">
        <path
            android:fillColor="${colour}"${alpha ? `\n            android:fillAlpha="${alpha}"` : ''}
            android:pathData="${d}" />
    </group>`

const vector = (layers) => `${generated}
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${CANVAS_DP}dp"
    android:height="${CANVAS_DP}dp"
    android:viewportWidth="${viewport}"
    android:viewportHeight="${viewport}">
    <!-- Scaled about the mark's centre so the artwork fits the ${SAFE_DP}dp safe zone. -->
    <group
        android:pivotX="${centre}"
        android:pivotY="${centre}"
        android:scaleX="${scale}"
        android:scaleY="${scale}">
${layers}
    </group>
</vector>
`

const adaptive = (monochrome) => `${generated}
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
${monochrome}</adaptive-icon>
`

const write = (relative, body) => {
  const target = path.join(RES, relative)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, body)
  console.log(`wrote res/${relative}`)
}

write(
  'drawable/ic_launcher_foreground.xml',
  vector([layer(echo, ink), layer(mark, ink)].join('\n')),
)
// Themed icons are tinted by the system, so the echo would read as a smudge at a
// single flat colour: the monochrome layer carries the mark alone.
write('drawable/ic_launcher_monochrome.xml', vector(layer({ ...mark, alpha: undefined }, '#FFFFFF')))
write(
  'values/ic_launcher_background.xml',
  `${generated}
<resources>
    <color name="ic_launcher_background">${tile}</color>
</resources>
`,
)
write(
  'mipmap-anydpi-v26/ic_launcher.xml',
  adaptive('    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />\n'),
)
// Round launchers mask the same adaptive icon; the alias keeps android:roundIcon
// resolvable for launchers that still ask for it.
write('mipmap-anydpi-v26/ic_launcher_round.xml', adaptive(''))

console.log(
  `\nmark ${(markBox.maxX - markBox.minX).toFixed(1)} units wide, ` +
    `fitted at scale ${scale} → ${(((markBox.maxX - markBox.minX) * scale * CANVAS_DP) / viewport).toFixed(1)}dp ` +
    `inside the ${SAFE_DP}dp safe zone.`,
)
