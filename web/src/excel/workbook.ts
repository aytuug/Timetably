import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { t } from '../language'

/** Just enough of the .xlsx format for this site: a zip archive of XML files, described in ECMA-376. */

export type Style = 'plain' | 'title' | 'header' | 'cell' | 'text'
export type Cell = { value: string | number; style?: Style } | undefined
export type Sheet = {
  name: string
  /** Column widths in characters. */
  widths: number[]
  rows: Cell[][]
  /** Zero-based [first row, first column, last row, last column]. */
  merges?: [number, number, number, number][]
  /** Height in points of rows that need more than one line. */
  heights?: Map<number, number>
  /** Rows after which a new printed page starts. */
  pageBreaks?: number[]
  /** This row stays in view, is printed on each page, and can filter those below it. */
  headerRow?: number
  filter?: boolean
  landscape?: boolean
  /** Drop-down lists: values, or the name of the sheet whose first column has them. */
  choices?: { column: number; values: string[] | { sheet: string } }[]
  /** Treat what people type as text, or Excel turns things like 2-1 into dates. */
  textColumns?: boolean
}

const STYLES: Style[] = ['plain', 'title', 'header', 'cell', 'text']
const LAST_CHOICE_ROW = 5000
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const RELATIONS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006'

const escape = (text: string) =>
  text
    // XML has no way at all to write most control characters.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function columnName(index: number): string {
  return (index >= 26 ? columnName(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + (index % 26))
}
const address = (row: number, column: number) => columnName(column) + (row + 1)
const quoted = (sheet: string) => `'${sheet.replace(/'/g, "''")}'`

export function writeWorkbook(sheets: Sheet[]): Uint8Array<ArrayBuffer> {
  const names = sheets.map((sheet, i) => {
    const defined = []
    if (sheet.filter && sheet.headerRow !== undefined) {
      const last = address(sheet.rows.length - 1, sheet.widths.length - 1).replace(/([A-Z]+)(\d+)/, '$$$1$$$2')
      defined.push(`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${escape(quoted(sheet.name))}!$A$${sheet.headerRow + 1}:${last}</definedName>`)
    }
    if (sheet.headerRow !== undefined) {
      const row = sheet.headerRow + 1
      defined.push(`<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${escape(quoted(sheet.name))}!$${row}:$${row}</definedName>`)
    }
    return defined.join('')
  }).join('')

  const files: Record<string, string> = {
    '[Content_Types].xml': `<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${RELATIONS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${MAIN}" xmlns:r="${RELATIONS}"><bookViews><workbookView/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${escape(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${names && `<definedNames>${names}</definedNames>`}</workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${PACKAGE}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${RELATIONS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${RELATIONS}/styles" Target="styles.xml"/></Relationships>`,
    // The formats in cellXfs are in the order of STYLES.
    'xl/styles.xml': `<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9D9D9"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${['left', 'right', 'top', 'bottom'].map(side => `<${side} style="thin"><color auto="1"/></${side}>`).join('')}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`,
  }
  sheets.forEach((sheet, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(sheet, i === 0)))
  const entries = Object.entries(files).map(([name, xml]) => [name, strToU8(XML + xml)] as const)
  return zipSync(Object.fromEntries(entries))
}

/** The order of the elements is fixed by the format; Excel calls the file damaged otherwise. */
function sheetXml(sheet: Sheet, selected: boolean): string {
  const { headerRow, merges = [], pageBreaks = [], choices = [] } = sheet
  const rows = sheet.rows.map((cells, r) => {
    const height = sheet.heights?.get(r)
    const content = cells.map((cell, c) => {
      if (!cell) return ''
      const start = `<c r="${address(r, c)}" s="${STYLES.indexOf(cell.style ?? 'plain')}"`
      if (typeof cell.value === 'number') return `${start}><v>${cell.value}</v></c>`
      if (!cell.value) return `${start}/>`
      // 32,767 is the most characters Excel allows in a cell.
      return `${start} t="inlineStr"><is><t xml:space="preserve">${escape(cell.value.slice(0, 32_767))}</t></is></c>`
    }).join('')
    return `<row r="${r + 1}"${height ? ` ht="${height}" customHeight="1"` : ''}>${content}</row>`
  }).join('')
  const pane = headerRow === undefined ? '' :
    `<pane ySplit="${headerRow + 1}" topLeftCell="A${headerRow + 2}" activePane="bottomLeft" state="frozen"/>`
  const lastColumn = columnName(sheet.widths.length - 1)

  return `<worksheet xmlns="${MAIN}">` +
    (sheet.landscape ? '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' : '') +
    `<sheetViews><sheetView${selected ? ' tabSelected="1"' : ''} workbookViewId="0">${pane}</sheetView></sheetViews>` +
    `<cols>${sheet.widths.map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"${sheet.textColumns ? ` style="${STYLES.indexOf('text')}"` : ''}/>`).join('')}</cols>` +
    `<sheetData>${rows}</sheetData>` +
    (sheet.filter && headerRow !== undefined ? `<autoFilter ref="A${headerRow + 1}:${lastColumn}${sheet.rows.length}"/>` : '') +
    (merges.length ? `<mergeCells count="${merges.length}">${merges.map(([r1, c1, r2, c2]) => `<mergeCell ref="${address(r1, c1)}:${address(r2, c2)}"/>`).join('')}</mergeCells>` : '') +
    (choices.length ? `<dataValidations count="${choices.length}">${choices.map(({ column, values }) => {
      const name = columnName(column)
      const list = Array.isArray(values) ? `"${values.join(',')}"` : `${quoted(values.sheet)}!$A$2:$A$${LAST_CHOICE_ROW}`
      return `<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="${t('Listede yok', 'Not in the list')}" error="${t('Listeden bir değer seç.', 'Choose a value from the list.')}" sqref="${name}2:${name}${LAST_CHOICE_ROW}"><formula1>${escape(list)}</formula1></dataValidation>`
    }).join('')}</dataValidations>` : '') +
    '<pageMargins left="0.5" right="0.5" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>' +
    (sheet.landscape ? '<pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/>' : '') +
    (pageBreaks.length ? `<rowBreaks count="${pageBreaks.length}" manualBreakCount="${pageBreaks.length}">${pageBreaks.map(r => `<brk id="${r + 1}" max="16383" man="1"/>`).join('')}</rowBreaks>` : '') +
    '</worksheet>'
}

export type ReadCell = string | number
/** Rows by their number in Excel, cells by column index. Formulas appear as the result Excel saved. */
export type ReadSheet = { name: string; rows: Map<number, Map<number, ReadCell>> }

/** @throws when the data is not an .xlsx file */
export function readWorkbook(data: Uint8Array): ReadSheet[] {
  const files = unzipSync(data, { filter: file => /\.(xml|rels)$/i.test(file.name) })
  const xml = (path: string) => {
    const file = files[path]
    if (!file) return undefined
    const document = new DOMParser().parseFromString(strFromU8(file), 'application/xml')
    if (document.getElementsByTagName('parsererror').length) throw new Error(`${path} is not XML`)
    return document
  }
  const all = (parent: Document | Element, name: string) => [...parent.getElementsByTagNameNS('*', name)]
  const textOf = (element: Element) =>
    all(element, 't').filter(t => t.parentElement?.localName !== 'rPh').map(t => t.textContent).join('')

  const workbook = xml('xl/workbook.xml')
  const relations = xml('xl/_rels/workbook.xml.rels')
  if (!workbook || !relations) throw new Error('Not a workbook')
  const targets = new Map(all(relations, 'Relationship').map(r => [r.getAttribute('Id'), r.getAttribute('Target')!]))
  const strings = xml('xl/sharedStrings.xml')
  const shared = strings ? all(strings, 'si').map(textOf) : []

  return all(workbook, 'sheet').map(sheet => {
    const id = [...sheet.attributes].find(a => a.localName === 'id' && a.namespaceURI)?.value ?? null
    const target = targets.get(id) ?? ''
    const document = xml(target.startsWith('/') ? target.slice(1) : 'xl/' + target)
    const rows: ReadSheet['rows'] = new Map()
    let row = 0
    for (const rowElement of document ? all(document, 'row') : []) {
      row = Number(rowElement.getAttribute('r') ?? row + 1)
      const cells = rows.get(row) ?? new Map<number, ReadCell>()
      let column = -1
      for (const cell of all(rowElement, 'c')) {
        const letters = cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0]
        column = letters ? [...letters].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : column + 1
        const raw = all(cell, 'v')[0]?.textContent ?? ''
        const type = cell.getAttribute('t') ?? 'n'
        const value =
          type === 's' ? (shared[Number(raw)] ?? '')
          : type === 'inlineStr' ? textOf(cell)
          : type === 'n' && raw !== '' ? Number(raw)
          : type === 'e' ? ''
          : raw
        if (value !== '') cells.set(column, value)
      }
      rows.set(row, cells)
    }
    return { name: sheet.getAttribute('name') ?? '', rows }
  })
}
