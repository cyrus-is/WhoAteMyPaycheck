/** A bank or card issuer, and where on its website to download a CSV file of an account's transactions */
export interface BankFileSteps {
  name: string
  /** One to three short sentences, in the website's own words for its buttons and menus */
  steps: string
}

/**
 * Steps for some of the largest US banks and card issuers, each taken from that bank's own help
 * pages as they read on December 9, 2026. A bank whose current steps its own site doesn't give
 * (some keep them behind sign-in) is left out, rather than described from elsewhere.
 */
export const BANK_FILE_STEPS: readonly BankFileSteps[] = [
  {
    // americanexpress.com/us/customer-service/faq.transaction-billing-statements-history.html
    name: 'American Express',
    steps:
      'Sign in to your online account and open your transaction history, which goes back two years. Download it as a CSV file, not Excel or PDF.',
  },
  {
    // usbank.com/customer-service/knowledge-base/KB0069323.html
    name: 'U.S. Bank',
    steps:
      'Open the account, then select the download icon at the upper right of the Transactions tile. Choose the dates and Spreadsheet (.CSV), then select Download. It goes back up to three years.',
  },
  {
    // wellsfargo.com/help/online-banking/activity-faqs/
    name: 'Wells Fargo',
    steps:
      'Sign on to Wells Fargo Online and choose Download Account Activity under the Accounts tab. Pick the account and the From and To dates, choose Comma Delimited (ASCII, Spreadsheet), then Download. Credit card history goes back up to 90 days.',
  },
]
