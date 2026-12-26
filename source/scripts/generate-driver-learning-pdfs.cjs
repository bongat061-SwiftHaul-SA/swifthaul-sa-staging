'use strict';
const fs = require('node:fs');
const path = require('node:path');

const sourceRoot = path.resolve(__dirname, '..');
const learningFile = path.join(sourceRoot, 'apps', 'driver', 'public', 'learning-centre.js');
const defaultOutput = path.join(sourceRoot, 'apps', 'driver', 'public', 'learning-centre', 'downloads', 'v1.0.0');
const outputDir = path.resolve(process.argv[2] || defaultOutput);
const version = process.env.DRIVER_LEARNING_COURSE_VERSION || '1.0.0';
const source = fs.readFileSync(learningFile, 'utf8');
const match = source.match(/const modules=(\[\[.*?\]\]);\s*const intro=/s);
if (!match) throw new Error('Could not locate the canonical eight-module Learning Centre catalogue.');
const modules = JSON.parse(match[1]);
if (modules.length !== 8 || modules.some((module) => module.length !== 5)) {
  throw new Error('The Learning Centre catalogue must contain exactly eight five-field modules.');
}

function ascii(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘]/g, "'").replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-').replace(/→/g, '->')
    .replace(/·/g, '|').replace(/…/g, '...')
    .replace(/[^\x20-\x7E]/g, '');
}
function wrap(value, max = 88) {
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
function escapePdf(value) {
  return ascii(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}
function makePdf(title, subtitle, sections) {
  const lines = [];
  const add = (value, style = 'body') => {
    for (const line of wrap(value, style === 'heading' ? 76 : 88)) lines.push({ text: line, style });
  };
  add('SwiftHaul//SA', 'brand');
  add(title, 'title');
  add(subtitle, 'meta');
  add('COURSE VERSION ' + version + ' | DRAFT LEARNING REFERENCE', 'meta');
  add('', 'body');
  for (const section of sections) {
    add(section.heading, 'heading');
    for (const paragraph of section.paragraphs) {
      add(paragraph, 'body');
      add('', 'body');
    }
  }
  add('IMPORTANT', 'heading');
  add('This downloadable file is a draft learning reference only. Downloading, printing or reading it does not record course completion, constitute a qualification, or unlock driver eligibility. Completion is recorded only through the authenticated SwiftHaul Driver Learning Centre after the course is formally published.', 'body');

  const pageLines = [];
  let page = [];
  for (const line of lines) {
    if (page.length >= 48) { pageLines.push(page); page = []; }
    page.push(line);
  }
  if (page.length) pageLines.push(page);

  const objects = [];
  const addObject = (body) => { objects.push(Buffer.from(body, 'binary')); return objects.length; };
  const catalogId = addObject('');
  const pagesId = addObject('');
  const regularFontId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const boldFontId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  const pageIds = [];
  pageLines.forEach((pageRows, pageIndex) => {
    let stream = 'BT\n';
    let y = 790;
    for (const row of pageRows) {
      const font = row.style === 'title' || row.style === 'heading' || row.style === 'brand' ? 'F2' : 'F1';
      const size = row.style === 'title' ? 18 : row.style === 'heading' ? 12 : row.style === 'brand' ? 11 : row.style === 'meta' ? 8 : 9;
      if (row.style === 'heading') y -= 5;
      stream += '/' + font + ' ' + size + ' Tf\n1 0 0 1 48 ' + y + ' Tm\n(' + escapePdf(row.text) + ') Tj\n';
      y -= row.style === 'title' ? 26 : row.style === 'heading' ? 18 : 14;
    }
    stream += 'ET\n';
    stream += 'BT /F1 8 Tf 1 0 0 1 48 28 Tm (SwiftHaul//SA | Driver Learning Centre | Version ' + escapePdf(version) + ' | Page ' + (pageIndex + 1) + ' of ' + pageLines.length + ') Tj ET';
    const streamBuffer = Buffer.from(stream, 'binary');
    const contentId = addObject('<< /Length ' + streamBuffer.length + ' >>\nstream\n' + stream + '\nendstream');
    const pageId = addObject('<< /Type /Page /Parent ' + pagesId + ' 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ' + regularFontId + ' 0 R /F2 ' + boldFontId + ' 0 R >> >> /Contents ' + contentId + ' 0 R >>');
    pageIds.push(pageId);
  });
  objects[catalogId - 1] = Buffer.from('<< /Type /Catalog /Pages ' + pagesId + ' 0 R >>', 'binary');
  objects[pagesId - 1] = Buffer.from('<< /Type /Pages /Kids [' + pageIds.map((id) => id + ' 0 R').join(' ') + '] /Count ' + pageIds.length + ' >>', 'binary');

  const chunks = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'binary')];
  const offsets = [0];
  let position = chunks[0].length;
  objects.forEach((object, index) => {
    offsets.push(position);
    const chunk = Buffer.concat([Buffer.from((index + 1) + ' 0 obj\n', 'binary'), object, Buffer.from('\nendobj\n', 'binary')]);
    chunks.push(chunk);
    position += chunk.length;
  });
  const xrefOffset = position;
  let xref = 'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n';
  offsets.slice(1).forEach((offset) => { xref += String(offset).padStart(10, '0') + ' 00000 n \n'; });
  xref += 'trailer\n<< /Size ' + (objects.length + 1) + ' /Root ' + catalogId + ' 0 R >>\nstartxref\n' + xrefOffset + '\n%%EOF\n';
  chunks.push(Buffer.from(xref, 'binary'));
  return Buffer.concat(chunks);
}

fs.mkdirSync(outputDir, { recursive: true });
const handbookSections = modules.map((m, i) => ({
  heading: 'MODULE ' + String(i + 1).padStart(2, '0') + ' - ' + m[1],
  paragraphs: ['Learning objective: ' + m[2], 'Core rules: ' + m[3], 'Practical scenario: ' + m[4], 'Read-and-understood acknowledgement: I confirm that I have read and understood this module and will follow its requirements.'],
}));
const files = [{ name: 'driver-learning-handbook.pdf', title: 'Driver Learning Handbook', subtitle: 'Eight mandatory learning modules', sections: handbookSections }];
modules.forEach((m, i) => files.push({
  name: 'module-' + String(i + 1).padStart(2, '0') + '-' + m[0] + '.pdf',
  title: 'Module ' + String(i + 1).padStart(2, '0') + ' - ' + m[1],
  subtitle: 'SwiftHaul//SA Driver Learning Centre',
  sections: [{ heading: 'LEARNING OBJECTIVE', paragraphs: [m[2]] }, { heading: 'CORE RULES', paragraphs: [m[3]] }, { heading: 'PRACTICAL SCENARIO', paragraphs: [m[4]] }, { heading: 'READ AND UNDERSTOOD', paragraphs: ['I confirm that I have read and understood this module and will follow its safety, customer, payment, privacy and operational requirements.'] }],
}));
for (const file of files) fs.writeFileSync(path.join(outputDir, file.name), makePdf(file.title, file.subtitle, file.sections));
console.log('Generated ' + files.length + ' version ' + version + ' Driver Learning Centre PDFs in ' + outputDir);
