import { SubscribeForm } from '@/components/subscribe-form'
import {
  describeSubscriberCount,
  getActiveSubscriberCount,
} from '@/lib/data/subscribers'

/**
 * The subscribe block: one line in Yaten's voice, then the form.
 *
 * The count line is deliberately the least emphatic thing on the page. It
 * exists so a reader knows there are other people on the other side of this,
 * not so anyone can watch a number go up.
 */
export async function SubscribeBlock({
  source,
  copy,
  showCount = false,
}: {
  source: string
  copy: string
  /**
   * The count line appears on the homepage and nowhere else. Repeating it
   * under every article would turn one quiet fact into social proof.
   */
  showCount?: boolean
}) {
  const count = showCount ? await getActiveSubscriberCount() : 0
  const reading = showCount ? describeSubscriberCount(count) : null

  return (
    <div>
      <p className="note note-muted">
        {copy}
        {reading ? ` ${reading}` : ''}
      </p>

      <div className="mt-4">
        <SubscribeForm source={source} />
      </div>
    </div>
  )
}
