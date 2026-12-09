import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/global.css'
import { App } from './App'
import { savedVisits } from './lib/savedVisit'

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Root element not found')

// The visit kept from last time, read before the first render so the page opens on it. load()
// never rejects: a browser that can't keep a visit gets an empty page that says so
void savedVisits.load().then((saved) =>
  createRoot(rootElement).render(
    <StrictMode>
      <App saved={saved} />
    </StrictMode>,
  ),
)
