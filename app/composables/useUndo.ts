import type { Ref } from 'vue'

/**
 * Undo / redo for an editable object (Ctrl+Z / Ctrl+Shift+Z).
 * Changes made close together (typing a sentence, dragging a resize handle)
 * are grouped into one step after `delay` ms of calm.
 */
export function useUndo<T>(state: Ref<T>, { delay = 600, limit = 200 } = {}) {
  const past: string[] = []
  const future: string[] = []
  let current = JSON.stringify(state.value)
  let timer: ReturnType<typeof setTimeout> | null = null
  const canUndo = ref(false)
  const canRedo = ref(false)
  const sync = () => {
    canUndo.value = past.length > 0 || pending()
    canRedo.value = future.length > 0
  }
  const pending = () => timer !== null && JSON.stringify(state.value) !== current

  function commit() {
    if (timer) clearTimeout(timer)
    timer = null
    const now = JSON.stringify(state.value)
    if (now === current) return sync()
    past.push(current)
    if (past.length > limit) past.shift()
    current = now
    future.length = 0
    sync()
  }

  // Values applied by undo/redo equal `current`, so the commit they trigger is a no-op.
  watch(state, () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(commit, delay)
    canUndo.value = true
  }, { deep: true })

  function apply(json: string) {
    current = json
    state.value = JSON.parse(json)
    sync()
  }
  function undo() {
    commit()
    const prev = past.pop()
    if (prev === undefined) return false
    future.push(current)
    apply(prev)
    return true
  }
  function redo() {
    commit()
    const next = future.pop()
    if (next === undefined) return false
    past.push(current)
    apply(next)
    return true
  }
  /** The state was replaced from outside (e.g. the server's copy after saving): don't record it as a step. */
  function rebase() {
    if (timer) clearTimeout(timer)
    timer = null
    current = JSON.stringify(state.value)
    sync()
  }
  onBeforeUnmount(() => timer && clearTimeout(timer))
  return { undo, redo, rebase, canUndo, canRedo }
}
