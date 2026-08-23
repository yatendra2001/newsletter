import { PostEditor } from '@/components/admin/post-editor'
import { isEmailConfigured } from '@/lib/env'
import { requireAdminPage } from '@/lib/auth/session'

export const dynamic = 'force-dynamic'

export const metadata = { title: 'New post' }

export default async function NewPostPage() {
  // Before any query. The layout's redirect cannot protect this: Next renders
  // the layout and the page concurrently, so without this the page reaches the
  // database and its payload is flushed into the body of the 307 that was
  // supposed to keep it out. `requireSession` throws, which aborts the render.
  await requireAdminPage()

  return (
    <PostEditor post={null} campaignCount={0} emailConfigured={await isEmailConfigured()} />
  )
}
