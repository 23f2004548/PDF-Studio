import { PDFDocument, degrees } from 'pdf-lib'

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

export async function organize(data: Uint8Array, range: string, rotation: number,
  extras: Array<{ name: string, arrayBuffer(): Promise<ArrayBuffer> }>) {
  const output = await PDFDocument.create()
  async function append(bytes: Uint8Array | ArrayBuffer, name: string, selection?: string) {
    const source = await PDFDocument.load(bytes).catch(() => {
      throw new Error('Cannot read ' + name + '. Choose a valid, unencrypted PDF.')
    })
    const indices = selection === undefined ? source.getPageIndices() : pageOrder(selection, source.getPageCount())
    const pages = await output.copyPages(source, indices)
    for (const page of pages) {
      if (selection && rotation) page.setRotation(degrees((page.getRotation().angle + rotation) % 360))
      output.addPage(page)
    }
  }
  await append(data, 'the open document', range)
  for (const file of extras) await append(await file.arrayBuffer(), file.name)
  return output.save()
}
