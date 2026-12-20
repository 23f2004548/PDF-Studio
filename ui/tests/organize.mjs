// Run with Node 22.18+ from ui using node --test tests/organize.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { PDFDocument, degrees } from 'pdf-lib'
import { organize, pageOrder, subset } from '../src/organize.ts'

test('ordered ranges and invalid selections', () => {
  assert.deepEqual(pageOrder('4 - 2, 1', 4), [3, 2, 1, 0])
  for (const value of ['', '0', '1,', '1-3,2', '2.5', '1-99999999'])
    assert.throws(() => pageOrder(value, 4))
})

test('extract, reorder, rotate relative to existing rotation and append unchanged pages', async () => {
  const doc = await PDFDocument.create()
  for (const width of [100, 200, 300]) doc.addPage([width, 400]).setRotation(degrees(270))
  const input = await doc.save()
  const bytes = await organize(input, '3,1', 90, [{ name: 'extra.pdf', arrayBuffer: async () => input.buffer }])
  const result = await PDFDocument.load(bytes)
  assert.deepEqual(result.getPages().map(p => p.getWidth()), [300,100,100,200,300])
  assert.deepEqual(result.getPages().map(p => p.getRotation().angle), [0,0,270,270,270])
  await assert.rejects(organize(input, '1', 0, [{ name: 'bad.pdf', arrayBuffer: async () => new ArrayBuffer(0) }]), /bad.pdf/)
})

test('odd and even presets use physical page numbers', () => {
  assert.equal(subset(5, true), '1, 3, 5')
  assert.equal(subset(5, false), '2, 4')
  assert.equal(subset(1, false), '')
})

test('export options honor page order and reject unsupported watermark text', async () => {
  const input = await PDFDocument.create()
  for (const angle of [0, 90, 180, 270]) {
    const page = input.addPage([400, 550])
    page.setCropBox(10, 20, 300, 500)
    page.setRotation(degrees(angle))
  }
  const bytes = await input.save()
  const highlights = { 2: [{ x: .6, y: .5, w: -.4, h: -.05, ink: '#ffde36' }] }
  const result = await PDFDocument.load(await organize(bytes, '4-1', 90, [], {
    highlights, numbers: true, watermark: 'DRAFT'
  }))
  const pages = result.getPages()
  assert.deepEqual(pages.map(p => p.getRotation().angle), [0, 270, 180, 90])
  assert.ok(pages.every(p => p.node.Contents()))
  const marked = await PDFDocument.load(await organize(bytes, '4-1', 0, [], { highlights }))
  assert.deepEqual(marked.getPages().map(p => !!p.node.Contents()), [false, false, true, false])
  await assert.rejects(organize(bytes, '1', 0, [], { watermark: '🌐' }), /Unsupported/)
})
