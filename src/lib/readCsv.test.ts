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
    expect(decodeCsv(strays)).toContain('£2100.00')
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
