const encoder = new TextEncoder()

export const safeDocumentFilename = (value, extension) => {
  const cleaned = String(value || 'Study Plan')
    .trim()
    // eslint-disable-next-line no-control-regex -- Strip filename control characters for safe downloads.
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/[. ]+$/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 100) || 'Study_Plan'
  return `${cleaned}.${extension}`
}

const downloadBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const xmlEscape = (text) => String(text)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&apos;')

const wordParagraph = (text, style = '') => {
  const styleXml = style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''
  return `<w:p>${styleXml}<w:r><w:t xml:space="preserve">${xmlEscape(text)}</w:t></w:r></w:p>`
}

const crc32 = (bytes) => {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  return (crc ^ 0xffffffff) >>> 0
}

const zipStored = (files) => {
  const localParts = []
  const centralParts = []
  let localOffset = 0
  const put16 = (view, offset, value) => view.setUint16(offset, value, true)
  const put32 = (view, offset, value) => view.setUint32(offset, value, true)

  for (const [name, content] of files) {
    const nameBytes = encoder.encode(name)
    const data = encoder.encode(content)
    const checksum = crc32(data)
    const localHeader = new Uint8Array(30 + nameBytes.length)
    const localView = new DataView(localHeader.buffer)
    put32(localView, 0, 0x04034b50)
    put16(localView, 4, 20)
    put16(localView, 6, 0x0800)
    put16(localView, 8, 0)
    put32(localView, 14, checksum)
    put32(localView, 18, data.length)
    put32(localView, 22, data.length)
    put16(localView, 26, nameBytes.length)
    localHeader.set(nameBytes, 30)
    localParts.push(localHeader, data)

    const centralHeader = new Uint8Array(46 + nameBytes.length)
    const centralView = new DataView(centralHeader.buffer)
    put32(centralView, 0, 0x02014b50)
    put16(centralView, 4, 20)
    put16(centralView, 6, 20)
    put16(centralView, 8, 0x0800)
    put16(centralView, 10, 0)
    put32(centralView, 16, checksum)
    put32(centralView, 20, data.length)
    put32(centralView, 24, data.length)
    put16(centralView, 28, nameBytes.length)
    put32(centralView, 42, localOffset)
    centralHeader.set(nameBytes, 46)
    centralParts.push(centralHeader)
    localOffset += localHeader.length + data.length
  }

  const centralSize = centralParts.reduce((total, part) => total + part.length, 0)
  const end = new Uint8Array(22)
  const endView = new DataView(end.buffer)
  put32(endView, 0, 0x06054b50)
  put16(endView, 8, files.length)
  put16(endView, 10, files.length)
  put32(endView, 12, centralSize)
  put32(endView, 16, localOffset)
  const chunks = [...localParts, ...centralParts, end]
  const archive = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0))
  let offset = 0
  for (const chunk of chunks) {
    archive.set(chunk, offset)
    offset += chunk.length
  }
  return archive
}

export const downloadStudyPlanDocx = (title, text) => {
  const lines = String(text || '').replace(/\r/g, '').split('\n')
  const paragraphs = [wordParagraph(title, 'Title')]
  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) {
      paragraphs.push('<w:p/>')
    } else if (/^#{1,6}\s/.test(line)) {
      paragraphs.push(wordParagraph(line.replace(/^#{1,6}\s*/, '').replaceAll('**', ''), 'Heading1'))
    } else if (/^[-*•]\s/.test(line)) {
      paragraphs.push(wordParagraph(`•  ${line.replace(/^[-*•]\s*/, '').replaceAll('**', '')}`))
    } else {
      paragraphs.push(wordParagraph(line.replaceAll('**', '')))
    }
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs.join('')}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`
  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:rPr><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="320"/></w:pPr><w:rPr><w:b/><w:color w:val="1D4ED8"/><w:sz w:val="36"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/></w:pPr><w:rPr><w:b/><w:color w:val="1E3A8A"/><w:sz w:val="28"/></w:rPr></w:style></w:styles>`
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`
  const relationships = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`
  const documentRelationships = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`
  const archive = zipStored([
    ['[Content_Types].xml', contentTypes],
    ['_rels/.rels', relationships],
    ['word/document.xml', documentXml],
    ['word/styles.xml', stylesXml],
    ['word/_rels/document.xml.rels', documentRelationships],
  ])
  downloadBlob(new Blob([archive], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), safeDocumentFilename(title, 'docx'))
}

const cp1252 = new Map([
  [0x20ac, 0x80], [0x201a, 0x82], [0x0192, 0x83], [0x201e, 0x84], [0x2026, 0x85], [0x2020, 0x86], [0x2021, 0x87],
  [0x02c6, 0x88], [0x2030, 0x89], [0x0160, 0x8a], [0x2039, 0x8b], [0x0152, 0x8c], [0x017d, 0x8e], [0x2018, 0x91],
  [0x2019, 0x92], [0x201c, 0x93], [0x201d, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97], [0x02dc, 0x98],
  [0x2122, 0x99], [0x0161, 0x9a], [0x203a, 0x9b], [0x0153, 0x9c], [0x017e, 0x9e], [0x0178, 0x9f],
])

const pdfHex = (text) => Array.from(String(text), (char) => {
  const point = char.codePointAt(0)
  const byte = point <= 0xff ? point : cp1252.get(point) ?? 0x3f
  return byte.toString(16).padStart(2, '0')
}).join('').toUpperCase()

const wrapPdfLine = (line, limit = 92) => {
  const words = line.split(/\s+/)
  const wrapped = []
  let current = ''
  for (const word of words) {
    if (!word) continue
    if ((current ? current.length + 1 : 0) + word.length > limit && current) {
      wrapped.push(current)
      current = word
    } else {
      current = current ? `${current} ${word}` : word
    }
  }
  wrapped.push(current)
  return wrapped
}

export const downloadDocumentPdf = (title, text) => {
  const bodyLines = String(text || '').replace(/\r/g, '').split('\n').flatMap(wrapPdfLine)
  const pages = []
  const linesPerPage = 48
  for (let index = 0; index < Math.max(1, bodyLines.length); index += linesPerPage) pages.push(bodyLines.slice(index, index + linesPerPage))

  const objects = []
  const pageIds = pages.map((_, index) => 4 + index * 2)
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>'
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
  pages.forEach((pageLines, index) => {
    const pageId = pageIds[index]
    const streamId = pageId + 1
    const content = [
      'BT',
      '/F1 18 Tf',
      '50 748 Td',
      `<${pdfHex(title)}> Tj`,
      '/F1 10 Tf',
      '0 -30 Td',
      ...pageLines.flatMap((line) => [`<${pdfHex(line)}> Tj`, '0 -14 Td']),
      'ET',
    ].join('\n')
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${streamId} 0 R >>`
    objects[streamId] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`
  })

  let pdf = '%PDF-1.4\n%AI-Tutor\n'
  const offsets = [0]
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = pdf.length
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`
  }
  const xrefOffset = pdf.length
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`
  for (let id = 1; id < objects.length; id += 1) pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`
  downloadBlob(new Blob([pdf], { type: 'application/pdf' }), safeDocumentFilename(title, 'pdf'))
}

export const downloadStudyPlanPdf = downloadDocumentPdf

export const downloadDocumentJpg = async (title, text) => {
  const width = 1400
  const margin = 88
  const contentWidth = width - margin * 2
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Could not prepare the JPG download.')

  const paragraphs = String(text || '').replace(/\r/g, '').split('\n')
  const rows = []
  const wrap = (value, font, lineHeight, kind = 'body') => {
    context.font = font
    const words = value.split(/\s+/)
    let current = ''
    for (const word of words) {
      if (!word) continue
      const next = current ? `${current} ${word}` : word
      if (current && context.measureText(next).width > contentWidth) {
        rows.push({ text: current, font, lineHeight, kind })
        current = word
      } else {
        current = next
      }
    }
    if (current) rows.push({ text: current, font, lineHeight, kind })
  }

  for (const rawLine of paragraphs) {
    const line = rawLine.trim()
    if (!line) {
      rows.push({ text: '', font: '22px Arial, sans-serif', lineHeight: 22, kind: 'spacer' })
    } else if (/^#{1,6}\s/.test(line)) {
      wrap(line.replace(/^#{1,6}\s*/, '').replaceAll('**', ''), 'bold 30px Arial, sans-serif', 44, 'heading')
    } else if (/^[-*•]\s/.test(line)) {
      wrap(`•  ${line.replace(/^[-*•]\s*/, '').replaceAll('**', '')}`, '24px Arial, sans-serif', 36)
    } else {
      wrap(line.replaceAll('**', ''), '24px Arial, sans-serif', 36)
    }
  }

  const titleFont = 'bold 48px Arial, sans-serif'
  context.font = titleFont
  const titleLines = []
  let currentTitle = ''
  for (const word of String(title || 'Study Plan').split(/\s+/)) {
    const next = currentTitle ? `${currentTitle} ${word}` : word
    if (currentTitle && context.measureText(next).width > contentWidth) {
      titleLines.push(currentTitle)
      currentTitle = word
    } else currentTitle = next
  }
  if (currentTitle) titleLines.push(currentTitle)

  const contentHeight = titleLines.length * 62 + 34 + rows.reduce((total, row) => total + row.lineHeight, 0)
  const height = margin * 2 + Math.max(0, contentHeight)
  if (height > 16000) throw new Error('This document is too long for a single JPG. Download it as a PDF instead.')
  canvas.width = width
  canvas.height = height
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  context.fillStyle = '#1d4ed8'
  context.fillRect(0, 0, width, 18)

  let y = margin
  context.font = titleFont
  context.fillStyle = '#0b1c43'
  for (const line of titleLines) {
    y += 56
    context.fillText(line, margin, y)
  }
  y += 28
  context.strokeStyle = '#cbd5e1'
  context.lineWidth = 2
  context.beginPath()
  context.moveTo(margin, y)
  context.lineTo(width - margin, y)
  context.stroke()
  y += 24

  for (const row of rows) {
    if (row.kind === 'spacer') {
      y += row.lineHeight
      continue
    }
    context.font = row.font
    context.fillStyle = row.kind === 'heading' ? '#1e3a8a' : '#1f2937'
    y += row.lineHeight
    context.fillText(row.text, margin, y)
  }

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.94))
  if (!blob) throw new Error('Could not create the JPG download.')
  downloadBlob(blob, safeDocumentFilename(title, 'jpg'))
}
