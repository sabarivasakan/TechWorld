/**
 * Sanitize assistant chat responses so raw Markdown markers (**bold**, # headings,
 * backticks, code fences, or accidental trailing JSON payloads) never appear in UI bubbles.
 */
export function sanitizeChatText(raw: string): string {
  if (!raw) return ''

  let cleaned = raw
    // Unwrap fenced code blocks while keeping inner plain lines if any
    .replace(/```[\w-]*\n?([\s\S]*?)```/g, (_m, inner: string) => inner.trim())
    // Remove inline code backticks
    .replace(/`([^`]+)`/g, '$1')
    // Remove bold/italic wrappers cleanly
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,!?:;]|$)/g, '$1$2')
    .replace(/~~([^~]+)~~/g, '$1')
    // Strip markdown heading prefixes
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    // Normalize unordered bullet prefixes cleanly to bullet points separated clearly
    .replace(/^\s*[-*]\s+/gm, '• ')

  // Strip trailing standalone JSON object if an external model ever appends structured noise
  cleaned = cleaned.replace(/\n\s*\{[\s\S]*?\}\s*$/m, '').trim()

  // Collapse excess blank lines while preserving clean line/paragraph breaks
  return cleaned.replace(/\n{3,}/g, '\n\n').trim()
}
