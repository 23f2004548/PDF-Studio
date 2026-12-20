import { PDFDocument, degrees, type PDFPage, BlendMode, rgb, StandardFonts,
  concatTransformationMatrix, pushGraphicsState, popGraphicsState } from 'pdf-lib'

export function pageOrder(input: string, count: number) {
  const pages: number[] = []
  const seen = new Set<number>()
  for (const part of input.split(',')) {
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part.trim())
    if (!match) throw new Error('Enter pages or ranges, like 3, 1-2.')
    const start = Number(match[1])
    const end = Number(match[2] ?? match[1])
    if (Math.min(start, end) < 1 || Math.max(start, end) > count)
      throw new Error('Choose pages from 1 to ' + count + '.')
    for (let n = start; ; n += start < end ? 1 : -1) {
      if (seen.has(n)) throw new Error('Page ' + n + ' is listed twice.')
      seen.add(n)
      pages.push(n - 1)
      if (n === end) break
    }
  }
  return pages
}

type Highlight = { points: [number,number][]; size: number; ink: string } | { x: number; y: number; w: number; h: number; ink: string }
type ExportOptions = {
  watermark?: string
  numbers?: boolean
  highlights?: Record<number, Highlight[]>
}

export function subset(count: number, odd: boolean) {
  return Array.from({ length: count }, (_, i) => i + 1)
    .filter(n => Boolean(n % 2) === odd).join(', ')
}

// Work in visible page coordinates, including inherited rotation and crop offsets.
function frame(page: PDFPage) {
  const { x, y, width: w, height: h } = page.getCropBox()
  const r = (page.getRotation().angle % 360 + 360) % 360
  const transform = r === 90 ? concatTransformationMatrix(0, 1, -1, 0, x + w, y)
    : r === 180 ? concatTransformationMatrix(-1, 0, 0, -1, x + w, y + h)
    : r === 270 ? concatTransformationMatrix(0, -1, 1, 0, x, y + h)
    : concatTransformationMatrix(1, 0, 0, 1, x, y)
  return { transform, width: r % 180 ? h : w, height: r % 180 ? w : h }
}

function highlight(page: PDFPage, boxes: Highlight[]) {
  const { transform, width, height } = frame(page)
  page.pushOperators(pushGraphicsState(), transform)
  for (const box of boxes) {
    const value = parseInt(box.ink.slice(1), 16)
    if ('points' in box) {
      const color = rgb((value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255)
      const xy = ([x,y]: [number,number]) => ({ x: x * width, y: (1 - y) * height })
      for (let i = 1; i < box.points.length; i++) {
        page.drawLine({ start: xy(box.points[i - 1]), end: xy(box.points[i]),
          thickness: box.size * width, color, lineCap: 1 })
      }
      continue
    }
    page.drawRectangle({
      x: Math.min(box.x, box.x + box.w) * width,
      y: (1 - Math.max(box.y, box.y + box.h)) * height,
      width: Math.abs(box.w) * width, height: Math.abs(box.h) * height,
      color: rgb((value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255),
      opacity: .55, blendMode: BlendMode.Multiply
    })
  }
  page.pushOperators(popGraphicsState())
}

async function stamp(output: PDFDocument, options: ExportOptions) {
  const mark = options.watermark?.trim() || ''
  if (!mark && !options.numbers) return
  const font = await output.embedFont(StandardFonts.HelveticaBold)
  const supported = new Set(font.getCharacterSet())
  if ([...mark].some(c => !supported.has(c.codePointAt(0)!)))
    throw Error('Unsupported watermark character. Use Latin text or numbers.')
  const pages = output.getPages()
  pages.forEach((page, index) => {
    const { transform, width, height } = frame(page)
    page.pushOperators(pushGraphicsState(), transform)
    if (mark) {
      const angle = Math.atan2(height, width)
      const size = Math.min(88, width / 6, height / 6, .72 * Math.hypot(width, height) / font.widthOfTextAtSize(mark, 1))
      const half = font.widthOfTextAtSize(mark, size) / 2
      page.drawText(mark, {
        x: width / 2 - half * Math.cos(angle) + size * .35 * Math.sin(angle),
        y: height / 2 - half * Math.sin(angle) - size * .35 * Math.cos(angle),
        rotate: degrees(angle * 180 / Math.PI), font, size, opacity: .2, color: rgb(.55, .12, .1)
      })
    }
    if (options.numbers) {
      const label = (index + 1) + ' / ' + pages.length
      const size = Math.min(10, height / 20, width / 12)
      page.drawText(label, { font, size, x: (width - font.widthOfTextAtSize(label, size)) / 2, y: size, color: rgb(.25,.25,.25) })
    }
    page.pushOperators(popGraphicsState())
  })
}

export async function organize(data: Uint8Array, range: string, rotation: number,
  extras: Array<{ name: string, arrayBuffer(): Promise<ArrayBuffer> }>, options: ExportOptions = {}) {
  const output = await PDFDocument.create()
  async function append(bytes: Uint8Array | ArrayBuffer, name: string, selection?: string) {
    const source = await PDFDocument.load(bytes).catch(() => {
      throw new Error('Cannot read ' + name + '. Choose a valid, unencrypted PDF.')
    })
    const indices = selection === undefined ? source.getPageIndices() : pageOrder(selection, source.getPageCount())
    const pages = await output.copyPages(source, indices)
    for (const [i, page] of pages.entries()) {
      const boxes = selection !== undefined ? options.highlights?.[indices[i] + 1] : undefined
      if (boxes?.length) highlight(page, boxes)
      if (selection && rotation) page.setRotation(degrees((page.getRotation().angle + rotation) % 360))
      output.addPage(page)
    }
  }
  await append(data, 'the open document', range)
  for (const file of extras) await append(await file.arrayBuffer(), file.name)
  await stamp(output, options)
  return output.save()
}
