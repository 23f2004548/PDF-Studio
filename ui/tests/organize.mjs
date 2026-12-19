// Run with Node 22.18+ from ui using node --test tests/organize.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { PDFDocument, degrees } from 'pdf-lib'
import { organize, pageOrder } from '../src/organize.ts'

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
