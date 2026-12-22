import {
  AlignmentType, Bookmark, BorderStyle, Document, Footer, HeadingLevel, InternalHyperlink, LevelFormat, Packer, PageNumber,
  Paragraph, Table, TableCell, TableLayoutType, TableRow, TextRun, WidthType, type ParagraphChild,
} from 'docx'
import type { Report, Span } from '../shared/report'

/** A4 with 2.2 cm margins, in twentieths of a point. */
const PAGE = { width: 11906, height: 16838 }
const MARGIN = 1247
const ACROSS = PAGE.width - 2 * MARGIN

const runs = (spans: Span[]): ParagraphChild[] => spans.map((s) =>
  typeof s === 'string' ? new TextRun(s)
    : 'bold' in s ? new TextRun({ text: s.bold, bold: true })
    : new InternalHyperlink({ anchor: `note_${s.ref}`, children: [new TextRun({ text: `[${s.ref}]`, style: 'Hyperlink' })] }))

/** The same report as the page shows, as a Word file people can edit. */
export async function toWord(report: Report): Promise<Blob> {
  const rule = { style: BorderStyle.SINGLE, size: 4, color: 'B8C2C6' }
  const none = { style: BorderStyle.NONE, size: 0, color: 'auto' }
  const children: (Paragraph | Table)[] = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(report.title)] }),
    new Paragraph({ style: 'Subtitle', children: [new TextRun(report.subtitle)] }),
  ]
  for (const b of report.blocks) {
    if (b.is === 'heading') {
      children.push(new Paragraph({ heading: b.level === 1 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2, pageBreakBefore: b.newPage, children: [new TextRun(b.text)] }))
    } else if (b.is === 'text') {
      children.push(new Paragraph({ children: runs(b.spans) }))
    } else if (b.is === 'list') {
      for (const spans of b.items) children.push(new Paragraph({ numbering: { reference: 'dots', level: 0 }, spacing: { after: 60 }, children: runs(spans) }))
    } else {
      const widths = b.widths.map((w) => Math.round((w / 100) * ACROSS))
      const cell = (i: number, content: ParagraphChild[], head = false) => new TableCell({
        width: { size: widths[i]!, type: WidthType.DXA },
        margins: { top: 50, bottom: 50, left: 70, right: 70 },
        ...(head && { shading: { fill: 'E8EDEE' } }),
        children: [new Paragraph({ spacing: { after: 0 }, children: content })],
      })
      children.push(new Paragraph({ style: 'Caption', keepNext: true, children: [new TextRun(b.caption)] }))
      children.push(new Table({
        width: { size: ACROSS, type: WidthType.DXA }, columnWidths: widths, layout: TableLayoutType.FIXED,
        borders: { top: rule, bottom: rule, insideHorizontal: rule, left: none, right: none, insideVertical: none },
        rows: [
          new TableRow({ tableHeader: true, cantSplit: true, children: b.head.map((h, i) => cell(i, [new TextRun({ text: h, bold: true })], true)) }),
          ...b.rows.map((row) => new TableRow({
            cantSplit: true,
            children: row.map((spans, i) => cell(i, b.numbered && i === 0
              ? [new Bookmark({ id: `note_${spans[0] as string}`, children: runs(spans) })]
              : runs(spans))),
          })),
        ],
      }))
      children.push(new Paragraph({ spacing: { after: 0, line: 160, lineRule: 'exact' }, children: [] }))
    }
  }
  const font = 'Arial'
  const file = new Document({
    title: report.title, description: report.subtitle, creator: 'Storywall',
    styles: {
      default: {
        document: { run: { font, size: 21, language: { value: 'en-GB' } }, paragraph: { spacing: { after: 120, line: 276 } } },
        title: { run: { font, size: 44, bold: true }, paragraph: { spacing: { after: 60 } } },
        heading1: { run: { font, size: 28, bold: true, color: '17262E' }, paragraph: { spacing: { before: 300, after: 100 }, keepNext: true } },
        heading2: { run: { font, size: 23, bold: true, color: '17262E' }, paragraph: { spacing: { before: 180, after: 60 }, keepNext: true } },
      },
      paragraphStyles: [
        { id: 'Subtitle', name: 'Subtitle', basedOn: 'Normal', run: { color: '4A5B64', size: 23 }, paragraph: { spacing: { after: 240 } } },
        { id: 'Caption', name: 'caption', basedOn: 'Normal', run: { color: '4A5B64', size: 19 }, paragraph: { spacing: { before: 120, after: 60 } } },
      ],
    },
    numbering: { config: [{ reference: 'dots', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 400, hanging: 260 } } } }] }] },
    sections: [{
      properties: { page: { size: PAGE, margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ size: 18, children: ['Page ', PageNumber.CURRENT, ' of ', PageNumber.TOTAL_PAGES] })] })] }) },
      children,
    }],
  })
  return Packer.toBlob(file)
}
