/** The address of the page on getting a Claude API key */
export const API_KEY_GUIDE_PATH = '/api-key'

/** Whether a URL path is the API key guide's rather than the app's. Any other path is the app. */
export function isApiKeyGuide(pathname: string): boolean {
  return pathname.replace(/\/+$/, '') === API_KEY_GUIDE_PATH
}
