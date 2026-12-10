import { StrictMode } from 'react'
import type { ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/global.css'
import { App } from './App'
import { savedVisits } from './lib/savedVisit'
import { pageOf } from './lib/pages'

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Root element not found')

// Each guide is loaded on its own, so the app's first load doesn't carry it
switch (pageOf(window.location.pathname)) {
  case 'api-key':
    openGuide(
      rootElement,
      'Get a Claude API key',
      import('./components/ApiKeyGuide').then(({ ApiKeyGuide }) => <ApiKeyGuide />),
    )
    break
  case 'bank-files':
    openGuide(
      rootElement,
      'How to download your bank and card files',
      import('./components/BankFilesGuide').then(({ BankFilesGuide }) => <BankFilesGuide />),
    )
    break
  case 'app':
    openApp(rootElement)
}

function openGuide(root: HTMLElement, title: string, guide: Promise<ReactElement>): void {
  document.title = `${title} | WhoAteMyPaycheck`
  guide.then(
    (page) => {
      createRoot(root).render(<StrictMode>{page}</StrictMode>)
    },
    () => {
      root.textContent = "This page didn't load. Reload to try again."
    },
  )
}

function openApp(root: HTMLElement): void {
  // The visit kept from last time, read before the first render so the page opens on it. load()
  // never rejects: a browser that can't keep a visit gets an empty page that says so. One slow to
  // answer shows that the page is opening meanwhile
  const slow = setTimeout(() => {
    root.textContent = 'Opening…'
  }, 300)
  void savedVisits.load().then((saved) => {
    clearTimeout(slow)
    root.replaceChildren()
    createRoot(root).render(
      <StrictMode>
        <App saved={saved} />
      </StrictMode>,
    )
  })
}
