import { z } from 'zod'

/**
 * Email validation for the public subscribe form.
 *
 * Beyond shape, this rejects the characters used for header injection (CR,
 * LF, NUL) and anything with surrounding whitespace, then normalises to
 * lowercase so the unique index does its job.
 */
export const emailSchema = z
  .string()
  .trim()
  .min(3, 'That email looks too short.')
  .max(254, 'That email is too long.')
  .email('That does not look like an email address.')
  .refine((v) => !/[\r\n\0]/.test(v), 'That email contains invalid characters.')
  .transform((v) => v.toLowerCase())

export const nameSchema = z
  .string()
  .trim()
  .max(80, 'That name is too long.')
  .refine((v) => !/[\r\n\0]/.test(v), 'That name contains invalid characters.')
  .optional()
  .transform((v) => (v ? v : null))

export const subscribeSchema = z.object({
  email: emailSchema,
  name: nameSchema,
  /**
   * Honeypot. Real people leave it empty; most bots fill it in.
   *
   * Deliberately permissive: the value is inspected *after* parsing so a bot
   * gets the same cheerful confirmation as everyone else. Rejecting it here
   * would return a distinguishable error and tell the bot it had been caught.
   */
  website: z.string().max(200).optional(),
})

export const slugSchema = z
  .string()
  .trim()
  .min(1, 'A slug is required.')
  .max(80, 'That slug is too long.')
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'Slugs may only contain lowercase letters, numbers and hyphens.',
  )

export const postSchema = z.object({
  title: z.string().trim().min(1, 'A title is required.').max(200, 'That title is too long.'),
  slug: slugSchema,
  excerpt: z.string().trim().max(400, 'The excerpt is too long.').default(''),
  content: z.string().max(400_000, 'That post is too long.').default(''),
  seoDescription: z.string().trim().max(200).optional().or(z.literal('')),
  coverImage: z.string().trim().max(500).optional().or(z.literal('')),
})

export type SubscribeInput = z.infer<typeof subscribeSchema>
export type PostInput = z.infer<typeof postSchema>
