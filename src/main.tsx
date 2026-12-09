import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/global.css'
import { App } from './App'
import { savedVisits } from './lib/savedVisit'
import { isApiKeyGuide } from './lib/pages'

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Root element not found')

if (isApiKeyGuide(window.location.pathname)) openGuide(rootElement)
else openApp(rootElement)

function openGuide(root: HTMLElement): void {
  document.title = 'Get a Claude API key | WhoAteMyPaycheck'
  // Loaded on its own, so the app's first load doesn't carry it
  import('./components/ApiKeyGuide').then(
    ({ ApiKeyGuide }) => {
      createRoot(root).render(
        <StrictMode>
          <ApiKeyGuide />
        </StrictMode>,
      )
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
