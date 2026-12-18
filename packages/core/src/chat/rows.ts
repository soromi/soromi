//Types
import type { ChatEvent, ChatFile } from '@soromi/protocol'
import type { ToolItem, ToolResult } from './tools'

// Consecutive tool calls at or above this count collapse into one expandable group; fewer render
// inline so a quick 1-2 step read still shows at a glance.
const GROUP_MIN = 3

/** One rendered line of the conversation: a text bubble, a single tool card, or a folded tool group. */
export type ChatRow =
  | { key: string; kind: 'user'; text: string; files: ChatFile[] }
  | { key: string; kind: 'assistant' | 'thinking' | 'notice' | 'error'; text: string }
  | { key: string; kind: 'tool'; tool: ToolItem }
  | { key: string; kind: 'tool-group'; tools: ToolItem[] }

// Stable, position-independent row keys: keyed by the event object's identity (the store reuses event
// object references across both append and "load earlier" prepend), so prepending older messages
// doesn't shift array indices and remount — and re-highlight — the entire list.
let keySeq = 0
const rowKeys = new WeakMap<object, string>()
function rowKey(event: ChatEvent): string {
  let key = rowKeys.get(event)
  if (!key) {
    key = `r${keySeq++}`
    rowKeys.set(event, key)
  }
  return key
}

// Rows are remembered by the events they were built from, so a list built again after one more
// event arrives hands back the very same row objects for everything that did not change — which is
// what lets a memoized row skip its render. An event's own row is kept against the event; a tool's
// is kept against its call and built again only when its result arrives; a group's is kept against
// its first tool and built again when the run it folds changes.
type TextRow = Exclude<ChatRow, { kind: 'tool' | 'tool-group' }>
const textRows = new WeakMap<object, TextRow>()
const results = new WeakMap<object, ToolResult>()
const toolItems = new WeakMap<object, ToolItem>()
const toolRows = new WeakMap<ToolItem, ChatRow>()
const groupRows = new WeakMap<ToolItem, Extract<ChatRow, { kind: 'tool-group' }>>()

function resultOf(event: Extract<ChatEvent, { kind: 'tool-result' }>): ToolResult {
  let result = results.get(event)
  if (!result) {
    result = { ok: event.ok, text: event.text, files: event.files }
    results.set(event, result)
  }
  return result
}

function toolOf(event: Extract<ChatEvent, { kind: 'tool' }>, result?: ToolResult): ToolItem {
  let item = toolItems.get(event)
  if (!item || item.result !== result) {
    item = {
      name: event.name,
      kind: event.toolKind,
      path: event.path,
      body: event.body,
      result,
    }
    toolItems.set(event, item)
  }
  return item
}

/**
 * Builds render rows: tool results fold into their call (matched by id); a run of consecutive tool
 * calls collapses into one `tool-group` (expandable) once it reaches `GROUP_MIN`, so a long read/grep
 * burst stays tidy; shorter runs and everything else map straight through. A row whose events are
 * the ones it was last built from is the same object as last time.
 */
export function buildRows(events: ChatEvent[]): ChatRow[] {
  const resultById = new Map<string, ToolResult>()
  for (const event of events) {
    if (event.kind === 'tool-result') resultById.set(event.id, resultOf(event))
  }

  const rows: ChatRow[] = []
  let run: { key: string; tool: ToolItem }[] = []

  // Flush the buffered run of tool calls: a group when long enough, else inline rows.
  const flush = () => {
    if (run.length >= GROUP_MIN) {
      const first = run[0].tool
      let group = groupRows.get(first)
      if (
        !group ||
        group.tools.length !== run.length ||
        group.tools.some((tool, index) => tool !== run[index].tool)
      ) {
        group = { key: `g${run[0].key}`, kind: 'tool-group', tools: run.map((r) => r.tool) }
        groupRows.set(first, group)
      }
      rows.push(group)
    } else {
      for (const r of run) {
        let row = toolRows.get(r.tool)
        if (!row) {
          row = { key: r.key, kind: 'tool', tool: r.tool }
          toolRows.set(r.tool, row)
        }
        rows.push(row)
      }
    }
    run = []
  }

  for (const event of events) {
    if (event.kind === 'tool-result') continue // folded into its tool card
    if (event.kind === 'tool') {
      run.push({ key: rowKey(event), tool: toolOf(event, resultById.get(event.id)) })
      continue
    }
    flush()
    let row = textRows.get(event)
    if (!row) {
      const key = rowKey(event)
      row =
        event.kind === 'user'
          ? { key, kind: 'user', text: event.text, files: event.files ?? [] }
          : { key, kind: event.kind, text: event.text }
      textRows.set(event, row)
    }
    rows.push(row)
  }
  flush()
  return rows
}
