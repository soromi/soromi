import {
  File as FileIcon,
  FileArchive,
  FileAudio,
  FileCode,
  FileText,
  FileVideo,
} from 'lucide-react'
import type { ComponentType } from 'react'

//Components
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '../components/ui/dialog'

//Types
import type { ChatFile } from '@soromi/protocol'

//Utils
import { cn } from '../lib/utils'

/**
 * A message's attachments, rendered by format. Images tile into a thumbnail grid; every other kind
 * gets a chip whose look (icon, accent, inline preview) is chosen from what the file actually is —
 * a PDF, a source file, audio/video, an archive, or an unknown blob. Split into small per-kind
 * components so a new format is a matter of adding one classifier branch + one preview.
 */
export function MessageAttachments({ files }: { files: ChatFile[] }) {
  if (files.length === 0) return null
  const images = files.filter((file) => kindOf(file) === 'image')
  const rest = files.filter((file) => kindOf(file) !== 'image')

  return (
    <>
      {images.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {images.map((file, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: attachments have no stable id.
            <ImagePreview key={index} file={file} />
          ))}
        </div>
      )}
      {rest.map((file, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: attachments have no stable id.
        <FilePreview key={index} file={file} />
      ))}
    </>
  )
}

// ---- classification --------------------------------------------------------

/** The coarse formats we give a distinct preview to. */
export type FileKind = 'image' | 'pdf' | 'code' | 'text' | 'audio' | 'video' | 'archive' | 'file'

// Extensions worth recognizing when the MIME type is missing or generic (agents often send
// `application/octet-stream` for source files).
const CODE_EXTENSIONS = new Set([
  'ts',
  'tsx',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'rs',
  'go',
  'py',
  'rb',
  'java',
  'kt',
  'swift',
  'c',
  'h',
  'cc',
  'cpp',
  'hpp',
  'cs',
  'php',
  'sh',
  'bash',
  'zsh',
  'sql',
  'html',
  'css',
  'scss',
  'vue',
  'svelte',
  'json',
  'yaml',
  'yml',
  'toml',
  'xml',
  'lua',
  'dart',
  'ex',
  'exs',
  'scala',
  'clj',
])
const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'mdx',
  'log',
  'csv',
  'tsv',
  'env',
  'ini',
  'cfg',
  'conf',
])
const ARCHIVE_EXTENSIONS = new Set(['zip', 'tar', 'gz', 'tgz', 'rar', '7z', 'bz2', 'xz'])

function extensionOf(filename?: string): string {
  if (!filename) return ''
  const dot = filename.lastIndexOf('.')
  return dot >= 0 ? filename.slice(dot + 1).toLowerCase() : ''
}

/** Classify a file by its MIME type, falling back to its extension for the common generic types. */
export function kindOf(file: ChatFile): FileKind {
  const type = file.mediaType.toLowerCase()
  const ext = extensionOf(file.filename)

  if (type.startsWith('image/')) return 'image'
  if (type === 'application/pdf' || ext === 'pdf') return 'pdf'
  if (type.startsWith('audio/')) return 'audio'
  if (type.startsWith('video/')) return 'video'
  if (
    type.includes('zip') ||
    type.includes('compressed') ||
    type.includes('tar') ||
    ARCHIVE_EXTENSIONS.has(ext)
  ) {
    return 'archive'
  }
  if (CODE_EXTENSIONS.has(ext)) return 'code'
  if (type.startsWith('text/') || TEXT_EXTENSIONS.has(ext)) return 'text'
  return 'file'
}

/** Whether a kind is worth inlining a short text snippet for. */
const isTextual = (kind: FileKind) => kind === 'code' || kind === 'text'

// ---- presentation ----------------------------------------------------------

const dataUrl = (file: ChatFile) => `data:${file.mediaType};base64,${file.data}`

/** Rough decoded byte size from the base64 length (no size travels with the file). */
function byteSize(base64: string): number {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding)
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`
}

/** Decode a base64 payload to UTF-8 text (for the code/text snippet preview). */
function decodeText(base64: string): string {
  try {
    const binary = atob(base64)
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
    return new TextDecoder().decode(bytes)
  } catch {
    return ''
  }
}

/** Icon + accent per kind — the visual language that tells formats apart at a glance. */
const KIND_META: Record<
  Exclude<FileKind, 'image'>,
  { icon: ComponentType<{ className?: string }>; accent: string }
> = {
  pdf: { icon: FileText, accent: 'text-[var(--soromi-danger-soft)]' },
  code: { icon: FileCode, accent: 'text-[var(--soromi-accent)]' },
  text: { icon: FileText, accent: 'text-[#8fa2c4]' },
  audio: { icon: FileAudio, accent: 'text-[#c99bd8]' },
  video: { icon: FileVideo, accent: 'text-[var(--soromi-amber)]' },
  archive: { icon: FileArchive, accent: 'text-[#c4a06a]' },
  file: { icon: FileIcon, accent: 'text-[var(--soromi-text-faint)]' },
}

/**
 * The pictures a tool returned (a screenshot it read, say), drawn at a size to be looked at rather
 * than as thumbnails: the picture is the result. Each holds its place until its bytes arrive.
 */
export function ResultImages({ files }: { files: ChatFile[] }) {
  const images = files.filter((file) => kindOf(file) === 'image')
  if (images.length === 0) return null

  return (
    <div className="flex flex-wrap gap-2 p-2">
      {images.map((file, index) =>
        file.deferred ? (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: a result's pictures have no stable id.
            key={index}
            className="h-40 w-40 animate-pulse rounded-lg bg-[var(--soromi-bg-hover)]"
          />
        ) : (
          <OpenableImage
            // biome-ignore lint/suspicious/noArrayIndexKey: a result's pictures have no stable id.
            key={index}
            file={file}
            alt="result"
            className="max-h-[420px] max-w-full rounded-lg border border-[var(--soromi-border)] object-contain"
          />
        ),
      )}
    </div>
  )
}

/** An image attachment: a square thumbnail (hover for the filename). */
export function ImagePreview({ file }: { file: ChatFile }) {
  // The bytes are fetched after the message; hold the thumbnail's place until they arrive.
  if (file.deferred) {
    return (
      <div
        title={file.filename ?? undefined}
        className="h-24 w-24 animate-pulse rounded-lg border border-[var(--soromi-border)] bg-[var(--soromi-bg-hover)]"
      />
    )
  }

  return (
    <OpenableImage
      file={file}
      alt="attachment"
      className="h-24 w-24 rounded-lg border border-[var(--soromi-border)] object-cover"
    />
  )
}

/**
 * A picture that opens at full size when clicked: over the app, as large as the window allows,
 * with its name under it. A click on it or around it, or Escape, closes it again.
 */
export function OpenableImage({
  file,
  alt,
  className,
}: {
  file: ChatFile
  alt: string
  className: string
}) {
  const src = dataUrl(file)
  const name = file.filename ?? alt

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          title={file.filename ?? undefined}
          className="max-w-full cursor-zoom-in rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--soromi-accent)]"
        >
          <img src={src} alt={name} className={cn('block', className)} />
        </button>
      </DialogTrigger>
      <DialogContent
        hideClose
        aria-describedby={undefined}
        className="w-auto max-w-[92vw] justify-items-center gap-2 border-0 bg-transparent p-0 shadow-none"
      >
        <DialogClose asChild>
          <button type="button" className="cursor-zoom-out">
            <img
              src={src}
              alt={name}
              className="block max-h-[85vh] max-w-[92vw] rounded-lg object-contain"
            />
          </button>
        </DialogClose>
        <DialogTitle className="rounded-md bg-[var(--soromi-bg-sidebar)] px-2 py-1 font-normal text-[12.5px] text-[var(--soromi-text-dim)]">
          {name}
        </DialogTitle>
      </DialogContent>
    </Dialog>
  )
}

/** A non-image attachment: an icon + name + size chip, with a small inline snippet for text/code. */
export function FilePreview({ file }: { file: ChatFile }) {
  const kind = kindOf(file)
  if (kind === 'image') return <ImagePreview file={file} />
  const { icon: Icon, accent } = KIND_META[kind]
  const name = file.filename ?? file.mediaType
  const size = file.data ? formatBytes(byteSize(file.data)) : null
  const snippet = isTextual(kind) ? decodeText(file.data).trim() : ''

  return (
    <div className="flex max-w-full flex-col gap-1.5 self-start rounded-lg border border-[var(--soromi-border)] bg-[var(--soromi-bg-terminal)] px-2.5 py-2">
      <div className="flex items-center gap-2">
        <Icon className={`h-4 w-4 flex-none ${accent}`} />
        <span className="min-w-0 truncate text-[12.5px] text-[var(--soromi-text-dim)]">{name}</span>
        {size && (
          <span className="flex-none text-[11px] text-[var(--soromi-text-faint)]">{size}</span>
        )}
      </div>
      {snippet && (
        <pre className="max-h-24 max-w-[360px] overflow-hidden whitespace-pre-wrap break-words rounded-md bg-[var(--soromi-bg-hover)] px-2 py-1.5 text-[11.5px] leading-[1.45] text-[var(--soromi-text-faint)] [font-family:var(--soromi-font-mono)]">
          {snippet.slice(0, 500)}
        </pre>
      )}
    </div>
  )
}
