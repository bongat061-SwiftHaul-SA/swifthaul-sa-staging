'use strict';
const fs = require('node:fs');
const path = require('node:path');
const sourceRoot = path.resolve(__dirname, '..');
const contentPath = path.join(sourceRoot, 'public', 'customer-guide-content.json');
const guide = JSON.parse(fs.readFileSync(contentPath, 'utf8'));
const outputDir = path.resolve(process.argv[2] || path.join(sourceRoot, 'public', 'customer-guide', 'downloads', 'v' + guide.version));

function ascii(value) {
  return String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-')
    .replace(/→/g, '->').replace(/·/g, '|').replace(/…/g, '...')
    .replace(/[^\x20-\x7E]/g, '');
}
function wrap(value, max = 92) {
  const words = ascii(value).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    if (!line) line = word;
    else if ((line + ' ' + word).length <= max) line += ' ' + word;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}
function esc(value) {
  return ascii(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}
function makePdf() {
  const pageRows = guide.pages.map((page, index) => {
    const rows = [];
    const add = (text, style = 'body') => wrap(text, style === 'heading' ? 84 : 92).forEach(line => rows.push({text:line,style}));
    add('SwiftHaul//SA', 'brand');
    if (index === 0) {
      add(guide.title, 'title');
      add(guide.subtitle, 'meta');
      add('VERSION ' + guide.version + ' | ' + guide.status.toUpperCase() + ' | SOUTH AFRICA', 'meta');
    } else {
      add('CUSTOMER GUIDE | VERSION ' + guide.version, 'meta');
    }
    add('', 'body');
    for (const section of page.sections) {
      add(section.heading, 'heading');
      for (const paragraph of section.paragraphs) {
        add(paragraph, 'body');
        add('', 'body');
      }
    }
    if (index === guide.pages.length - 1) {
      add('IMPORTANT', 'heading');
      add(guide.legalNote, 'note');
    }
    return rows;
  });

  const objects = [];
  const addObject = body => { objects.push(Buffer.from(body, 'binary')); return objects.length; };
  const catalogId = addObject('');
  const pagesId = addObject('');
  const regularId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const boldId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  const pageIds = [];
  pageRows.forEach((rows, index) => {
    let stream = 'BT\n';
    let y = 790;
    for (const row of rows) {
      const font = ['brand','title','heading'].includes(row.style) ? 'F2' : 'F1';
      const size = row.style === 'title' ? 19 : row.style === 'heading' ? 12 : row.style === 'brand' ? 12 : row.style === 'meta' ? 8 : row.style === 'note' ? 8 : 9;
      if (row.style === 'heading') y -= 4;
      stream += '/' + font + ' ' + size + ' Tf\n1 0 0 1 48 ' + y + ' Tm\n(' + esc(row.text) + ') Tj\n';
      y -= row.style === 'title' ? 27 : row.style === 'heading' ? 18 : 13;
    }
    if (y < 45) throw new Error('Customer guide content exceeds the two-page layout on page ' + (index + 1));
    stream += 'ET\nBT /F1 8 Tf 1 0 0 1 48 28 Tm (SwiftHaul//SA | Customer Guide | Version ' + esc(guide.version) + ' | Page ' + (index + 1) + ' of ' + pageRows.length + ') Tj ET';
    const streamBuffer = Buffer.from(stream, 'binary');
    const contentId = addObject('<< /Length ' + streamBuffer.length + ' >>\nstream\n' + stream + '\nendstream');
    const pageId = addObject('<< /Type /Page /Parent ' + pagesId + ' 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ' + regularId + ' 0 R /F2 ' + boldId + ' 0 R >> >> /Contents ' + contentId + ' 0 R >>');
    pageIds.push(pageId);
  });
  objects[catalogId - 1] = Buffer.from('<< /Type /Catalog /Pages ' + pagesId + ' 0 R >>','binary');
  objects[pagesId - 1] = Buffer.from('<< /Type /Pages /Kids [' + pageIds.map(id => id + ' 0 R').join(' ') + '] /Count ' + pageIds.length + ' >>','binary');
  const chunks = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n','binary')];
  const offsets = [0];
  let position = chunks[0].length;
  objects.forEach((object,index) => {
    offsets.push(position);
    const chunk = Buffer.concat([Buffer.from((index+1)+' 0 obj\n','binary'),object,Buffer.from('\nendobj\n','binary')]);
    chunks.push(chunk); position += chunk.length;
  });
  const xrefOffset = position;
  let xref = 'xref\n0 ' + (objects.length+1) + '\n0000000000 65535 f \n';
  offsets.slice(1).forEach(offset => { xref += String(offset).padStart(10,'0') + ' 00000 n \n'; });
  xref += 'trailer\n<< /Size ' + (objects.length+1) + ' /Root ' + catalogId + ' 0 R >>\nstartxref\n' + xrefOffset + '\n%%EOF\n';
  chunks.push(Buffer.from(xref,'binary'));
  return Buffer.concat(chunks);
}
if (!guide || guide.pages?.length !== 2 || !guide.version || !guide.legalNote) throw new Error('Customer Guide content must define a version, legal note and exactly two pages.');
fs.mkdirSync(outputDir,{recursive:true});
const outputPath = path.join(outputDir,'customer-guide.pdf');
fs.writeFileSync(outputPath,makePdf());
console.log('Generated version ' + guide.version + ' Customer Guide PDF: ' + outputPath);
