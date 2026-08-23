import assert from 'node:assert/strict'
import { test, describe } from 'node:test'

import { describeSubscriberCount } from '../lib/subscriber-count'
import { emailSchema, nameSchema, slugSchema } from '../lib/validation'
import { escapeHtml } from '../lib/html'
import { formatRailDate, formatLongDate, formatCount } from '../lib/format'

describe('describeSubscriberCount', () => {
  test('says nothing at all when nobody has subscribed', () => {
    assert.equal(describeSubscriberCount(0), null)
  })

  test('bands small numbers rather than exposing them', () => {
    assert.equal(describeSubscriberCount(1), 'A few people are reading along.')
    assert.equal(describeSubscriberCount(9), 'A few people are reading along.')
    assert.equal(describeSubscriberCount(10), 'Dozens of people are reading along.')
    assert.equal(describeSubscriberCount(49), 'Dozens of people are reading along.')
    assert.equal(describeSubscriberCount(50), '50+ people are reading along.')
    assert.equal(describeSubscriberCount(99), '50+ people are reading along.')
  })

  test('rounds larger numbers down to the hundred', () => {
    assert.equal(describeSubscriberCount(100), '100+ people are reading along.')
    assert.equal(describeSubscriberCount(247), '200+ people are reading along.')
    assert.equal(describeSubscriberCount(1284), '1,200+ people are reading along.')
  })

  test('never overstates the count', () => {
    for (const n of [1, 9, 10, 49, 50, 99, 100, 247, 999, 1284, 10_000]) {
      const line = describeSubscriberCount(n)
      const claimed = Number((line ?? '').replace(/[^0-9]/g, '') || 0)
      assert.ok(claimed <= n, `${line} overstates a count of ${n}`)
    }
  })
})

describe('emailSchema', () => {
  test('normalises case and whitespace', () => {
    assert.equal(emailSchema.parse('  Reader@Example.COM  '), 'reader@example.com')
  })

  test('rejects header-injection payloads', () => {
    const newline = String.fromCharCode(10)
    const carriageReturn = String.fromCharCode(13)

    for (const bad of [
      `a@b.com${newline}Bcc: victim@example.com`,
      `a@b.com${carriageReturn}${newline}Subject: spam`,
      `a@b.com${String.fromCharCode(0)}`,
    ]) {
      assert.equal(emailSchema.safeParse(bad).success, false, 'accepted an injected address')
    }
  })

  test('rejects malformed addresses', () => {
    for (const bad of ['', 'not-an-email', 'a@', '@b.com', 'a b@c.com']) {
      assert.equal(emailSchema.safeParse(bad).success, false, `accepted ${JSON.stringify(bad)}`)
    }
  })

  test('rejects an over-long address', () => {
    assert.equal(emailSchema.safeParse(`${'a'.repeat(250)}@b.com`).success, false)
  })
})

describe('nameSchema', () => {
  test('treats an empty name as absent', () => {
    assert.equal(nameSchema.parse(''), null)
    assert.equal(nameSchema.parse(undefined), null)
  })

  test('rejects newlines', () => {
    const injected = `Real Name${String.fromCharCode(10)}Bcc: x@y.com`
    assert.equal(nameSchema.safeParse(injected).success, false)
  })
})

describe('slugSchema', () => {
  test('accepts a well-formed slug', () => {
    assert.equal(slugSchema.parse('starting-again'), 'starting-again')
  })

  test('rejects traversal, spaces and uppercase', () => {
    for (const bad of ['../etc/passwd', 'Starting Again', 'trailing-', '-leading', 'a--b', '']) {
      assert.equal(slugSchema.safeParse(bad).success, false, `accepted ${JSON.stringify(bad)}`)
    }
  })
})

describe('escapeHtml', () => {
  test('escapes every character that could break out of markup', () => {
    assert.equal(
      escapeHtml(`<script>"x" & 'y'</script>`),
      '&lt;script&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/script&gt;',
    )
  })
})

describe('date formatting', () => {
  const date = new Date('2026-08-23T00:00:00.000Z')
  const early = new Date('2026-03-04T00:00:00.000Z')

  test('rail dates are fixed width so the column stays straight', () => {
    assert.equal(formatRailDate(date), '23 Aug 2026')
    assert.equal(formatRailDate(early), '04 Mar 2026')
    assert.equal(formatRailDate(date).length, formatRailDate(early).length)
  })

  test('long dates read as prose', () => {
    assert.equal(formatLongDate(date), 'August 23, 2026')
  })

  test('formats a date near midnight without drifting a day', () => {
    // Formatting is pinned to the site timezone, so a late-evening UTC
    // timestamp must not display as the following day.
    assert.equal(formatRailDate(new Date('2026-08-23T23:30:00.000Z')), '23 Aug 2026')
  })

  test('groups thousands in counts', () => {
    assert.equal(formatCount(1284), '1,284')
  })
})
