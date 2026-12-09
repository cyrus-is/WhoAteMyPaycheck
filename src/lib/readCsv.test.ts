import { describe, it, expect } from 'vitest'
import { decodeCsv, parseCsvText, readCsvFile } from './readCsv'

describe('decodeCsv', () => {
  it('reads UTF-8, UTF-16 with a byte-order mark, and otherwise Windows-1252', () => {
    expect(decodeCsv(new TextEncoder().encode('﻿CAFÉ'))).toBe('CAFÉ')
    expect(decodeCsv(new Uint8Array([0xff, 0xfe, 0x43, 0x00, 0xc9, 0x00]))).toBe('CÉ')
    expect(decodeCsv(new Uint8Array([0x43, 0x41, 0x46, 0xc9]))).toBe('CAFÉ')
  })

  it('keeps a file UTF-8 with a byte-order mark and a stray byte, or more stray bytes than accented letters', () => {
    const withMark = new Uint8Array([...new TextEncoder().encode('\ufeffDate,Description,Amount\n01/02/2024,CAFE,4.50\n'), 0x41, 0x92, 0x0a])
    expect(decodeCsv(withMark).startsWith('Date,')).toBe(true)
    const pound = new TextEncoder().encode('Date,Description,Amount\n01/02/2024,SALARY,£2100.00\n')
    const strays = new Uint8Array([...pound, 0x41, 0x92, 0x93, 0x94, 0x0a])
    // Read as Windows-1252, the UTF-8 £ would be Â£
    expect(decodeCsv(strays)).toContain('SALARY,£2100.00')
  })

  it("reads Windows-1252 when an accented capital and a curly quote happen to form valid UTF-8", () => {
    // CAFÉ’S, £ amounts: É’ is a valid UTF-8 pair (ɒ), each £ an invalid byte
    const ascii = (t: string) => [...t].map((c) => c.charCodeAt(0))
    const bytes = new Uint8Array([...ascii('Date,Description,Amount\n01/02/2024,CAF'), 0xc9, 0x92, ...ascii('S,'), 0xa3, ...ascii('4.50\n01/03/2024,BAKERY,'),
      0xa3, ...ascii('2.00\n01/04/2024,FUEL,'), 0xa3, ...ascii('17.25\n')])
    expect(decodeCsv(bytes)).toContain('CAFÉ’S,£4.50')
  })

  it('takes a header row it cannot read for a header row, not data', () => {
    expect(parseCsvText('Date,Payee Details,Amount\n01/02/2024,CORNER GROCER,1.00').noHeaderRow).toBeUndefined()
    expect(parseCsvText('01/02/2024,CORNER GROCER,82.15,,917.85\n01/05/2024,ACME PAYROLL,,2500.00,3417.85').noHeaderRow).toBe(true)
  })

  it('keeps a mostly UTF-8 file UTF-8 despite a stray byte', () => {
    const utf8 = new TextEncoder().encode('\ufeffDate,Description,Amount\n01/02/2024,CORNER CAFÉ,£4.50\n01/03/2024,BOOK NOOK,£12.00\n')
    const bytes = new Uint8Array([...utf8, 0x41, 0x92, 0x0a])
    const text = decodeCsv(bytes)
    expect(text.startsWith('Date,')).toBe(true)
    expect(text).toContain('CORNER CAFÉ,£4.50')
  })
})

describe('parseCsvText', () => {
  it('trims header names, names blank ones, and numbers repeated ones', () => {
    const { headers, rows } = parseCsvText(' Date ,Description,Reference,,Reference\n01/02/2024,GROCER,A1,,B2\n')
    expect(headers).toEqual(['Date', 'Description', 'Reference', 'Column 4', 'Reference (2)'])
    expect(rows).toEqual([{ Date: '01/02/2024', Description: 'GROCER', Reference: 'A1', 'Column 4': '', 'Reference (2)': 'B2' }])
  })

  it('keeps a file it cannot make sense of under its first row, for format detection to report', () => {
    expect(parseCsvText('Foo,Bar\n1,2\n').headers).toEqual(['Foo', 'Bar'])
  })
})

describe('readCsvFile', () => {
  it('reads a dropped file through the same path', async () => {
    const file = new File(['Account:,X\n\nDate,Description,Amount\n01/02/2024,GROCER,-5.00\n'], 'a.csv', { type: 'text/csv' })
    const { headers, rows } = await readCsvFile(file)
    expect(headers).toEqual(['Date', 'Description', 'Amount'])
    expect(rows).toHaveLength(1)
  })
})
