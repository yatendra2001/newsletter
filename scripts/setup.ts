/**
 * One command to stand this site up on your own Cloudflare account.
 *
 *   npm run setup
 *
 * It creates the database and the two buckets, writes them into
 * wrangler.jsonc, generates an auth secret, runs the migrations and makes your
 * admin account. Nothing here is clever; it is the sequence you would otherwise
 * run by hand from the README, in the right order, with the ids copied across
 * for you.
 *
 * Safe to re-run. Every step checks whether it has already been done, so an
 * interrupted setup can simply be started again.
 */
import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const wranglerPath = join(root, 'wrangler.jsonc')
const devVarsPath = join(root, '.dev.vars')

const rl = createInterface({ input: process.stdin, output: process.stdout })

function run(command: string, args: string[]): string {
  return execFileSync(command, args, { cwd: root, encoding: 'utf8', stdio: ['inherit', 'pipe', 'pipe'] })
}

/** Wrangler prints progress to stderr and data to stdout; failures throw. */
function wrangler(...args: string[]): string {
  try {
    return run('npx', ['wrangler', ...args])
  } catch (error) {
    const shell = error as { stdout?: string; stderr?: string }
    throw new Error(`wrangler ${args.join(' ')}\n${shell.stderr ?? ''}${shell.stdout ?? ''}`)
  }
}

async function ask(question: string, fallback?: string): Promise<string> {
  const answer = (await rl.question(fallback ? `${question} [${fallback}] ` : `${question} `)).trim()
  return answer || fallback || ''
}

function step(message: string) {
  console.log(`\n\x1b[1m${message}\x1b[0m`)
}

function done(message: string) {
  console.log(`  \x1b[32m✓\x1b[0m ${message}`)
}

function skip(message: string) {
  console.log(`  \x1b[2m·\x1b[0m ${message}`)
}

async function main() {
  console.log('\nSetting this site up on your Cloudflare account.\n')

  /* ---------------------------------------------------------- who are you */

  step('Checking you are signed in to Cloudflare')
  try {
    const who = wrangler('whoami')
    const email = /[\w.+-]+@[\w.-]+/.exec(who)?.[0]
    done(email ? `signed in as ${email}` : 'signed in')
  } catch {
    console.error(
      '\nNot signed in. Run this first, then try again:\n\n  npx wrangler login\n',
    )
    process.exit(1)
  }

  /* --------------------------------------------------------------- naming */

  const project = (
    await ask('Project name (lowercase, used for the Worker, database and buckets):', 'my-site')
  )
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/^-+|-+$/g, '')

  if (!project) {
    console.error('A project name is required.')
    process.exit(1)
  }

  const domain = await ask(
    `Custom domain, already on this Cloudflare account (blank for ${project}.workers.dev):`,
    '',
  )

  /* ------------------------------------------------------------- database */

  step('Database')
  let databaseId = ''

  const existing = wrangler('d1', 'list', '--json')
  const listed = (JSON.parse(existing) as Array<{ name: string; uuid: string }>).find(
    (d) => d.name === project,
  )

  if (listed) {
    databaseId = listed.uuid
    skip(`D1 database "${project}" already exists`)
  } else {
    const created = wrangler('d1', 'create', project)
    databaseId = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/.exec(created)?.[1] ?? ''
    if (!databaseId) throw new Error(`Could not read the new database id from:\n${created}`)
    done(`created D1 database "${project}"`)
  }

  /* -------------------------------------------------------------- buckets */

  step('Buckets')
  const buckets = wrangler('r2', 'bucket', 'list')
  for (const suffix of ['cache', 'media'] as const) {
    const name = `${project}-${suffix}`
    if (new RegExp(`name:\\s+${name}\\b`).test(buckets)) {
      skip(`R2 bucket "${name}" already exists`)
      continue
    }
    wrangler('r2', 'bucket', 'create', name)
    done(`created R2 bucket "${name}"`)
  }

  /* ------------------------------------------------------- wrangler.jsonc */

  step('Writing wrangler.jsonc')
  let config = readFileSync(wranglerPath, 'utf8')

  const before = config
  config = config
    .replace(/("name":\s*)"[^"]*"/, `$1"${project}"`)
    .replace(/("service":\s*)"[^"]*"/, `$1"${project}"`)
    .replace(/("database_name":\s*)"[^"]*"/g, `$1"${project}"`)
    .replace(/("database_id":\s*)"[^"]*"/g, `$1"${databaseId}"`)
    .replace(/("binding":\s*"NEXT_INC_CACHE_R2_BUCKET",\s*\n\s*"bucket_name":\s*)"[^"]*"/, `$1"${project}-cache"`)
    .replace(/("binding":\s*"MEDIA",\s*\n\s*"bucket_name":\s*)"[^"]*"/, `$1"${project}-media"`)

  // The routes block only makes sense with a custom domain. Without one the
  // Worker is reachable at <name>.workers.dev, and declaring an empty route
  // would fail the deploy rather than fall back.
  config = domain
    ? config.replace(/("pattern":\s*)"[^"]*"/, `$1"${domain}"`)
    : config.replace(/\n\s*"routes":\s*\[[\s\S]*?\n\s*\],\n/, '\n')

  if (config === before && domain) skip('wrangler.jsonc already matched')
  writeFileSync(wranglerPath, config)
  done(`Worker "${project}", database ${databaseId.slice(0, 8)}…, ${domain || `${project}.workers.dev`}`)

  /* ------------------------------------------------------------ local env */

  step('Local secrets')
  if (existsSync(devVarsPath)) {
    skip('.dev.vars already exists, leaving it alone')
  } else {
    const secret = randomBytes(32).toString('base64')
    const example = join(root, '.dev.vars.example')
    const template = existsSync(example) ? readFileSync(example, 'utf8') : ''

    writeFileSync(
      devVarsPath,
      template
        .replace(/^BETTER_AUTH_SECRET=.*$/m, `BETTER_AUTH_SECRET="${secret}"`)
        .replace(/^BETTER_AUTH_URL=.*$/m, 'BETTER_AUTH_URL="http://localhost:3000"')
        .replace(/^NEXTJS_ENV=.*$/m, 'NEXTJS_ENV=development') || `NEXTJS_ENV=development\nBETTER_AUTH_SECRET="${secret}"\nBETTER_AUTH_URL="http://localhost:3000"\n`,
    )
    done('wrote .dev.vars with a fresh BETTER_AUTH_SECRET (gitignored)')
  }

  /* ----------------------------------------------------------- migrations */

  step('Migrations')
  wrangler('d1', 'migrations', 'apply', project, '--local')
  done('applied to the local database')
  wrangler('d1', 'migrations', 'apply', project, '--remote')
  done('applied to the production database')

  /* ---------------------------------------------------------------- admin */

  step('Admin account')
  const email = await ask('Your email (this is how you sign in):')
  const password = await ask('A password of at least 12 characters:')

  if (email && password.length >= 12) {
    run('npx', ['tsx', 'scripts/create-admin.ts', email, password, '--remote'])
    run('npx', ['tsx', 'scripts/create-admin.ts', email, password])
    done(`created ${email}`)
  } else {
    skip('skipped; run `npm run admin:create -- you@example.com "a long password" --remote` later')
  }

  /* ----------------------------------------------------------------- done */

  const secretsNote = [
    '  npx wrangler secret put BETTER_AUTH_SECRET',
    `  npx wrangler secret put BETTER_AUTH_URL        # https://${domain || `${project}.workers.dev`}`,
  ].join('\n')

  console.log(`
\x1b[1mSet up.\x1b[0m Two things left, both by hand.

1. Put the same secrets into production:

${secretsNote}

   Use the BETTER_AUTH_SECRET from .dev.vars, or generate another; it only has
   to be stable, not shared with anything.

2. Edit \x1b[1mconfig/site.ts\x1b[0m. It holds the name, the tagline, the bio and the
   URL, and everything else follows from it: metadata, RSS, emails, the
   Open Graph cards.

Then:

  npm run dev      # http://localhost:3000, sign in at /admin
  npm run deploy   # publish

Email is optional. Without a Resend key the site runs normally and the admin
says plainly that sending is unavailable. See the README when you want it.
`)
}

main()
  .catch((error) => {
    console.error(`\n\x1b[31mSetup failed.\x1b[0m\n\n${error instanceof Error ? error.message : error}\n`)
    process.exitCode = 1
  })
  .finally(() => rl.close())
