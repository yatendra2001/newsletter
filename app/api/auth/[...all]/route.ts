import { toNextJsHandler } from 'better-auth/next-js'

import { getAuth } from '@/lib/auth'

export const dynamic = 'force-dynamic'

/**
 * Better Auth's endpoints.
 *
 * The handler is built per request because the auth instance depends on the
 * D1 binding, which only exists inside one.
 */
async function handler(request: Request) {
  const auth = await getAuth()
  const { GET, POST } = toNextJsHandler(auth)
  return request.method === 'GET' ? GET(request) : POST(request)
}

export { handler as GET, handler as POST }
