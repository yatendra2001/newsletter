/**
 * Colours and type for email.
 *
 * Kept separate from the site tokens because email has no dark mode worth
 * relying on, no custom properties, and no webfonts, every value has to be a
 * literal, and the face has to be one the reader already has.
 */
export const EMAIL_COLORS = {
  bg: '#fdfdfc',
  surface: '#f4f4f2',
  text: '#1c1b18',
  textMuted: '#605e58',
  textFaint: '#6e6b64',
  border: '#e9e8e4',
} as const

/**
 * A system sans stack. Inter is not available in an inbox, so this reaches for
 * whatever the reader's platform considers its interface face, which is the
 * closest thing to the site's own voice that email can express.
 */
export const EMAIL_SANS =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
