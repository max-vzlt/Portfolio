<script setup lang="ts">
import Sortable from 'sortablejs'
import { Heading, Type, Image as ImageIcon, Video, Link2, Quote, Minus, Upload, Plus, FolderOpen } from 'lucide-vue-next'
import type { Block, BlockType } from '#shared/types'

/** The 3-column editor of a project's content: drag to reorder, resize, drop files. */
const blocks = defineModel<Block[]>({ required: true })
const grid = ref<HTMLElement | null>(null)
const map = useMediaMap()
const { upload, items } = useUpload()

provide('grid-metrics', () => {
  const el = grid.value!
  const cs = getComputedStyle(el)
  const gap = parseFloat(cs.columnGap) || 12
  const cols = cs.gridTemplateColumns.split(' ').filter(Boolean).length || 3
  const colW = (el.clientWidth - gap * (cols - 1)) / cols
  const rowH = parseFloat(cs.getPropertyValue('--bc-row')) || 96
  return { colW, rowH, gap, cols }
})

let sortable: Sortable | null = null
onMounted(() => {
  if (!grid.value) return
  sortable = Sortable.create(grid.value, {
    handle: '.bk-handle',
    animation: 220,
    easing: 'cubic-bezier(0.2, 0.7, 0.1, 1)',
    forceFallback: true,
    fallbackOnBody: true,
    fallbackTolerance: 3,
    draggable: '.bk',
    ghostClass: 'bk-ghost',
    chosenClass: 'bk-chosen',
    dragClass: 'bk-drag',
    scroll: true,
    scrollSensitivity: 90,
    onEnd(evt) {
      const { oldIndex, oldDraggableIndex: from_, newDraggableIndex: to, item, from } = evt
      if (oldIndex == null || from_ == null || to == null || from_ === to) return
      // Put the DOM back where Vue expects it, then move the data.
      from.removeChild(item)
      from.insertBefore(item, from.children[oldIndex] ?? null)
      const arr = [...blocks.value]
      const [moved] = arr.splice(from_, 1)
      arr.splice(to, 0, moved!)
      blocks.value = arr
    },
  })
})
onBeforeUnmount(() => sortable?.destroy())

const uid = () => `b_${Math.random().toString(36).slice(2, 10)}`
const empty = () => ({ fr: '', en: '' })
function make(type: BlockType, extra: Partial<Block> = {}): Block {
  const base: Record<BlockType, Partial<Block>> = {
    heading: { col: 3, row: 1, text: empty(), level: 2 },
    text: { col: 2, row: 1, text: empty(), variant: 'body' },
    image: { col: 1, row: 1, mediaId: null, effect: 'duotone', fit: 'cover', caption: empty() },
    video: { col: 2, row: 2, mediaId: null, effect: 'none', fit: 'cover', caption: empty(), autoplay: false },
    link: { col: 1, row: 1, url: '', text: empty() },
    quote: { col: 2, row: 1, text: empty() },
    divider: { col: 3, row: 1 },
  }
  return { id: uid(), type, visible: true, ...(base[type] as any), ...extra }
}
/** Inserts blocks at a position (end by default) and brings the first one into view. */
function insertAt(index: number | null, added: Block[]) {
  if (!added.length) return
  const arr = [...blocks.value]
  const at = index == null ? arr.length : Math.max(0, Math.min(arr.length, index))
  arr.splice(at, 0, ...added)
  blocks.value = arr
  nextTick(() => {
    const el = grid.value?.querySelector<HTMLElement>(`[data-id="${added[0]!.id}"]`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el?.classList.add('is-new')
    setTimeout(() => el?.classList.remove('is-new'), 1200)
  })
}
function add(type: BlockType, index: number | null = null) {
  insertAt(index, [make(type)])
}
function remove(i: number) {
  const b = blocks.value[i]
  const hasContent = b && (b.text?.fr || b.text?.en || b.mediaId)
  if (hasContent && !window.confirm('Supprimer ce bloc ?')) return
  blocks.value = blocks.value.filter((_, k) => k !== i)
}
function duplicate(i: number) {
  const arr = [...blocks.value]
  arr.splice(i + 1, 0, { ...structuredClone(toRaw(arr[i]!)), id: uid() })
  blocks.value = arr
}

async function onFiles(files: File[], index: number | null = dropIndex()) {
  clearDrop()
  const res = await upload(files)
  const added = res.map((m) => {
    map[m.id] = m
    return m.kind === 'video' ? make('video', { mediaId: m.id, effect: 'duotone', autoplay: true }) : make('image', { mediaId: m.id })
  })
  insertAt(index, added)
}

/* ---------- drop files between blocks: the mark shows where they will go */
const drop = ref<{ id: string; side: 'before' | 'after' } | null>(null)
function onDragOver(e: DragEvent) {
  if (!e.dataTransfer || !Array.from(e.dataTransfer.types).includes('Files')) return
  const t = e.target as HTMLElement
  if (t.closest('.bk-media')) return (drop.value = null) // dropping on a media replaces it
  const card = t.closest<HTMLElement>('.bk')
  if (!card?.dataset.id) return
  const r = card.getBoundingClientRect()
  drop.value = { id: card.dataset.id, side: e.clientX < r.left + r.width / 2 ? 'before' : 'after' }
}
function dropIndex(): number | null {
  if (!drop.value) return null
  const i = blocks.value.findIndex((b) => b.id === drop.value!.id)
  return i < 0 ? null : i + (drop.value.side === 'after' ? 1 : 0)
}
function clearDrop() {
  drop.value = null
}

/* ---------- "+" between blocks: small menu of block types */
const menu = reactive({ open: false, index: 0, x: 0, y: 0 })
const fileInput = ref<HTMLInputElement | null>(null)
let fileIndex: number | null = null
function openMenu(index: number, e: MouseEvent) {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  menu.index = index
  // page coordinates: the menu scrolls with the blocks
  menu.x = Math.min(window.innerWidth - 232, Math.max(8, r.left + r.width / 2 - 112)) + window.scrollX
  menu.y = (r.bottom + 6 + 300 > window.innerHeight ? Math.max(8, r.top - 306) : r.bottom + 6) + window.scrollY
  menu.open = true
}
function pickFiles(index: number | null) {
  fileIndex = index
  menu.open = false
  fileInput.value?.click()
}
function picked(e: Event) {
  const el = e.target as HTMLInputElement
  if (el.files?.length) onFiles(Array.from(el.files), fileIndex)
  el.value = ''
}
function choose(type: BlockType) {
  menu.open = false
  add(type, menu.index)
}
const closeMenu = (e: Event) => {
  if (!menu.open) return
  if (e.type === 'keydown' && (e as KeyboardEvent).key !== 'Escape') return
  if (e.type === 'pointerdown' && (e.target as HTMLElement).closest('.bc-menu, .bk-insert')) return
  menu.open = false
}
onMounted(() => {
  window.addEventListener('pointerdown', closeMenu, true)
  window.addEventListener('keydown', closeMenu)
})
onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', closeMenu, true)
  window.removeEventListener('keydown', closeMenu)
})

const tools: { type: BlockType; label: string; icon: any }[] = [
  { type: 'heading', label: 'Titre', icon: Heading },
  { type: 'text', label: 'Texte', icon: Type },
  { type: 'image', label: 'Image', icon: ImageIcon },
  { type: 'video', label: 'Vidéo', icon: Video },
  { type: 'link', label: 'Lien', icon: Link2 },
  { type: 'quote', label: 'Citation', icon: Quote },
  { type: 'divider', label: 'Séparateur', icon: Minus },
]
</script>

<template>
  <div class="bc">
    <!-- stays on screen while scrolling through the blocks -->
    <div class="bc-tools">
      <span class="a-label" title="Ajouter un bloc à la fin de la trace"><Plus /> À la fin</span>
      <button v-for="t in tools" :key="t.type" type="button" class="a-btn is-sm" @click="add(t.type)">
        <component :is="t.icon" /> {{ t.label }}
      </button>
      <button type="button" class="a-btn is-sm is-ghost" title="Images ou vidéos depuis l'ordinateur" @click="pickFiles(null)"><FolderOpen /> Fichiers</button>
    </div>

    <AdminDropzone class="bc-drop" accept="image/*,video/*" :clickable="false" @files="onFiles($event)">
      <template #default="{ over }">
        <div ref="grid" class="bc-grid" @dragover="onDragOver">
          <AdminBlockCard
            v-for="(b, i) in blocks"
            :key="b.id"
            v-model="blocks[i]!"
            :class="{ 'drop-before': drop?.id === b.id && drop.side === 'before', 'drop-after': drop?.id === b.id && drop.side === 'after' }"
            @remove="remove(i)"
            @duplicate="duplicate(i)"
            @insert="openMenu(i, $event)"
          />
          <!-- last cell: add a block right here -->
          <div class="bc-end">
            <p class="a-label"><Plus /> Ajouter un bloc</p>
            <div class="bc-end-tools">
              <button v-for="t in tools" :key="t.type" type="button" class="bc-end-btn" @click="add(t.type)">
                <component :is="t.icon" /><span>{{ t.label }}</span>
              </button>
              <button type="button" class="bc-end-btn" @click="pickFiles(null)"><FolderOpen /><span>Fichiers</span></button>
            </div>
          </div>
        </div>
        <div v-if="items.length" class="bc-uploads">
          <div v-for="u in items" :key="u.key" class="bc-upload">
            <span>{{ u.name }}</span>
            <i :style="{ width: `${Math.round(u.progress * 100)}%` }" />
          </div>
        </div>
        <div class="bc-hint a-hint"><Upload /> Glisse des images ou vidéos entre deux blocs pour les placer là · « + » sur le bord d'un bloc pour insérer avant lui · poignée ⠿ pour déplacer · coin ↘ pour redimensionner</div>
        <Transition name="fade">
          <div v-if="over && !drop" class="bc-over"><Upload /> Dépose pour ajouter des blocs à la fin</div>
        </Transition>
      </template>
    </AdminDropzone>

    <input ref="fileInput" type="file" accept="image/*,video/*" multiple hidden @change="picked">

    <!-- menu of the "+" between blocks -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="menu.open" class="bc-menu" :style="{ left: `${menu.x}px`, top: `${menu.y}px` }" role="menu">
          <p class="a-label">Insérer ici</p>
          <button v-for="t in tools" :key="t.type" type="button" class="bc-menu-item" role="menuitem" @click="choose(t.type)">
            <component :is="t.icon" /> {{ t.label }}
          </button>
          <button type="button" class="bc-menu-item" role="menuitem" @click="pickFiles(menu.index)"><FolderOpen /> Fichiers depuis l'ordinateur…</button>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style>
.bc { display: grid; gap: 12px; }
.bc-tools {
  position: sticky; top: var(--ed-top-h, 60px); z-index: 20;
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
  margin: -6px -8px 0; padding: 8px;
  background: color-mix(in srgb, #fff 94%, transparent); backdrop-filter: blur(8px);
  border-radius: 4px; box-shadow: 0 1px 0 var(--line);
}
.bc-tools .a-label { margin-right: 4px; display: inline-flex; gap: 4px; }
.bc-tools .a-label svg { width: 12px; height: 12px; }
.bc-drop { position: relative; display: grid; gap: 10px; padding: 12px; border: 1.5px dashed transparent; border-radius: 6px; background: color-mix(in srgb, var(--blue) 4%, var(--paper)); }
.bc-drop.is-over { border-color: var(--blue); }
.bc-grid {
  --bc-row: 96px;
  --bc-gap: 12px;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-auto-rows: auto;
  grid-auto-flow: row;
  gap: var(--bc-gap);
}
.bc-end {
  display: grid; align-content: center; gap: 10px; min-height: 140px; padding: 14px;
  border: 1.5px dashed var(--line-strong); border-radius: 4px; background: color-mix(in srgb, #fff 60%, transparent);
}
.bc-end .a-label { display: inline-flex; align-items: center; gap: 4px; }
.bc-end .a-label svg { width: 12px; height: 12px; }
.bc-end-tools { display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: 6px; }
.bc-end-btn {
  display: grid; justify-items: center; gap: 4px; padding: 10px 4px 8px;
  border: 1px solid var(--line); border-radius: 4px; background: #fff; color: var(--fg);
  font-family: var(--font-mono); font-size: 10px; letter-spacing: .05em; text-transform: uppercase;
  transition: border-color .2s, background .2s, color .2s;
}
.bc-end-btn svg { width: 18px; height: 18px; stroke-width: 1.5; }
.bc-end-btn:hover { border-color: var(--blue); background: var(--blue); color: #fff; }
.bc-menu {
  position: absolute; z-index: 200; width: 224px; display: grid; gap: 2px; padding: 8px;
  background: #fff; border: 1px solid var(--line-strong); border-radius: 6px;
  box-shadow: 0 24px 50px -20px rgba(9, 11, 208, .45);
}
.bc-menu .a-label { padding: 2px 6px 6px; }
.bc-menu-item { display: flex; align-items: center; gap: 10px; padding: 8px; border: 0; border-radius: 4px; background: none; color: var(--fg); text-align: left; font-size: 13.5px; }
.bc-menu-item svg { width: 16px; height: 16px; flex: none; }
.bc-menu-item:hover, .bc-menu-item:focus-visible { background: color-mix(in srgb, var(--blue) 9%, transparent); color: var(--blue); }
/* where dropped files will go */
.bk.drop-before::before, .bk.drop-after::after {
  content: ''; position: absolute; top: 4px; bottom: 4px; width: 3px; border-radius: 3px; background: var(--blue); z-index: 4;
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--blue) 18%, transparent);
}
.bk.drop-before::before { left: calc(-1 * var(--bc-gap) / 2 - 1.5px); }
.bk.drop-after::after { right: calc(-1 * var(--bc-gap) / 2 - 1.5px); }
.bk.is-new { animation: bkNew 1.1s var(--ease); }
@keyframes bkNew { 0% { box-shadow: 0 0 0 3px var(--blue); } 100% { box-shadow: 0 0 0 0 transparent; } }
.bc-hint { display: flex; align-items: center; gap: 6px; }
.bc-hint svg { width: 14px; height: 14px; flex: none; }
.bc-over {
  position: absolute; inset: 0; z-index: 10;
  display: grid; place-content: center; justify-items: center; gap: 8px;
  background: color-mix(in srgb, var(--blue) 82%, transparent); color: #fff; border-radius: 6px;
  font-family: var(--font-display); font-size: 20px; letter-spacing: .04em; text-transform: uppercase;
  pointer-events: none;
}
.bc-over svg { width: 30px; height: 30px; }
.bc-uploads { display: grid; gap: 6px; }
.bc-upload { position: relative; padding: 6px 10px; background: #fff; border: 1px solid var(--line); border-radius: 3px; font-size: 12px; overflow: hidden; }
.bc-upload i { position: absolute; left: 0; bottom: 0; height: 2px; background: var(--blue); transition: width .2s; }
.bk-ghost { opacity: .35; border-style: dashed; border-color: var(--blue); }
.bk-drag { box-shadow: 0 30px 60px -25px rgba(9, 11, 208, .6); transform: rotate(1deg); }
@media (max-width: 760px) {
  .bc-grid { grid-template-columns: 1fr; }
  .bk.c-2, .bk.c-3 { grid-column: auto; }
  .bk { grid-row: auto !important; }
  .bc-tools { top: var(--ed-top-h, 96px); }
}
</style>
