/** The address of the page on getting a Claude API key */
export const API_KEY_GUIDE_PATH = '/api-key'

/** The address of the page on downloading your bank and card files */
export const BANK_FILES_GUIDE_PATH = '/bank-files'

/** Which page a URL path opens: one of the guides, or the app for any other path */
export function pageOf(pathname: string): 'app' | 'api-key' | 'bank-files' {
  const path = pathname.replace(/\/+$/, '')
  if (path === API_KEY_GUIDE_PATH) return 'api-key'
  if (path === BANK_FILES_GUIDE_PATH) return 'bank-files'
  return 'app'
}
