/**
 * The fixed subcategories of each category: the list Claude picks from, and what
 * the chart opens a category into. Kept apart from categorize.ts, which loads the Anthropic SDK,
 * so the chart can use it without the SDK reaching the first-load bundle.
 */
export const SUBCATEGORY_TAXONOMY: Record<string, string[]> = {
  Housing:       ['Rent/Mortgage', 'Utilities', 'Internet/Cable', 'Phone Bill', 'Insurance'],
  Childcare:     ['Daycare', 'Preschool', 'After School', 'Summer Camp', 'Nanny/Babysitter'],
  Education:     ['Tuition', 'Student Loan', 'Tutoring', 'Online Course', 'Test Prep'],
  Groceries:     ['Supermarket', 'Warehouse Club', 'Grocery Delivery', 'Specialty Food'],
  Dining:        ['Restaurant', 'Coffee Shop', 'Food Delivery', 'Fast Food', 'Bar'],
  Transport:     ['Gas Station', 'Rideshare', 'Parking', 'Public Transit', 'Auto Insurance'],
  Travel:        ['Flight', 'Hotel', 'Vacation Rental', 'Car Rental'],
  Shopping:      ['Online Retail', 'Department Store', 'Electronics', 'Clothing'],
  Entertainment: ['Concert/Event', 'Movies/Theater', 'Nightlife', 'Gaming'],
  Health:        ['Pharmacy', 'Doctor/Medical', 'Dentist', 'Vision', 'Gym'],
  Subscriptions: ['Streaming', 'Software/SaaS', 'News/Media', 'Cloud Storage'],
  Income:        ['Payroll', 'Freelance', 'Interest', 'Tax Refund', 'Other Income'],
  Other:         ['Other', 'Peer Payment', 'Card Payment', 'Donation', 'Gifts'],
  Transfer:      ['Transfer'],
}

/**
 * The parts a category can be split into, to pick from: its fixed list, less the category's own
 * name, which stands for none ("Other" in Other, "Transfer" in Transfer). None for a category
 * with no list, or no part but its own name
 */
export function subcategoriesOf(category: string): string[] {
  return (SUBCATEGORY_TAXONOMY[category] ?? []).filter((part) => part !== category)
}

/**
 * A subcategory as the fixed list names it: unchanged if it's on the category's list, matched
 * case-insensitively, or else the category's own name, the list's stand-in for "other". A
 * category with no list keeps the subcategory as it is.
 */
export function normalizeSubcategory(category: string, subcategory: string): string {
  const allowed = SUBCATEGORY_TAXONOMY[category]
  if (!allowed) return subcategory
  if (allowed.includes(subcategory)) return subcategory
  const lower = subcategory.toLowerCase()
  return allowed.find((s) => s.toLowerCase() === lower) ?? category
}
