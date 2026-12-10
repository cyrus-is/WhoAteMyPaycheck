import type { ReactNode } from 'react'
import { HowItWorksModal } from './HowItWorksModal'
import { PageDropOverlay } from './PageDropOverlay'

interface AppFrameProps {
  /** The welcome, or the loaded view */
  children: ReactNode
  howItWorks: boolean
  onCloseHowItWorks: () => void
  /** Files are being dragged over the page (usePageDrop) */
  dragging: boolean
}

/**
 * Around the welcome and the loaded view alike. How it works and the drop overlay are drawn here,
 * so they stay as they are when the files load and one view gives way to the other
 */
export function AppFrame({ children, howItWorks, onCloseHowItWorks, dragging }: AppFrameProps) {
  return (
    <div className="app">
      {children}
      <HowItWorksModal open={howItWorks} onClose={onCloseHowItWorks} />
      <PageDropOverlay shown={dragging} />
    </div>
  )
}
