import { Suspense } from 'react'
import type { ReactNode } from 'react'
import { ErrorBoundary } from './ErrorBoundary'

interface LazyPartProps {
  /** A part loaded by React.lazy */
  children: ReactNode
  /** What shows while its code loads */
  loading?: ReactNode
}

/**
 * A part of the page whose code loads when it's first shown. If the load fails, as it does in a
 * tab opened before a redeploy, it says to reload, rather than the whole page going blank.
 */
export function LazyPart({ children, loading = null }: LazyPartProps) {
  return (
    <ErrorBoundary
      fallback={
        <div className="error-banner" role="alert">
          This part of the page couldn&apos;t load. Reload the page and try again.
        </div>
      }
    >
      <Suspense fallback={loading}>{children}</Suspense>
    </ErrorBoundary>
  )
}
