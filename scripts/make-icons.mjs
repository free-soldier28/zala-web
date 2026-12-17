// Генератор иконок PWA без внешних зависимостей: рисуем «Z» в тёмной плитке
// и кодируем PNG вручную (zlib из Node).
// Запуск: node scripts/make-icons.mjs
import { deflateSync } from 'node:zlib'
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons')

/** Полигон буквы Z в координатах 0..1 (квадрат 512x512). */
const Z_POLY = [
  [140, 132], [372, 132], [372, 190], [200, 322], [372, 322],
  [372, 380], [140, 380], [140, 322], [312, 190], [140, 190],
].map(([x, y]) => [x / 512, y / 512])

function inPolygon(x, y, poly) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function roundedRectMask(x, y, radius) {
  const r = radius
  const cx = Math.min(Math.max(x, r), 1 - r)
  const cy = Math.min(Math.max(y, r), 1 - r)
  const dx = x - cx
  const dy = y - cy
  return Math.hypot(dx, dy) <= r ? 1 : 0
}

function mix(a, b, t) {
  return a + (b - a) * t
}

/** Рисует иконку size×size и возвращает RGBA-буфер. */
function renderIcon(size, { padding = 0, radius = 0.22 } = {}) {
  const buf = Buffer.alloc(size * size * 4)
  const scale = 1 - padding * 2 // доля, которую занимает контент
  const off = padding

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const u = (px + 0.5) / size
      const v = (py + 0.5) / size
      const alpha = roundedRectMask(u, v, radius)
      // фон: мягкий градиент сверху вниз
      const g = v
      const r = mix(28, 12, g)
      const gg = mix(35, 15, g)
      const b = mix(43, 19, g)
      // буква Z
      const zu = (u - off) / scale
      const zv = (v - off) / scale
      const isZ = zu >= 0 && zu <= 1 && zv >= 0 && zv <= 1 && inPolygon(zu, zv, Z_POLY)
      const i = (py * size + px) * 4
      if (isZ) {
        buf[i] = 242; buf[i + 1] = 245; buf[i + 2] = 248; buf[i + 3] = 255 * alpha
      } else {
        buf[i] = r; buf[i + 1] = gg; buf[i + 2] = b; buf[i + 3] = 255 * alpha
      }
    }
  }
  return buf
}

const crcTable = (() => {
  const table = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c
  }
  return table
})()

function crc32(buf) {
  let c = 0xffffffff
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const typeBuf = Buffer.from(type, 'ascii')
  const body = Buffer.concat([typeBuf, data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0 // фильтр none
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

mkdirSync(OUT, { recursive: true })

const targets = [
  { file: 'icon-192.png', size: 192, opts: {} },
  { file: 'icon-512.png', size: 512, opts: {} },
  // maskable: больше воздуха по краям, скругления не нужны — их режет система
  { file: 'icon-maskable-512.png', size: 512, opts: { padding: 0.1, radius: 0.5 } },
  { file: 'apple-touch-icon-180.png', size: 180, opts: { radius: 0.0001 } },
]

for (const { file, size, opts } of targets) {
  const png = encodePng(size, size, renderIcon(size, opts))
  writeFileSync(join(OUT, file), png)
  console.log(`${file}: ${size}x${size}, ${(png.length / 1024).toFixed(1)} КБ`)
}
