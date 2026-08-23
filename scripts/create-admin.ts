/**
 * Create (or reset the password of) the single admin user.
 *
 *   npm run admin:create -- you@example.com 'a long password'
 *   npm run admin:create -- you@example.com 'a long password' --remote
 *
 * Public sign-up is disabled in lib/auth/index.ts, so this is the only way an
 * account comes into existence. It writes through Better Auth's own internal
 * adapter rather than inserting rows by hand, so the password is hashed with
 * exactly the algorithm the sign-in path will verify against.
 */
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'

import * as authSchema from '../lib/db/auth-schema'
import { withDb, wantsRemote } from './lib/platform'

function usage(): never {
  console.error(
    '\nUsage: npm run admin:create -- <email> <password> [--remote]\n' +
      '\nThe password must be at least 12 characters.\n',
  )
  process.exit(1)
}

async function main() {
  const args = process.argv.slice(2).filter((a) => a !== '--remote')
  const [email, password] = args

  if (!email || !password) usage()
  if (!email.includes('@')) usage()
  if (password.length < 12) {
    console.error('\n✗ Use at least 12 characters.\n')
    process.exit(1)
  }

  const remote = wantsRemote()

  await withDb(async (db) => {
    const auth = betterAuth({
      // A throwaway secret: this instance only writes rows, it never issues a
      // cookie. Password hashing does not depend on it.
      secret: 'seed-script-only-'.padEnd(48, 'x'),
      baseURL: 'http://localhost:3000',
      database: drizzleAdapter(db, { provider: 'sqlite', schema: authSchema }),
      /**
       * Signup is enabled *here* and disabled in the running app. This script
       * needs shell access to the database, so it is not an attack surface.
       * Going through `signUpEmail` means better-auth writes the user and
       * the credential account exactly as its own sign-in path expects to read
       * them. Constructing those rows by hand looks simple and is not: the
       * credential account's `issuer` is `local:credential`, not `credential`,
       * and getting it wrong produces a user who silently cannot sign in.
       */
      emailAndPassword: { enabled: true, minPasswordLength: 12 },
    })

    const ctx = await auth.$context
    const normalised = email.trim().toLowerCase()
    const existing = await ctx.internalAdapter.findUserByEmail(normalised)

    if (existing) {
      await ctx.internalAdapter.updatePassword(
        existing.user.id,
        await ctx.password.hash(password),
      )
      console.log(`\u2713 Reset the password for ${normalised}.`)
      return
    }

    await auth.api.signUpEmail({
      body: {
        email: normalised,
        password,
        name: normalised.split('@')[0] ?? 'Admin',
      },
    })

    console.log(
      `\u2713 Created ${normalised} in the ${remote ? 'remote' : 'local'} database.`,
    )
  }, { remote })

  console.log('\nSign in at /admin/login.\n')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
