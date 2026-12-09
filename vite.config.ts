import { defineConfig } from 'vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Where the build will be served. index.html's link previews name it, and a preview needs a full
 * address. Production's unless SITE_URL is set: CI sets staging's, since its builds deploy there.
 */
const site = new URL(process.env.SITE_URL || 'https://whoatemypaycheck.com')
const siteUrl = site.origin + site.pathname.replace(/\/+$/, '')

/** Writes the site's address in for %SITE_URL% in index.html, before Vite's own %…% replacement */
function siteUrlInHtml(): Plugin {
  return {
    name: 'site-url',
    transformIndexHtml: { order: 'pre', handler: (html) => html.replaceAll('%SITE_URL%', siteUrl) },
  }
}

export default defineConfig({
  plugins: [react(), siteUrlInHtml()],
})
