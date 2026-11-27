<script setup lang="ts">
import { X, ArrowLeft, ArrowRight } from 'lucide-vue-next'
import type { LightboxItem } from '~/composables/useLightbox'

const { items, index, dir, close, move } = useLightbox()
const { lock } = useSmoothScroll()
const { t, tr } = useI18n()
const current = computed(() => (index.value >= 0 ? items.value[index.value] : null))

const root = ref<HTMLElement | null>(null)
const closeBtn = ref<HTMLButtonElement | null>(null)

function onKey(e: KeyboardEvent) {
  if (!current.value) return
  if (e.key === 'Escape') close()
  if (e.key === 'ArrowRight') move(1)
  if (e.key === 'ArrowLeft') move(-1)
  if (e.key === 'Tab') trapTab(e)
}

/* ---------------------------------------------------------- keyboard focus
   Focus moves into the viewer when it opens, Tab cycles inside it, and goes
   back to the thumbnail (or whatever opened it) when it closes. */
let opener: HTMLElement | null = null
function trapTab(e: KeyboardEvent) {
  const el = root.value
  if (!el) return
  const list = [...el.querySelectorAll<HTMLElement>('button, [href], video[controls], [tabindex]:not([tabindex="-1"])')].filter((x) => !x.hasAttribute('disabled') && x.offsetParent !== null)
  if (!list.length) return
  const first = list[0]!
  const lastEl = list[list.length - 1]!
  const active = document.activeElement as HTMLElement | null
  if (e.shiftKey && (active === first || !el.contains(active))) {
    e.preventDefault()
    lastEl.focus()
  } else if (!e.shiftKey && (active === lastEl || !el.contains(active))) {
    e.preventDefault()
    first.focus()
  }
}
function restoreFocus() {
  const src = sourceEl(last)
  const target = (src?.matches('button') ? src : src?.querySelector<HTMLElement>('.vid-zoom, button')) || opener
  if (target && document.contains(target)) target.focus({ preventScroll: true })
  opener = null
}

/* ------------------------------------------------------------- touch
   On a phone: swipe left / right to change, swipe down to close. The media
   follows the finger (the `translate` property, which adds to the change
   and close animations that drive `transform`). */
const drag = { on: false, id: -1, x0: 0, y0: 0, t0: 0, dx: 0, dy: 0, axis: '' as '' | 'x' | 'y', moved: false }
const liveMedia = () => root.value?.querySelector<HTMLElement>('.lb-media:not([class*="-leave-"])') || null
function onDown(e: PointerEvent) {
  if (e.pointerType === 'mouse' || !current.value || (e.target as HTMLElement).closest('video, button')) return
  Object.assign(drag, { on: true, id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), dx: 0, dy: 0, axis: '', moved: false })
  try {
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  } catch {}
}
function onMove(e: PointerEvent) {
  if (!drag.on || e.pointerId !== drag.id) return
  const dx = e.clientX - drag.x0
  const dy = e.clientY - drag.y0
  if (!drag.axis && Math.hypot(dx, dy) > 10) drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
  if (!drag.axis) return
  drag.moved = true
  const m = liveMedia()
  if (drag.axis === 'x') {
    drag.dx = items.value.length > 1 ? dx : dx * 0.25
    if (m) m.style.translate = `${drag.dx}px 0px`
  } else {
    drag.dy = dy > 0 ? dy : dy * 0.2
    if (m) m.style.translate = `0px ${drag.dy}px`
    const k = Math.max(0, Math.min(1, drag.dy / 420))
    if (root.value) root.value.style.setProperty('--lb-fade', String(1 - k * 0.75))
  }
}
function settle(m: HTMLElement | null) {
  if (m) {
    m.style.transition = 'translate 0.4s cubic-bezier(0.22, 1, 0.36, 1)'
    m.style.translate = '0px 0px'
    setTimeout(() => (m.style.transition = ''), 420)
  }
  root.value?.style.removeProperty('--lb-fade')
}
function onUp(e: PointerEvent) {
  if (!drag.on || e.pointerId !== drag.id) return
  drag.on = false
  const dt = Math.max(1, performance.now() - drag.t0)
  const m = liveMedia()
  if (drag.axis === 'x' && items.value.length > 1 && (Math.abs(drag.dx) > 70 || Math.abs(drag.dx) / dt > 0.45)) {
    // the leaving media keeps its offset, the change animation carries on from there
    move(drag.dx < 0 ? 1 : -1)
  } else if (drag.axis === 'y' && (drag.dy > 110 || drag.dy / dt > 0.55)) {
    close()
  } else settle(m)
  setTimeout(() => (drag.moved = false), 0)
}
function onBackdrop() {
  if (!drag.moved) close()
}

/* ---------------------------------------------- preload the neighbours */
function preload(i: number) {
  const it = items.value[(i + items.value.length) % items.value.length]
  if (!it) return
  if (it.media.kind === 'image') {
    const im = new Image()
    im.decoding = 'async'
    if (it.media.srcset) {
      im.sizes = '100vw'
      im.srcset = it.media.srcset
    }
    im.src = it.media.url
  } else if (it.media.poster) new Image().src = it.media.poster
}

/* ---------------------------------------------------------------- sizing
   The media box is computed from its aspect ratio (container query units),
   so it is known before the file has loaded: the open / close morph can
   start at once. Videos have no stored size: taken from the page's player. */
const aspects = reactive<Record<string, number>>({})
const thumbs = reactive<Record<string, string>>({})
const sourceEl = (it: LightboxItem | null) =>
  it?.source ? document.querySelector<HTMLElement>(`[data-lb-src="${CSS.escape(it.source)}"]`) : null
function remember(it: LightboxItem) {
  const el = sourceEl(it)
  if (!el) return
  if (it.media.kind === 'video') {
    const v = el.querySelector('video')
    if (v?.videoWidth && !aspects[it.media.id]) aspects[it.media.id] = v.videoWidth / v.videoHeight
  } else if (!thumbs[it.media.id]) {
    // low-res placeholder while the large file loads
    const img = el.querySelector('img')
    if (img?.currentSrc) thumbs[it.media.id] = img.currentSrc
  }
}
function mediaStyle(it: LightboxItem) {
  const m = it.media
  const ar = m.width && m.height ? m.width / m.height : aspects[m.id] || 16 / 9
  return {
    '--ar': ar.toFixed(4),
    ...(m.kind === 'image' && m.width ? { '--nw': `${m.width}px` } : {}),
    ...(thumbs[m.id] ? { backgroundImage: `url("${thumbs[m.id]}")` } : {}),
  }
}
function onMeta(e: Event, it: LightboxItem) {
  const v = e.target as HTMLVideoElement
  if (v.videoWidth) aspects[it.media.id] = v.videoWidth / v.videoHeight
}

let last: LightboxItem | null = null
watch(current, (v, old) => {
  if (v) {
    last = v
    remember(v)
  }
  if (v && !old && import.meta.client) opener = document.activeElement as HTMLElement | null
  if (!!v !== !!old) lock(!!v)
}, { immediate: true, flush: 'pre' })
watch(index, (i) => {
  if (i < 0 || items.value.length < 2 || import.meta.server) return
  preload(i + 1)
  preload(i - 1)
})
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  if (current.value) lock(false)
})
const route = useRoute()
watch(() => route.fullPath, close)

/* ------------------------------------------------------- open / close
   The viewer grows out of the thumbnail that was clicked: the blue backdrop
   opens from its frame while the media flies from it to its place (and the
   colours come back). Closing sends everything back into the thumbnail of
   the media being shown, or simply fades if it is off screen. */
const OPEN_MS = 720
const CLOSE_MS = 560
const EASE = 'cubic-bezier(0.7, 0, 0.2, 1)'
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const onScreen = (r: DOMRect) => r.width > 8 && r.height > 8 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth
const frameOf = (r: DOMRect) =>
  `inset(${r.top}px ${window.innerWidth - r.right}px ${window.innerHeight - r.bottom}px ${r.left}px round 3px)`

function morphFrames(media: HTMLElement, r: DOMRect, duo: boolean) {
  const f = media.getBoundingClientRect()
  if (!f.width || !f.height) return null
  const s = Math.max(r.width / f.width, r.height / f.height)
  const dx = r.left + r.width / 2 - (f.left + f.width / 2)
  const dy = r.top + r.height / 2 - (f.top + f.height / 2)
  const iy = Math.max(0, (f.height - r.height / s) / 2)
  const ix = Math.max(0, (f.width - r.width / s) / 2)
  const thumb = { transform: `translate(${dx}px, ${dy}px) scale(${s})`, clipPath: `inset(${iy}px ${ix}px round ${3 / s}px)`, filter: `grayscale(${duo ? 1 : 0})` }
  const shown = { transform: 'translate(0px, 0px) scale(1)', clipPath: 'inset(-140px -140px round 3px)', filter: 'grayscale(0)' }
  return { thumb, shown }
}

function animateBox(el: HTMLElement, opening: boolean, done: () => void) {
  const it = opening ? current.value : last
  const media = el.querySelector<HTMLElement>('.lb-media')
  const bar = el.querySelector<HTMLElement>('.lb-bar')
  const src = sourceEl(it)?.getBoundingClientRect()
  const ms = opening ? OPEN_MS : CLOSE_MS
  const anims: Animation[] = []
  const fill: FillMode = opening ? 'none' : 'forwards'

  if (reduced()) {
    anims.push(el.animate({ opacity: opening ? [0, 1] : [1, 0] }, { duration: 200, fill }))
  } else if (src && onScreen(src) && media) {
    const fr = morphFrames(media, src, !!it && it.effect !== 'none')
    const box = [frameOf(src), 'inset(0px 0px 0px 0px round 0px)']
    anims.push(el.animate({ clipPath: opening ? box : [...box].reverse() }, { duration: ms, easing: EASE, fill }))
    // closing: the colours fade out at the end so it melts into the blue thumbnail
    if (fr) anims.push(media.animate(opening ? [fr.thumb, fr.shown] : [fr.shown, { opacity: 1, offset: 0.62 }, { ...fr.thumb, opacity: 0 }], { duration: ms, easing: EASE, fill }))
  } else {
    // nothing to grow from: fade with a small zoom
    anims.push(el.animate({ opacity: opening ? [0, 1] : [1, 0] }, { duration: opening ? 420 : 320, easing: 'ease', fill }))
    if (media) anims.push(media.animate({ transform: opening ? ['scale(0.94)', 'scale(1)'] : ['scale(1)', 'scale(0.96)'] }, { duration: opening ? 620 : 320, easing: EASE, fill }))
  }
  // controls come in once the media has landed, and leave first
  if (bar) {
    anims.push(opening
      ? bar.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: ms * 0.55, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' })
      : bar.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(10px)' }], { duration: 180, easing: 'ease', fill: 'forwards' }))
  }
  Promise.all(anims.map((a) => a.finished)).then(done, done)
}
const onEnter = (el: Element, done: () => void) => {
  closeBtn.value?.focus({ preventScroll: true })
  animateBox(el as HTMLElement, true, done)
}
const onLeave = (el: Element, done: () => void) =>
  animateBox(el as HTMLElement, false, () => {
    done()
    restoreFocus()
  })
</script>

<template>
  <Transition :css="false" @enter="onEnter" @leave="onLeave">
    <div v-if="current" ref="root" class="lightbox tone-blue" role="dialog" aria-modal="true" :aria-label="t('media.viewer')" data-lenis-prevent @click.self="onBackdrop">
      <!-- halftone gradient behind the media -->
      <div class="lb-ambient" aria-hidden="true"><SiteHalftone /></div>
      <div class="lb-frame" @click.self="onBackdrop" @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp">
        <Transition :name="dir > 0 ? 'lb-next' : 'lb-prev'">
        <video
          v-if="current.media.kind === 'video'"
          :key="current.media.id"
          class="lb-media"
          :style="mediaStyle(current)"
          :src="current.media.url"
          controls
          autoplay
          playsinline
          :aria-label="current.caption || ''"
          @loadedmetadata="onMeta($event, current)"
        />
        <img
          v-else
          :key="current.media.id"
          class="lb-media"
          :style="mediaStyle(current)"
          :src="current.media.url"
          :srcset="current.media.srcset"
          sizes="100vw"
          :width="current.media.width"
          :height="current.media.height"
          :alt="tr(current.media.alt) || current.caption || ''"
          decoding="async"
          draggable="false"
        >
        </Transition>
      </div>
      <div class="lb-bar">
        <p class="label lb-count" aria-live="polite">
          <Transition :name="dir > 0 ? 'lb-num-next' : 'lb-num-prev'" mode="out-in"><span :key="index" class="lb-num">{{ String(index + 1).padStart(2, '0') }}</span></Transition>
          / {{ String(items.length).padStart(2, '0') }}<span v-if="current.caption"> — {{ current.caption }}</span>
        </p>
        <div class="lb-actions">
          <button v-if="items.length > 1" type="button" class="btn btn-ghost" :aria-label="t('project.prev')" @click="move(-1)"><ArrowLeft /></button>
          <button v-if="items.length > 1" type="button" class="btn btn-ghost" :aria-label="t('project.next')" @click="move(1)"><ArrowRight /></button>
          <button ref="closeBtn" type="button" class="btn btn-solid" @click="close"><X /> {{ t('media.close') }}</button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style>
.lightbox {
  --lb-bg: var(--blue);
  position: fixed;
  inset: 0;
  z-index: 100;
  display: grid;
  grid-template-rows: 1fr auto;
  padding: clamp(12px, 3vw, 40px);
  gap: 16px;
  background: var(--lb-bg);
  isolation: isolate;
}
.lb-ambient { position: absolute; inset: 0; z-index: -1; overflow: hidden; pointer-events: none; }
.lightbox.tone-blue { background: var(--lb-bg); }
.lb-frame { position: relative; min-height: 0; container-type: size; touch-action: pinch-zoom; }
/* swipe down to close: the backdrop lets the page show through */
.lightbox { background: color-mix(in srgb, var(--lb-bg) calc(var(--lb-fade, 1) * 100%), transparent) !important; }
.lightbox .lb-ambient, .lightbox .lb-bar { opacity: var(--lb-fade, 1); }
/* contain box from the aspect ratio (never larger than the original image) */
.lb-media {
  --w: min(100cqw, 100cqh * var(--ar, 1.5), var(--nw, 100cqw));
  position: absolute;
  inset: 0;
  margin: auto;
  width: var(--w);
  height: calc(var(--w) / var(--ar, 1.5));
  max-width: none;
  object-fit: contain;
  background: center / 100% 100% no-repeat;
  border-radius: 3px;
  box-shadow: 0 40px 90px -30px rgba(9, 11, 208, 0.85), 0 0 0 1px color-mix(in srgb, var(--paper) 18%, transparent);
}
video.lb-media { background: var(--blue-deep); }
.lb-bar { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.lb-actions { display: flex; gap: 8px; }

/* change of media: a wipe. The new one slides in and is uncovered from the side
   it comes from; the previous one drifts away the other way, shrinks and fades. */
.lb-next-enter-active, .lb-prev-enter-active {
  z-index: 1;
  transition: clip-path 0.8s cubic-bezier(0.77, 0, 0.18, 1), transform 0.9s cubic-bezier(0.22, 1, 0.36, 1);
}
/* the previous one stays crisp while it is being covered, then fades out */
.lb-next-leave-active, .lb-prev-leave-active {
  transition: transform 0.8s cubic-bezier(0.77, 0, 0.18, 1), opacity 0.4s ease 0.35s;
}
/* negative insets keep the shadow visible at the end of the wipe */
.lb-next-enter-from { clip-path: inset(-120px -120px -120px 100%); transform: translate3d(10%, 0, 0); }
.lb-prev-enter-from { clip-path: inset(-120px 100% -120px -120px); transform: translate3d(-10%, 0, 0); }
.lb-next-enter-to, .lb-prev-enter-to { clip-path: inset(-120px -120px -120px -120px); }
.lb-next-leave-to { transform: translate3d(-14%, 0, 0) scale(0.92); opacity: 0; }
.lb-prev-leave-to { transform: translate3d(14%, 0, 0) scale(0.92); opacity: 0; }
.lb-count { display: inline-flex; align-items: baseline; gap: 0.5ch; }
.lb-num { display: inline-block; }
.lb-num-next-enter-active, .lb-num-next-leave-active, .lb-num-prev-enter-active, .lb-num-prev-leave-active { transition: transform 0.25s var(--ease), opacity 0.25s; }
.lb-num-next-enter-from, .lb-num-prev-leave-to { transform: translateY(70%); opacity: 0; }
.lb-num-next-leave-to, .lb-num-prev-enter-from { transform: translateY(-70%); opacity: 0; }

/* readable over the dots */
.lightbox .lb-actions .btn-ghost { --btn-bg: var(--blue); border-color: color-mix(in srgb, var(--paper) 55%, transparent); }
.lightbox .lb-actions .btn-ghost:hover { --btn-bg: var(--blue-deep); border-color: var(--paper); }
.lightbox .lb-count { padding: 7px 10px 6px; background: var(--blue); border-radius: 3px; box-shadow: 0 0 0 1px color-mix(in srgb, var(--paper) 25%, transparent); }
</style>
