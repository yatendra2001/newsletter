import Link from 'next/link'

export const metadata = {
  title: 'Not found',
  robots: { index: false, follow: false },
}

export default function NotFound() {
  return (
    <main id="main" className="rail-grid pt-24 pb-32">
      <div className="measure-cell">
        <h1 className="page-title">Not here</h1>
        <p className="note mt-5">
          This page doesn&rsquo;t exist, or it did once and doesn&rsquo;t any more.
        </p>
        <p className="mt-8">
          <Link href="/" className="nav-link ui">
            &larr; Back to the front
          </Link>
        </p>
      </div>
    </main>
  )
}
