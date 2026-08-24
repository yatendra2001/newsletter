/**
 * Everything brand-related lives here.
 *
 * Change these values and the whole site follows: metadata, RSS, emails,
 * the admin area, structured data. Nothing else needs hunting down.
 */

export const siteConfig = {
  /** Shown in the header, RSS feed title, email header, and <title> suffix. */
  siteName: 'Yaten',

  /** Used for author metadata and the email signature. */
  authorName: 'Yaten',

  /** The one-line statement of what this place is. */
  description: 'Figuring out what to do with this one life.',

  /**
   * Canonical origin, no trailing slash.
   *
   * `NEXT_PUBLIC_*` values are inlined by Next at BUILD time, not read from
   * the Worker's bindings at runtime, so setting this in wrangler.jsonc would
   * do nothing. The literal below is the real setting; change it here.
   *
   * For local development, put `NEXT_PUBLIC_SITE_URL=http://localhost:3000` in
   * a gitignored `.env.local` and rebuild. It only affects absolute URLs:
   * canonical tags, the RSS feed, and links inside emails. Never navigation.
   */
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://yaten.tv').replace(/\/$/, ''),

  /**
   * Where the longer version of who you are lives.
   *
   * Linked once, from the welcome note. Set to null to leave it out.
   */
  authorUrl: 'https://yatendrakumar.com' as string | null,

  /** Public contact address. Set to null to omit it from the footer. */
  email: 'hello@yaten.tv' as string | null,

  /** Language tag used on <html> and in the RSS feed. */
  locale: 'en',

  /** IANA timezone used when formatting dates, so they never drift by a day. */
  timeZone: 'UTC',

  /**
   * Footer links. Keep this short, or empty. An empty array renders nothing.
   */
  socialLinks: [] as Array<{ label: string; href: string }>,

  /**
   * Header navigation on inner pages. The homepage has none, because its
   * masthead is the header. There is no /about either; the bio above says it.
   */
  nav: [{ label: 'Writing', href: '/writing' }],

  /**
   * The two sentences that carry the voice.
   *
   * The design panel's own warning applies: craft is not voice. Everything
   * else on this site is typography. These are the only places a person
   * actually appears, so they are worth rewriting until they sound like you.
   */
  voice: {
    /** Under the tagline on the homepage. Two or three sentences, first person. */
    bio: "I build things, learn things, get obsessed with strange questions, and write here about what I'm still trying to understand.",

    /** Above the subscribe field. Never newsletter boilerplate. */
    subscribeCopy: 'Occasional letters, whenever there is something worth sending.',

    /** Above the subscribe field at the end of an article. */
    articleSubscribeCopy: 'If you want the next one, leave your email.',
  },

  /** Words per minute used to estimate reading time. */
  wordsPerMinute: 220,

  subscribers: {
    /**
     * How the public subscriber count is phrased.
     *
     *  'banded'  "Dozens of people are reading along."
     *  'exact'   "247 people are reading along."
     *  'hidden'  the line is not rendered at all.
     *
     * Swap this one value to change the tone of the whole homepage.
     */
    display: 'banded' as 'banded' | 'exact' | 'hidden',

    /** Below this count nothing is shown, whatever `display` says. */
    minimumToShow: 1,
  },

  /**
   * Privacy-friendly analytics. Both are optional and off by default.
   * Set the matching env vars to switch one on.
   */
  analytics: {
    plausibleDomain: process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN ?? null,
    plausibleHost: process.env.NEXT_PUBLIC_PLAUSIBLE_HOST ?? 'https://plausible.io',
    umamiWebsiteId: process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID ?? null,
    umamiHost: process.env.NEXT_PUBLIC_UMAMI_HOST ?? 'https://cloud.umami.is',
  },

  /** Optional @handle for Twitter/X card attribution. Null omits the tags. */
  twitterHandle: null as string | null,
} as const

export type SiteConfig = typeof siteConfig

/** Build an absolute URL from a site-relative path. */
export function absoluteUrl(path = '/'): string {
  return `${siteConfig.url}${path.startsWith('/') ? path : `/${path}`}`
}
