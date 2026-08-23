/** Escape a value being interpolated into an HTML template. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Serialise a value for embedding inside a `<script>` block.
 *
 * `JSON.stringify` escapes quotes and backslashes but not `<`, so a title
 * containing `</script>` closes the block early and everything after it is
 * parsed as fresh HTML. Only the author can write a post title here, but the
 * payload is stored and would then fire for every reader, and "the only author
 * is trusted" stops being true the moment someone forks this.
 *
 * Escaping as `<` keeps the JSON byte-identical to a parser while making
 * the sequence inert to the HTML tokeniser.
 */
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}
