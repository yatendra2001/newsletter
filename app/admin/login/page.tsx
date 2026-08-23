import { redirect } from 'next/navigation'

import { LoginForm } from '@/components/admin/login-form'
import { siteConfig } from '@/config/site'
import { getSession } from '@/lib/auth/session'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Sign in',
  robots: { index: false, follow: false },
}

export default async function LoginPage() {
  // Already signed in: no reason to show a form.
  if (await getSession()) redirect('/admin')

  return (
    <div className="mx-auto max-w-[360px] py-16">
      <h1 className="masthead-name">{siteConfig.siteName}</h1>
      <p className="ui mt-3 mb-8">Sign in to write.</p>
      <LoginForm />
    </div>
  )
}
