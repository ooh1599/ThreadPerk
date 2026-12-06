import { Fragment, type ReactNode } from 'react'

/**
 * Small, safe Markdown renderer: headings, paragraphs, lists, quotes, fenced code, and
 * inline code, bold, italic and http(s) links. Everything is rendered as React text, so
 * user content can never inject HTML.
 */

const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\*[^*\n]+\*)|(\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/g

function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  let i = 0
  for (const match of text.matchAll(INLINE)) {
    const start = match.index ?? 0
    if (start > last) out.push(text.slice(last, start))
    const token = match[0]
    const key = `${keyBase}-${i++}`
    if (token.startsWith('`')) {
      out.push(
        <code key={key} className="rounded bg-line/60 px-1.5 py-0.5 text-[0.9em]">
          {token.slice(1, -1)}
        </code>,
      )
    } else if (token.startsWith('**')) {
      out.push(<strong key={key}>{token.slice(2, -2)}</strong>)
    } else if (token.startsWith('*')) {
      out.push(<em key={key}>{token.slice(1, -1)}</em>)
    } else {
      const [, label, rawHref] = /^\[([^\]]+)\]\((.+)\)$/.exec(token) ?? []
      let safeHref: string | null = null
      if (rawHref) {
        try {
          const parsedUrl = new URL(rawHref)
          if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') safeHref = parsedUrl.href
        } catch {
          safeHref = null
        }
      }
      if (safeHref && label) {
        out.push(
          <a key={key} href={safeHref} target="_blank" rel="noopener noreferrer nofollow" className="font-bold text-terracotta-hover underline underline-offset-4">
            {label}
          </a>,
        )
      } else {
        out.push(token)
      }
    }
    last = start + token.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

type Block =
  | { type: 'code'; lang: string; text: string }
  | { type: 'heading'; level: number; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'quote'; text: string }
  | { type: 'p'; text: string }

function parse(source: string): Block[] {
  const lines = source.replace(/\r\n/g, '\n').split('\n')
  const blocks: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    const fence = /^```(\w*)\s*$/.exec(line)
    if (fence) {
      const code: string[] = []
      i++
      while (i < lines.length && !/^```\s*$/.test(lines[i])) code.push(lines[i++])
      i++
      blocks.push({ type: 'code', lang: fence[1] ?? '', text: code.join('\n') })
    } else if (/^#{1,3}\s/.test(line)) {
      const level = /^#+/.exec(line)![0].length
      blocks.push({ type: 'heading', level, text: line.replace(/^#+\s+/, '') })
      i++
    } else if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line)
      const items: string[] = []
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*]|\d+\.)\s+/, ''))
      blocks.push({ type: 'list', ordered, items })
    } else if (/^>\s?/.test(line)) {
      const quote: string[] = []
      while (i < lines.length && /^>\s?/.test(lines[i])) quote.push(lines[i++].replace(/^>\s?/, ''))
      blocks.push({ type: 'quote', text: quote.join('\n') })
    } else if (line.trim() === '') {
      i++
    } else {
      const para: string[] = []
      while (i < lines.length && lines[i].trim() !== '' && !/^(```|#{1,3}\s|>\s?|\s*([-*]|\d+\.)\s+)/.test(lines[i])) para.push(lines[i++])
      blocks.push({ type: 'p', text: para.join('\n') })
    }
  }
  return blocks
}

export function Markdown({ source }: { source: string }) {
  const blocks = parse(source)
  return (
    <div className="max-w-thread space-y-3 text-base leading-[1.55]">
      {blocks.map((block, index) => {
        const key = `b${index}`
        switch (block.type) {
          case 'code':
            return (
              <pre key={key} tabIndex={0} aria-label={block.lang ? `${block.lang} code` : 'Code'} className="max-w-full overflow-x-auto rounded-lg bg-espresso p-3 text-sm leading-relaxed text-paper">
                <code>{block.text}</code>
              </pre>
            )
          case 'heading':
            return (
              <p key={key} className="pt-1 text-lg font-bold">
                {inline(block.text, key)}
              </p>
            )
          case 'list': {
            const Tag = block.ordered ? 'ol' : 'ul'
            return (
              <Tag key={key} className={block.ordered ? 'list-decimal space-y-1 pl-6' : 'list-disc space-y-1 pl-6'}>
                {block.items.map((item, n) => (
                  <li key={`${key}-${n}`}>{inline(item, `${key}-${n}`)}</li>
                ))}
              </Tag>
            )
          }
          case 'quote':
            return (
              <blockquote key={key} className="border-l-4 border-line pl-3 text-cocoa">
                {inline(block.text, key)}
              </blockquote>
            )
          default:
            return (
              <p key={key} className="whitespace-pre-line">
                {block.text.split('\n').map((l, n) => (
                  <Fragment key={`${key}-${n}`}>{inline(l, `${key}-${n}`)}{n < block.text.split('\n').length - 1 ? '\n' : ''}</Fragment>
                ))}
              </p>
            )
        }
      })}
    </div>
  )
}
