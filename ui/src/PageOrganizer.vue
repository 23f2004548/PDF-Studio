<script setup lang="ts">
import { ref, shallowRef } from 'vue'

const props = defineProps<{
  pdf: { getData(): Promise<Uint8Array>, numPages: number }
  name: string
  current: number
}>()
const range = ref('1-' + props.pdf.numPages)
const watermark = ref('')
const numbers = ref(false)
async function selectParity(odd: boolean) {
  const { subset } = await import('./organize')
  range.value = subset(props.pdf.numPages, odd)
}
const angle = ref(0)
const files = shallowRef<File[]>([])
const busy = ref(false)
const message = ref('')

function choose(event: Event) {
  files.value = Array.from((event.target as HTMLInputElement).files ?? [])
}

async function download() {
  if (busy.value) return
  busy.value = true
  message.value = ''
  try {
    const { organize } = await import('./organize')
    const bytes = await organize(await props.pdf.getData(), range.value, angle.value, files.value, { watermark: watermark.value, numbers: numbers.value })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }))
    link.download = props.name.replace(/\.pdf$/i, '') + '-organized.pdf'
    setTimeout(() => URL.revokeObjectURL(link.href), 60000)
    link.click()
    message.value = 'Download requested.'
  } catch (error) {
    message.value = error instanceof Error ? error.message : 'Could not create the PDF.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <details class="organizer" @keydown.stop>
    <summary>Organize &amp; merge</summary>
    <form @submit.prevent="download" @input="message = ''">
      <fieldset :disabled="busy">
        <label>Pages in export order
          <input v-model="range" required placeholder="3, 1-2" />
        </label>
        <div class="presets">
          <button type="button" @click="range = String(current)">Current</button>
          <button type="button" @click="range = '1-' + pdf.numPages">All</button>
          <button type="button" @click="range = pdf.numPages + '-1'">Reverse</button>
          <button type="button" @click="selectParity(true)">Odd</button>
          <button type="button" :disabled="pdf.numPages < 2" @click="selectParity(false)">Even</button>
        </div>
        <label>Rotate selected pages
          <select v-model="angle">
            <option :value="0">Keep orientation</option>
            <option :value="90">90° right</option>
            <option :value="180">180°</option>
            <option :value="270">90° left</option>
          </select>
        </label>
        <label>Append complete PDFs
          <input type="file" accept=".pdf,application/pdf" multiple @change="choose" />
        </label>
        <ol v-if="files.length">
          <li v-for="(file, index) in files" :key="index">{{ file.name }}</li>
        </ol>
        <label>Watermark on all pages
          <input v-model="watermark" maxlength="60" placeholder="Optional, e.g. Draft" />
        </label>
        <label><input type="checkbox" v-model="numbers" /> Number all pages</label>
        <small>Use ranges like 3, 1-2. Local notes and highlights are excluded. Forms, signatures and bookmarks may be lost.</small>
        <button class="export" type="submit">{{ busy ? 'Preparing…' : 'Export new PDF' }}</button>
      </fieldset>
      <div role="status">{{ message }}</div>
    </form>
  </details>
</template>

<style scoped>
.organizer { padding: 10px; max-height: 65%; overflow: auto; font-size: 12px; color: var(--text); border-bottom: 1px solid var(--line); overflow-wrap: anywhere; }
summary { cursor: pointer; font-weight: 600; color: var(--accent-2); }
fieldset { display: grid; gap: 9px; min-width: 0; margin: 10px 0 0; padding: 0; border: none; grid-template-columns: minmax(0, 1fr); }
input, select, button { box-sizing: border-box; padding: 5px; border: 1px solid var(--line); border-radius: 6px; font: inherit; color: inherit; background: transparent; }
input, select { display: block; width: 100%; margin-top: 4px; }
option { color: black; background: white; }
.presets { display: flex; flex-wrap: wrap; gap: 3px; }
button { cursor: pointer; }
button:hover { border-color: var(--accent-2); }
.export { background: #3059be; color: white; padding: 8px; }
ol { margin: 0; padding-left: 20px; }
small { font-size: 11px; line-height: 1.45; }
input[type="checkbox"] { width:auto; display:inline; }
</style>
