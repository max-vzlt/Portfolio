import type { Category, MediaMap, Project } from '#shared/types'

/**
 * Live preview of a trace: the editor broadcasts its draft (even unsaved) to every
 * preview tab of the same browser, which re-renders it without reloading.
 * Uses BroadcastChannel, so it only works between tabs of the same site.
 */
const CHANNEL = 'mv-trace-preview'

export interface DraftMessage {
  type: 'draft'
  project: Project
  media: MediaMap
  categories: Category[]
  dirty: boolean
}
type Message = DraftMessage | { type: 'hello'; id: string } | { type: 'closed'; id: string }

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v))

/** Editor side: sends the draft on every change, and when a preview tab opens. */
export function useLivePreviewSender(source: () => Omit<DraftMessage, 'type'>) {
  if (import.meta.server || typeof BroadcastChannel === 'undefined') return
  const channel = new BroadcastChannel(CHANNEL)
  let timer: ReturnType<typeof setTimeout> | null = null
  const send = () => {
    timer = null
    try {
      channel.postMessage({ type: 'draft', ...plain(source()) } satisfies DraftMessage)
    } catch {
      /* channel closed */
    }
  }
  channel.onmessage = (e: MessageEvent<Message>) => {
    if (e.data?.type === 'hello' && e.data.id === source().project.id) send()
  }
  watch(source, () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(send, 120)
  }, { deep: true })
  onBeforeUnmount(() => {
    if (timer) clearTimeout(timer)
    try {
      channel.postMessage({ type: 'closed', id: source().project.id })
    } catch {
      /* ignore */
    }
    channel.close()
  })
}

/** Preview side: calls `onDraft` each time the editor of this trace changes it. */
export function useLivePreviewReceiver(id: () => string | undefined, onDraft: (msg: DraftMessage) => void, onClosed?: () => void) {
  if (import.meta.server) return
  onMounted(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const channel = new BroadcastChannel(CHANNEL)
    channel.onmessage = (e: MessageEvent<Message>) => {
      const msg = e.data
      if (msg?.type === 'draft' && msg.project?.id === id()) onDraft(msg)
      if (msg?.type === 'closed' && msg.id === id()) onClosed?.()
    }
    const current = id()
    if (current) channel.postMessage({ type: 'hello', id: current })
    onBeforeUnmount(() => channel.close())
  })
}
