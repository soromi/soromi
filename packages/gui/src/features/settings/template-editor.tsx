import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'

//Packages
import { REVIEW_TEMPLATE_VARS } from '@soromi/client'

//Types
import type { ReviewVar } from '@soromi/client'

/** What the page drives: putting a field in at the caret. */
export interface TemplateEditorHandle {
  insert: (key: ReviewVar['key']) => void
}

const LABEL: Record<string, string> = Object.fromEntries(
  REVIEW_TEMPLATE_VARS.map((field) => [field.key, field.label]),
)
const PLACEHOLDER = new RegExp(
  `\\{(${REVIEW_TEMPLATE_VARS.map((field) => field.key).join('|')})\\}`,
  'g',
)
/** A field as it sits in the text: a pill that is typed around, deleted whole, never edited. */
const CHIP_CLASS =
  'mx-px inline-block select-all rounded-[20px] bg-[color-mix(in_srgb,var(--soromi-accent)_16%,transparent)] px-2 align-baseline font-medium text-[12px] text-[var(--soromi-accent)] leading-[1.7]'

function chip(key: string): HTMLSpanElement {
  const span = document.createElement('span')
  span.dataset.var = key
  span.contentEditable = 'false'
  span.className = CHIP_CLASS
  span.textContent = LABEL[key] ?? key
  return span
}

/** Draws `value` into the box: its text, a pill per field, a line break per newline. */
function draw(root: HTMLElement, value: string) {
  root.replaceChildren()
  const lines = value.split('\n')
  lines.forEach((line, index) => {
    let last = 0
    for (const match of line.matchAll(PLACEHOLDER)) {
      const at = match.index ?? 0
      if (at > last) root.append(document.createTextNode(line.slice(last, at)))
      root.append(chip(match[1]))
      last = at + match[0].length
    }
    if (last < line.length) root.append(document.createTextNode(line.slice(last)))
    if (index < lines.length - 1) root.append(document.createElement('br'))
  })
  // A last line break keeps the end of the text reachable by the caret.
  root.append(document.createElement('br'))
}

/** Reads the box back as the template: text as typed, a pill as its `{field}`, a break as a
 * newline (the browser may wrap lines in divs when editing). */
function read(root: HTMLElement): string {
  let out = ''
  const walk = (node: Node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        out += (child.nodeValue ?? '').replace(/ /g, ' ')
        continue
      }
      if (!(child instanceof HTMLElement)) continue
      if (child.dataset.var) {
        out += `{${child.dataset.var}}`
      } else if (child.tagName === 'BR') {
        out += '\n'
      } else if (child.tagName === 'DIV' || child.tagName === 'P') {
        if (out && !out.endsWith('\n')) out += '\n'
        walk(child)
      } else {
        walk(child)
      }
    }
  }
  walk(root)
  return out.replace(/\n$/, '')
}

/**
 * The review message as it is written: free text with the pull request's fields as pills, which
 * move and delete as one and never get edited into something the template cannot fill. Enter
 * breaks a line; pasting brings plain text. What comes out is the template, fields as `{key}`.
 */
export const TemplateEditor = forwardRef<
  TemplateEditorHandle,
  { value: string; onChange: (value: string) => void; labelledBy: string }
>(function TemplateEditor({ value, onChange, labelledBy }, ref) {
  const root = useRef<HTMLDivElement>(null)
  // What the box shows, so a value that came from the box itself is not drawn again under the
  // caret; only a value from elsewhere (a reset, the saved one arriving) is.
  const shown = useRef<string | null>(null)

  useEffect(() => {
    const box = root.current
    if (!box || shown.current === value) return
    draw(box, value)
    shown.current = value
  }, [value])

  const emit = () => {
    const box = root.current
    if (!box) return
    const next = read(box)
    shown.current = next
    onChange(next)
  }

  useImperativeHandle(ref, () => ({
    insert: (key) => {
      const box = root.current
      if (!box) return
      const pill = chip(key)
      const space = document.createTextNode(' ')
      const selection = window.getSelection()
      const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null
      if (range && box.contains(range.startContainer)) {
        range.deleteContents()
        range.insertNode(pill)
        pill.after(space)
        range.setStartAfter(space)
        range.collapse(true)
        selection?.removeAllRanges()
        selection?.addRange(range)
      } else {
        // No caret in the box: at the end, before the break that keeps the end reachable.
        const last = box.lastChild
        if (last && last.nodeName === 'BR') last.before(pill, space)
        else box.append(pill, space)
      }
      emit()
      box.focus()
    },
  }))

  return (
    // biome-ignore lint/a11y/useSemanticElements: a contenteditable with inline pills can't be a native textarea.
    <div
      ref={root}
      role="textbox"
      aria-multiline="true"
      aria-labelledby={labelledBy}
      contentEditable
      suppressContentEditableWarning
      tabIndex={0}
      onInput={emit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          document.execCommand('insertLineBreak')
          emit()
        }
      }}
      onPaste={(event) => {
        event.preventDefault()
        document.execCommand('insertText', false, event.clipboardData.getData('text/plain'))
        emit()
      }}
      className="min-h-[180px] cursor-text whitespace-pre-wrap break-words rounded-[12px] border border-[var(--soromi-border)] bg-[var(--soromi-bg-field)] px-4 py-3.5 text-[13.5px] text-[var(--soromi-text)] leading-[1.9] outline-none focus:border-[var(--soromi-accent)]"
    />
  )
})
