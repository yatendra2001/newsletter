import { notFound } from 'next/navigation'

import { getCampaignCountForPost } from '@/lib/data/analytics'
import { PostEditor } from '@/components/admin/post-editor'
import { getPostById } from '@/lib/data/posts'
import { isEmailConfigured } from '@/lib/env'
import { requireAdminPage } from '@/lib/auth/session'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Params) {
  // Before any query. The layout's redirect cannot protect this: Next renders
  // the layout and the page concurrently, so without this the page reaches the
  // database and its payload is flushed into the body of the 307 that was
  // supposed to keep it out. `requireSession` throws, which aborts the render.
  await requireAdminPage()

  const { id } = await params
  const post = await getPostById(id)
  return { title: post?.title || 'Post' }
}

export default async function EditPostPage({ params }: Params) {
  // Before any query. The layout's redirect cannot protect this: Next renders
  // the layout and the page concurrently, so without this the page reaches the
  // database and its payload is flushed into the body of the 307 that was
  // supposed to keep it out. `requireSession` throws, which aborts the render.
  await requireAdminPage()

  const { id } = await params

  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  if (!isUuid) notFound()

  const post = await getPostById(id)
  if (!post) notFound()

  const campaignCount = await getCampaignCountForPost(post.id)

  return (
    <PostEditor
      post={post}
      campaignCount={campaignCount}
      emailConfigured={await isEmailConfigured()}
    />
  )
}
