import { useEffect, useMemo, useRef, useState } from 'react'

//Packages
import {
  DEFAULT_REVIEW_TEMPLATE,
  REVIEW_SAMPLE,
  REVIEW_TEMPLATE_VARS,
  useClientStore,
  useTransport,
} from '@soromi/client'
import { cn } from '@soromi/ui'

//Components
import { SETTINGS_PRIMARY, SettingsPage } from '../layout'
import { TemplateEditor, type TemplateEditorHandle } from '../template-editor'

const LABEL = 'font-semibold text-[11px] text-[var(--soromi-text-faint)] uppercase tracking-[0.1em]'
const PLACEHOLDER = new RegExp(
  `\\{(${REVIEW_TEMPLATE_VARS.map((field) => field.key).join('|')})\\}`,
  'g',
)

/** The template as the preview shows it: its text, and each field's sample value marked. */
function previewParts(template: string): { key: string; text: string; filled: boolean }[] {
  const parts: { key: string; text: string; filled: boolean }[] = []
  let last = 0
  let n = 0
  for (const match of template.matchAll(PLACEHOLDER)) {
    const at = match.index ?? 0
    if (at > last) parts.push({ key: `t${n++}`, text: template.slice(last, at), filled: false })
    const key = match[1] as keyof typeof REVIEW_SAMPLE
    parts.push({ key: `v${n++}`, text: REVIEW_SAMPLE[key], filled: true })
    last = at + match[0].length
  }
  if (last < template.length)
    parts.push({ key: `t${n++}`, text: template.slice(last), filled: false })
  return parts
}

/**
 * Settings › Code review: the message a review session opens with. Written here with the pull
 * request's fields as pills, shown filled in on an example, and kept by the daemon so every
 * viewport opens reviews the same way. Blank, or back to the default, means Soromi's own.
 */
export function ReviewSection() {
  const transport = useTransport()
  const saved = useClientStore((s) => s.reviewTemplate)
  useEffect(() => {
    transport.send({ type: 'get-review-template' })
  }, [transport])

  // What is kept (Soromi's own until the daemon says otherwise), and what is being written when
  // that differs; once the daemon keeps what was written, the draft is let go.
  const savedText = saved ?? DEFAULT_REVIEW_TEMPLATE
  const [draft, setDraft] = useState<string | null>(null)
  useEffect(() => {
    if (draft !== null && draft === savedText) setDraft(null)
  }, [draft, savedText])
  const text = draft ?? savedText
  const dirty = text !== savedText
  const editor = useRef<TemplateEditorHandle>(null)
  const preview = useMemo(() => previewParts(text), [text])

  const save = () =>
    transport.send({
      type: 'set-review-template',
      template: text === DEFAULT_REVIEW_TEMPLATE ? '' : text,
    })

  return (
    <SettingsPage
      title="Code review"
      description="The message Soromi writes when you start a review. You can still tweak it before sending."
    >
      <div>
        <div className="mb-3 flex items-baseline justify-between px-1.5">
          <span id="review-template-label" className={LABEL}>
            Message
          </span>
          {text !== DEFAULT_REVIEW_TEMPLATE && (
            <button
              type="button"
              onClick={() => setDraft(DEFAULT_REVIEW_TEMPLATE)}
              className="cursor-pointer appearance-none rounded-[6px] border-none bg-transparent px-1.5 py-0.5 text-[12.5px] text-[var(--soromi-text-faint)] hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-text)]"
            >
              Reset to default
            </button>
          )}
        </div>
        <TemplateEditor
          ref={editor}
          value={text}
          onChange={setDraft}
          labelledBy="review-template-label"
        />
        <div className="mt-3 flex flex-wrap items-center gap-1.5 px-1.5">
          <span className="mr-1 text-[12.5px] text-[var(--soromi-text-faint)]">Add</span>
          {REVIEW_TEMPLATE_VARS.map((field) => (
            <button
              key={field.key}
              type="button"
              title={field.description}
              onClick={() => editor.current?.insert(field.key)}
              className="inline-flex cursor-pointer appearance-none items-center gap-1 rounded-[20px] border-none bg-[color-mix(in_srgb,var(--soromi-accent)_14%,transparent)] px-2.5 py-[3px] font-medium text-[12px] text-[var(--soromi-accent)] hover:bg-[color-mix(in_srgb,var(--soromi-accent)_24%,transparent)]"
            >
              <svg
                width="10"
                height="10"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
              {field.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className={cn(LABEL, 'mb-3 px-1.5')}>Preview</div>
        <div className="rounded-[12px] border border-[var(--soromi-border-subtle)] bg-[var(--soromi-bg-terminal)] px-4 py-3.5">
          <div className="mb-2 text-[11.5px] text-[var(--soromi-text-faint)]">
            Example: {REVIEW_SAMPLE.repo}#{REVIEW_SAMPLE.number}
          </div>
          <div className="whitespace-pre-wrap text-[13px] text-[var(--soromi-text-dim)] leading-[1.65]">
            {preview.map((part) =>
              part.filled ? (
                <span key={part.key} className="text-[var(--soromi-accent)]">
                  {part.text}
                </span>
              ) : (
                <span key={part.key}>{part.text}</span>
              ),
            )}
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <button type="button" className={SETTINGS_PRIMARY} disabled={!dirty} onClick={save}>
          {dirty ? 'Save' : 'Saved'}
        </button>
      </div>
    </SettingsPage>
  )
}
