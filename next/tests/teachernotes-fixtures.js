// MADE-UP teacher sheets for tests/teachernotes.test.js and tests/songlist.test.js.
// Nobody's real lesson notes: the songs, the tips and the names are invented for the tests;
// only the SHAPE is the one a teacher's shared document has (a few headings, nested bullets,
// this week's work in red, some lines at the wrong level, loose lines between the lists).
'use strict';

const RED = '#980000', BLUE = '#1155cc';
// --- the pieces Google Docs puts on the clipboard -----------------------------------------
const span = (text, o = {}) => '<span style="font-size:11pt;font-family:Arial,sans-serif;color:' + (o.color || '#000000') +
  ';background-color:transparent;font-weight:' + (o.bold ? 700 : 400) + ';font-style:' + (o.italic ? 'italic' : 'normal') +
  ';font-variant:normal;text-decoration:' + (o.under ? 'underline' : 'none') +
  ';-webkit-text-decoration-skip:none;text-decoration-skip-ink:none;vertical-align:baseline;white-space:pre;white-space:pre-wrap;">' + text + '</span>';
const link = (href, text) => '<a href="' + href + '" style="text-decoration:none;">' + span(text, { color: BLUE, under: true }) + '</a>';
const para = (inner, o = {}) => '<p dir="ltr" style="line-height:1.38;' + (o.center ? 'text-align: center;' : '') + 'margin-top:0pt;margin-bottom:0pt;">' + inner + '</p>';
const item = (level, inner, o = {}) => '<li dir="ltr" style="list-style-type:' + ['disc', 'circle', 'square'][level % 3] +
  ';font-size:11pt;font-family:Arial,sans-serif;color:' + (o.color || '#000000') +
  ';background-color:transparent;font-weight:400;font-style:normal;font-variant:normal;text-decoration:none;vertical-align:baseline;white-space:pre;"' +
  (o.noAria ? '' : ' aria-level="' + (level + 1) + '"') + '><p dir="ltr" style="line-height:1.38;margin-top:0pt;margin-bottom:0pt;" role="presentation">' + inner + '</p></li>';

// THE SHEET, once: [kind, level, runs, opts]; a run = [text, {bold, under, italic, red, href}]
const SHEET = [
  ['p', 0, [['Sam Tester', {}]], { center: true }],
  ['gap'],
  ['p', 0, [['Technique & Theory', { bold: true, under: true }]]],
  ['li', 0, [['Resources', { href: 'https://example.org/resources' }]]],
  ['li', 0, [['Finger work', {}]]],
  ['li', 1, [['Five finger patterns', {}]]],
  ['li', 2, [['Keep the wrists loose', { italic: true }]]],
  ['li', 2, [['One key higher each day, start on C', { italic: true }]]],
  ['li', 0, [['Scales', {}]]],
  ['li', 1, [['Fingering chart', { href: 'https://example.org/scales' }]]],
  ['li', 0, [['Triads and arpeggios', {}]]],
  ['li', 1, [['Broken, then blocked', {}]]],
  ['li', 1, [['Left hand alone in C, F and G', {}]]],
  ['li', 0, [['Rhythm reading', { href: 'https://example.org/theory' }]]],
  ['gap'],
  ['p', 0, [['Current Projects', { bold: true, under: true }]]],
  ['li', 0, [['Practice Strategy:', { under: true }]]],
  ['li', 1, [['Count out loud', {}]]],
  ['li', 1, [['Two bars at a time, five clean repeats', {}]]],
  ['li', 1, [['Record one take and listen back', {}]]],
  ['li', 0, [['Improvisation', { bold: true, under: true, red: true }]], { red: true }],
  ['li', 1, [['Resources', { href: 'https://example.org/improv' }]]],
  ['li', 1, [['Make up a tune over the left hand pattern', {}]]],
  ['li', 0, [['Band Pieces', { bold: true, under: true, red: true }]], { red: true }],
  ['li', 1, [['Take On Me', { under: true }]]],
  ['li', 2, [['Riff = right hand alone until it is even', {}]]],
  ['li', 2, [['Fills:', {}]]],
  ['li', 3, [['Leave space after the second chorus', {}]]],
  ['li', 0, [['Dreams', { under: true }]]],                       // a song at the level of "Band Pieces": the sloppy indent
  ['li', 1, [['Intro: \u201csoft pad\u201d sound, hold each chord for two bars', {}]]],
  ['li', 1, [['Left hand:', {}]]],
  ['li', 2, [['F and G as octaves', {}]]],
  ['li', 2, [['thumb stays on middle C', {}]]],
  ['li', 2, [['C/E (E G C)', {}]]],
  ['li', 0, [['Air: La Femme d\u2019Argent', { under: true }]]],
  ['li', 1, [['CHORUS chords, two bars each:', {}]]],
  ['p', 0, [['Em7, A7/C#, Dmaj7, D(add9)', {}]]],                 // loose lines, not bullets
  ['p', 0, [['Em7, A7, F#m7, B7', {}]]],
  ['p', 0, [['(the last bar turns it around)', {}]]],
  ['li', 0, [['Ending = slow down over the last two bars', {}]]], // back at level 0, still that song's
  ['li', 0, [['Drum loop ', {}], ['here', { href: 'https://example.org/loop' }]]],
  ['gap'],
  ['p', 0, [['Goals', { bold: true, under: true }]]],
  ['li', 0, [['Play a full set with the band by June', {}]]],
  ['p', 0, [['Library', { bold: true, under: true }]]],
  ['li', 0, [['Chord chart folder', { href: 'https://example.org/folder' }]]]
];
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const runsHtml = runs => runs.map(r => r[1].href ? link(r[1].href, esc(r[0])) :
  span(esc(r[0]), { bold: r[1].bold, under: r[1].under, italic: r[1].italic, color: r[1].red ? RED : '' })).join('');

// 1. the clipboard: lists nested the Google way (a <ul> right inside a <ul>), aria-level on every item
function clipboard(o = {}) {
  let out = '', depth = -1;
  const close = to => { while (depth > to) { out += '</ul>'; depth--; } };
  SHEET.forEach(row => {
    if (row[0] === 'gap') { close(-1); out += '<br />'; return; }
    if (row[0] === 'p') { close(-1); out += para(runsHtml(row[2]), row[3] || {}); return; }
    while (depth < row[1]) { out += '<ul style="margin-top:0;margin-bottom:0;padding-inline-start:48px;">'; depth++; }
    close(row[1]);
    out += item(row[1], runsHtml(row[2]), { color: row[3] && row[3].red ? RED : '', noAria: o.noAria });
  });
  close(-1);
  return '<meta charset=\'utf-8\'><meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-0a1b2c3d-7fff-1234-5678-9abcdef01234">' + out + '</b>';
}
// 2. plain nested HTML as any editor writes it: the sub-list inside its <li>, tags for the styles, no aria-level
function nested() {
  let out = '', depth = -1;
  const tags = r => { let t = esc(r[0]); const s = r[1];
    if (s.href) return '<a href="' + s.href + '">' + t + '</a>';
    if (s.bold) t = '<strong>' + t + '</strong>'; if (s.italic) t = '<em>' + t + '</em>'; if (s.under) t = '<u>' + t + '</u>';
    if (s.red) t = '<font color="#cc0000">' + t + '</font>'; return t; };
  const close = to => { while (depth > to) { out += '</li>\n</ul>'; depth--; } };
  SHEET.forEach(row => {
    if (row[0] === 'gap') { close(-1); return; }
    if (row[0] === 'p') { close(-1); out += '\n<p' + (row[3] && row[3].center ? ' style="text-align:center"' : '') + '>' + row[2].map(tags).join('') + '\n'; return; }   // <p> never closed
    if (depth < row[1]) { while (depth < row[1]) { out += '\n<ul>\n<li>'; depth++; } }
    else { close(row[1]); out += '</li>\n<li>'; }
    out += row[2].map(tags).join('');
  });
  close(-1);
  return '<!DOCTYPE html><html><head><title>not a line</title><script>var x = "<li>not a line</li>";</script></head><body>' + out + '\n</body></html>';
}
// 3. the web page export: flat lists side by side, the level in the class name, every style in a <style> block
function exported() {
  let out = '', open = -1;
  const cls = s => ['c1'].concat(s.bold ? ['c2'] : [], s.under ? ['c3'] : [], s.italic ? ['c4'] : [], s.red ? ['c5'] : []).join(' ');
  const runs = rs => rs.map(r => r[1].href ? '<span class="c6"><a class="c7" href="' + r[1].href + '">' + esc(r[0]) + '</a></span>' :
    '<span class="' + cls(r[1]) + '">' + esc(r[0]) + '</span>').join('');
  const close = () => { if (open >= 0) { out += '</ul>'; open = -1; } };
  SHEET.forEach(row => {
    if (row[0] === 'gap') { close(); out += '<p class="c8"><span class="c1"></span></p>'; return; }
    if (row[0] === 'p') { close(); out += '<p class="c8' + (row[3] && row[3].center ? ' c9' : '') + '">' + runs(row[2]) + '</p>'; return; }
    if (open !== row[1]) { close(); out += '<ul class="c10 lst-kix_ab12cd34ef-' + row[1] + ' start">'; open = row[1]; }
    out += '<li class="c11 li-bullet-0">' + runs(row[2]) + '</li>';
  });
  close();
  return '<html><head><meta content="text/html; charset=UTF-8" http-equiv="content-type"><style type="text/css">' +
    'ul.lst-kix_ab12cd34ef-0{list-style-type:none}.lst-kix_ab12cd34ef-0>li:before{content:"\\0025cf  "}' +
    '.c1{color:#000000;font-weight:400;text-decoration:none;font-size:11pt;font-style:normal}.c2{font-weight:700}' +
    '.c3{-webkit-text-decoration-skip:none;text-decoration:underline;text-decoration-skip-ink:none}.c4{font-style:italic}' +
    '.c5{color:#980000}.c6{color:#1155cc;text-decoration:underline}.c7{color:inherit;text-decoration:inherit}' +
    '.c8{padding-top:0pt;text-align:left}.c9{text-align:center}.c10{padding:0;margin:0}.c11{padding-left:0pt}' +
    '</style></head><body class="c12 doc-content">' + out + '</body></html>';
}
// 4. lists side by side with nothing but a margin for the level (36 pt each)
function margins() {
  let out = '';
  const sty = s => (s.bold ? 'font-weight:bold;' : '') + (s.under ? 'text-decoration:underline;' : '') + (s.italic ? 'font-style:italic;' : '') + (s.red ? 'color:rgb(204, 0, 0);' : '');
  const runs = rs => rs.map(r => r[1].href ? '<a href="' + r[1].href + '">' + esc(r[0]) + '</a>' : '<span style="' + sty(r[1]) + '">' + esc(r[0]) + '</span>').join('');
  SHEET.forEach(row => {
    if (row[0] === 'gap') return;
    if (row[0] === 'p') out += '<p' + (row[3] && row[3].center ? ' style="text-align:center"' : '') + '>' + runs(row[2]) + '</p>';
    else out += '<ul><li style="margin-left:' + (36 * (row[1] + 1)) + 'pt">' + runs(row[2]) + '</li></ul>';
  });
  return '<div>' + out + '</div>';
}
// 5. Markdown / plain text: indented bullets (`unit` spaces or a tab per level), [red] where the color was
function markdown(o = {}) {
  const unit = o.unit == null ? '    ' : o.unit, mark = o.mark || '*';
  const runs = rs => rs.map(r => { const s = r[1]; let t = r[0].replace(/([*_])/g, '\\$1');
    if (s.href) return '[' + t + '](' + s.href + ')';
    if (s.italic) t = '*' + t + '*'; if (s.bold) t = '**' + t + '**'; return t; }).join('');
  return SHEET.map(row => {
    if (row[0] === 'gap') return '';
    const red = row[2].some(r => r[1].red) ? ' [red]' : '';
    if (row[0] === 'p') return (o.hash && row[2][0][1].bold ? '## ' + row[2][0][0] : runs(row[2])) + red + '\n';
    return unit.repeat(row[1]) + mark + ' ' + runs(row[2]) + red;
  }).join('\n') + '\n';
}

// what every one of them must be read as (red only where the shape can carry a color or a mark)
const EXPECT = {
  technique: [
    { skill: 'five', text: 'Five finger patterns: Keep the wrists loose', red: false },
    { skill: 'five', text: 'Five finger patterns: One key higher each day, start on C', red: false },
    { skill: 'scale', text: 'Scales: Fingering chart', red: false, href: 'https://example.org/scales' },
    { skill: 'chords', text: 'Triads and arpeggios: Broken, then blocked', red: false },
    { skill: 'chords', text: 'Triads and arpeggios: Left hand alone in C, F and G', red: false },
    { skill: 'theory', text: 'Rhythm reading', red: false, href: 'https://example.org/theory' },
    { skill: 'improv', text: 'Improvisation: Make up a tune over the left hand pattern', red: true }
  ],
  method: ['Count out loud', 'Two bars at a time, five clean repeats', 'Record one take and listen back'],
  songs: [
    { name: 'Take On Me', red: true, notes: [
      { text: 'Riff = right hand alone until it is even', chords: [] },
      { text: 'Fills: Leave space after the second chorus', chords: [] }] },
    { name: 'Dreams', red: true, notes: [
      { text: 'Intro: \u201csoft pad\u201d sound, hold each chord for two bars', chords: [] },
      { text: 'Left hand: F and G as octaves', chords: [] },
      { text: 'Left hand: thumb stays on middle C', chords: [] },
      { text: 'Left hand: C/E (E G C)', chords: ['C/E'] }] },
    { name: 'Air: La Femme d\u2019Argent', red: true, notes: [
      { text: 'CHORUS chords, two bars each: Em7, A7/C#, Dmaj7, D(add9)', chords: ['Em7', 'A7/C#', 'Dmaj7', 'D(add9)'] },
      { text: 'CHORUS chords, two bars each: Em7, A7, F#m7, B7', chords: ['Em7', 'A7', 'F#m7', 'B7'] },
      { text: 'CHORUS chords, two bars each: (the last bar turns it around)', chords: [] },
      { text: 'Ending = slow down over the last two bars', chords: [] },
      { text: 'Drum loop here', chords: [], href: 'https://example.org/loop' }] }
  ],
  rest: ['Sam Tester', 'Resources', 'Resources', 'Goals', 'Play a full set with the band by June', 'Library', 'Chord chart folder']
};

// --- flat sheets: no bullets at all ----------------------------------------------------------
const FLAT_GAPS = [
  'Sam Tester', '',
  'Theory / Technique', '',
  'Five finger patterns', 'Keep the wrists loose', 'One key higher each day, start on C', '',
  'Scales', 'G major and E minor, hands together', '',
  'Current Projects', '',
  'How to practice', 'Count out loud', 'Two bars at a time, five clean repeats', '',
  'take on me', 'Riff: right hand alone until it is even', 'Chorus: A, E, F#m, D', '',
  'Dreams', 'Soft pad in the intro, hold each chord for two bars', '',
  'Goals', 'Play a full set with the band by June'
].join('\n');
const FLAT_TIGHT = [
  'Technique',
  'Five finger patterns', 'Keep the wrists loose', 'One key higher each day, start on C',
  'Scales', 'G major and E minor, hands together',
  'Songs',
  'Practice routine', 'Count out loud', 'Two bars at a time, five clean repeats',
  'Take On Me', 'Riff: right hand alone until it is even', 'Chorus: A  E  F#m  D',
  'Clocks', 'Right hand pattern 3-3-2, keep it even',
  'Goals', 'Play a full set with the band by June'
].join('\n');

module.exports = { SHEET, EXPECT, clipboard, nested, exported, margins, markdown, FLAT_GAPS, FLAT_TIGHT };
