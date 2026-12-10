interface PageDropOverlayProps {
  shown: boolean
}

/**
 * Over the whole page while files are dragged over it (usePageDrop). The drag passes through it to
 * the page, and screen readers skip it: they add files with the drop box's button instead
 */
export function PageDropOverlay({ shown }: PageDropOverlayProps) {
  if (!shown) return null
  return (
    <div className="page-drop" aria-hidden="true">
      <div className="page-drop__frame">
        <p className="page-drop__text">Drop to add these files</p>
      </div>
    </div>
  )
}
