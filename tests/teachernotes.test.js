// Pure Node: the teacher's notes reader (js/teachernotes.js, SLTeacherNotes.parse).
//
// Why (the owner, 2026-12-31: "update the learning tools from [my teacher's] google doc ...
// skills and specifics as separate things ... technique and song are separate"): the person
// pastes the teacher's shared document; the reader sorts it into skills (technique), how to
// practice (method), songs with their notes, and the rest. Practice > Today shows the lanes.
//
// EVERY SHEET HERE IS MADE UP (tests/teachernotes-fixtures.js): invented songs, tips and names
// in the shape a teacher's document has. No real person's lesson notes belong in this repo.
//
//   N1  the sheet as Google Docs puts it on the clipboard: the whole result, line by line
//   N2  the same sheet in four other kinds of HTML reads the same
//   N3  the same sheet as Markdown / plain text with indented bullets reads the same
//   N4  flat sheets: no bullets, with and without blank lines
//   N5  one-level bullets under title lines, bullets only, bullet headings, a homework box
//   N6  red = this week: which colors count, what a red line hands on
//   N7  chord lists: what is one and what is not
//   N8  skills by their words
//   N9  links, struck lines, the same song twice, HTML and text together
//   N10 odd input never throws
const T = require('../js/teachernotes.js');
const F = require('./teachernotes-fixtures.js');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = x => JSON.stringify(x);
// the first lines that differ between two results, for a failure message
function firstDiff(got, exp) {
  for (const k of ['technique', 'method', 'songs', 'rest']) {
    const a = got[k] || [], b = exp[k] || [];
    for (let i = 0; i < Math.max(a.length, b.length); i++) if (J(a[i]) !== J(b[i])) return k + '[' + i + ']: got ' + J(a[i]) + ' want ' + J(b[i]);
  }
  return '';
}
function same(got, exp, msg) { const d = firstDiff(got, exp); ok(!d, msg + (d ? ' :: ' + d : '')); }
const brief = r => ({ t: r.technique.map(x => x.skill + '|' + x.text + (x.red ? '|red' : '')), m: r.method,
  s: r.songs.map(x => [x.name + (x.red ? '|red' : ''), x.notes.map(n => n.text + (n.chords.length ? ' [' + n.chords.join(' ') + ']' : ''))]), r: r.rest });
const own = { own: true };   // Node has no DOMParser anyway; suite songlist compares the two readers in a browser

console.log('N1 the clipboard HTML of a made-up sheet');
{
  const html = F.clipboard(), r = T.parse({ html }, own);
  ok(html.length > 20000 && /docs-internal-guid/.test(html) && /aria-level="4"/.test(html), 'the fixture is clipboard-sized HTML with the wrapper <b> and four levels: ' + html.length + ' characters');
  same({ technique: r.technique }, { technique: F.EXPECT.technique }, 'skills: seven notes, each with its parent as context and its skill');
  ok(J(r.technique.map(x => x.skill)) === J(['five', 'five', 'scale', 'chords', 'chords', 'theory', 'improv']), 'the skills in order: ' + r.technique.map(x => x.skill).join(' '));
  ok(J(r.method) === J(F.EXPECT.method), 'how to practice: the three lines under "Practice Strategy:": ' + J(r.method));
  ok(J(r.songs.map(s => s.name)) === J(['Take On Me', 'Dreams', 'Air: La Femme d\u2019Argent']), 'three songs, "Artist: Title" keeps both, "Band Pieces" is no song: ' + J(r.songs.map(s => s.name)));
  ok(r.songs.every(s => s.red === true), 'every song is this week\'s: one under the red "Band Pieces", two at its level after it (the sloppy indent)');
  same({ songs: [r.songs[0]] }, { songs: [F.EXPECT.songs[0]] }, 'song 1: a note, and "Fills: Leave space ..." for the line under a parent');
  same({ songs: [r.songs[1]] }, { songs: [F.EXPECT.songs[1]] }, 'song 2: three lines under "Left hand:", the slash chord found');
  same({ songs: [r.songs[2]] }, { songs: [F.EXPECT.songs[2]] }, 'song 3: the loose chord lines under their label, the remark, and the two bullets back at level 0');
  ok(J(r.rest) === J(F.EXPECT.rest), 'the rest: the title, bare links, Goals and Library with their lines: ' + J(r.rest));
  ok(r.technique[6].red === true && r.technique.slice(0, 6).every(x => x.red === false), 'the red "Improvisation" is one skill note marked this week; the black skills are not');
  ok(!r.technique.some(x => x.text === 'Sam Tester') && !r.songs.some(s => s.name === 'Sam Tester'), 'the centered title is neither a skill nor a song');
  const ls = T._lines({ html }, own);
  ok(ls.filter(x => x.li).length === 35 && Math.max.apply(null, ls.map(x => x.level)) === 3, 'read as 35 bullets, the deepest at level 3: ' + ls.filter(x => x.li).length);
  const para = ls.filter(x => !x.li).map(x => x.text);
  ok(para.indexOf('Em7, A7/C#, Dmaj7, D(add9)') >= 0 && para.indexOf('(the last bar turns it around)') >= 0, 'the loose lines between the lists are paragraphs, not bullets');
  const head = ls.find(x => x.text === 'Technique & Theory'), song = ls.find(x => x.text === 'Dreams'), tip = ls.find(x => x.text === 'Keep the wrists loose');
  ok(head && head.bold && head.under && !head.red, 'a heading reads bold and underlined (the wrapper <b style="font-weight:normal"> makes nothing bold)');
  ok(song && song.under && !song.bold && tip && tip.ital && !tip.bold && !tip.under, 'a song title reads underlined, a tip italic, neither bold');
  const lk = ls.find(x => x.text === 'Fingering chart'), part = ls.find(x => x.text === 'Drum loop here');
  ok(lk && lk.link && !lk.under && lk.href === 'https://example.org/scales', 'a link line: link, its address, and its underline is not a title\'s underline');
  ok(part && part.hasLink && !part.link, 'a line with a link in it is not a bare link');
}

console.log('N2 the same sheet in other HTML');
{
  same(T.parse({ html: F.clipboard({ noAria: true }) }, own), F.EXPECT, 'Google\'s nesting without aria-level: the levels come from the lists');
  const nested = F.nested();
  same(T.parse({ html: nested }, own), F.EXPECT, 'plain nested lists (<strong> <em> <u> <font color>, <p> never closed, <li> closed late)');
  ok(!J(T.parse({ html: nested }, own)).includes('not a line'), 'what stands in <title> and <script> is not read');
  same(T.parse({ html: F.exported() }, own), F.EXPECT, 'the web page export: lists side by side, the level in the class name, styles in a <style> block');
  same(T.parse({ html: F.margins() }, own), F.EXPECT, 'lists side by side with only a left margin for the level (36 pt each)');
  same(T.parse({ html: F.clipboard().replace(/ /g, '&nbsp;').replace(/&nbsp;(style|dir|href|id|aria-level|role|charset)=/g, ' $1=') }, own), F.EXPECT, 'every space in the text as &nbsp;');
}

console.log('N3 the same sheet as Markdown / plain text');
{
  const md = F.markdown();
  ok(/^\* \[Resources\]\(https:/m.test(md) && /^ {8}\* \*Keep the wrists loose\*$/m.test(md) && /Band Pieces\*\* \[red\]/.test(md), 'the fixture: "* " bullets, four spaces a level, [red] where the color was');
  same(T.parse({ text: md }), F.EXPECT, 'four spaces a level');
  same(T.parse({ text: F.markdown({ unit: '  ' }) }), F.EXPECT, 'two spaces a level');
  same(T.parse({ text: F.markdown({ unit: '\t', mark: '-' }) }), F.EXPECT, 'a tab a level and "- " bullets');
  same(T.parse({ text: F.markdown({ unit: '   ', hash: true }) }), F.EXPECT, 'three spaces a level and "## " headings');
  same(T.parse(md), F.EXPECT, 'a bare string is read as text');
  same(T.parse({ text: md.replace(/\n/g, '\r\n') }), F.EXPECT, 'Windows line ends');
}

console.log('N4 flat sheets');
{
  const a = brief(T.parse({ text: F.FLAT_GAPS }));
  ok(J(a.t) === J(['five|Five finger patterns: Keep the wrists loose', 'five|Five finger patterns: One key higher each day, start on C', 'scale|Scales: G major and E minor, hands together']),
    'blank lines between blocks: a block\'s first short line is the title of its lines: ' + J(a.t));
  ok(J(a.m) === J(['Count out loud', 'Two bars at a time, five clean repeats']), 'the lines under "How to practice" are how to practice: ' + J(a.m));
  ok(J(a.s) === J([['take on me', ['Riff: right hand alone until it is even', 'Chorus: A, E, F#m, D [A E F#m D]']], ['Dreams', ['Soft pad in the intro, hold each chord for two bars']]]),
    'two songs with their notes (a title in small letters too), the chords read: ' + J(a.s));
  ok(J(a.r) === J(['Sam Tester', 'Goals', 'Play a full set with the band by June']), 'the name on top and the goals are the rest: ' + J(a.r));
  const b = brief(T.parse({ text: F.FLAT_TIGHT }));
  ok(J(b.t) === J(a.t), 'no blank lines at all: the skills read the same (a tip after a title is not the next title)');
  ok(J(b.m) === J(a.m), '... under "Practice routine" too: "Count out loud" stays a way to practice, the song title after it ends the list');
  ok(J(b.s) === J([['Take On Me', ['Riff: right hand alone until it is even', 'Chorus: A E F#m D [A E F#m D]']], ['Clocks', ['Right hand pattern 3-3-2, keep it even']]]),
    '... a Title Case line and a one-word line are songs; chords typed with spaces after a label are a chord list: ' + J(b.s));
  ok(J(b.r) === J(['Goals', 'Play a full set with the band by June']), '... Goals is the rest');
}

console.log('N5 other outlines');
{
  let r = brief(T.parse('Songs\n\nClocks\n- right hand pattern, keep it even\n- left hand octaves\n\nYellow\n- intro chords: C, G, Am, F\n\nTechnique\n\nScales\n- G major hands together\n'));
  ok(J(r.s) === J([['Clocks', ['right hand pattern, keep it even', 'left hand octaves']], ['Yellow', ['intro chords: C, G, Am, F [C G Am F]']]]) && J(r.t) === J(['scale|Scales: G major hands together']),
    'title lines over one-level bullets: the title is their parent: ' + J(r));
  r = brief(T.parse('- Scales: G major hands together\n- Arpeggios in C\n- Clocks\n  - right hand pattern\n  - Bridge: Am - F - C - G\n- Yellow\n  - intro\n'));
  ok(J(r.t) === J(['scale|Scales: G major hands together', 'chords|Arpeggios in C']) && J(r.s) === J([['Clocks', ['right hand pattern', 'Bridge: Am - F - C - G [Am F C G]']], ['Yellow', ['intro']]]),
    'no headings: a line that names a skill is a skill, a title with lines under it is a song: ' + J(r));
  r = brief(T.parse('- Technique\n  - Scales\n    - G major\n  - Sight reading: page 12\n- Songs [red]\n  - Clocks\n    - right hand\n  - Yellow\n- Goals\n  - grade 3 by May\n'));
  ok(J(r.t) === J(['scale|Scales: G major', 'theory|Sight reading: page 12']) && J(r.s) === J([['Clocks|red', ['right hand']], ['Yellow|red', []]]) && J(r.r) === J(['Goals', 'grade 3 by May']),
    'sections as top bullets ("- Technique", "- Songs", "- Goals"); a red section makes its songs this week\'s: ' + J(r));
  r = brief(T.parse('**Homework**\n- Scales: C major, two octaves\n- Clocks\n    - bars 1-8 hands together\n- Practice tips: count out loud\n'));
  ok(J(r.t) === J(['scale|Scales: C major, two octaves']) && J(r.s) === J([['Clocks', ['bars 1-8 hands together']]]) && J(r.m) === J(['count out loud']),
    'a "Homework" box is only a box; "Practice tips: count out loud" is how to practice: ' + J(r));
  r = brief(T.parse('## Repertoire\n\n__Night Train__\n* left hand: walking bass in F\n\nplay it with the record\n\n__Morning Song__\n* bars 9 to 16\n'));
  ok(J(r.s) === J([['Night Train', ['left hand: walking bass in F', 'play it with the record']], ['Morning Song', ['bars 9 to 16']]]),
    'a loose line after a song\'s bullets belongs to that song; a bold title line over bullets starts the next: ' + J(r.s));
  r = brief(T.parse('# Warm-ups\n\n1. Five finger pattern in C, D and E\n2. Contrary motion scale\n3. Triads: root, first, second\n'));
  ok(J(r.t) === J(['five|Five finger pattern in C, D and E', 'scale|Contrary motion scale', 'chords|Triads: root, first, second']), 'a numbered list under "Warm-ups": ' + J(r.t));
  r = brief(T.parse('Technique\n- Five finger patterns\n- Keep the wrists loose\n- Scales\n- G major hands together\nSongs\n- Clocks\n- right hand pattern\n- Yellow\n'));
  ok(J(r.t) === J(['five|Five finger patterns', 'other|Keep the wrists loose', 'scale|Scales', 'other|G major hands together']) && J(r.s) === J([['Clocks', ['right hand pattern']], ['Yellow', []]]),
    'bullets typed side by side stay side by side (no line is made the parent of the next): ' + J(r));
  r = brief(T.parse('- **Clocks**\n- right hand pattern\n- left hand octaves\n- **Yellow**\n- intro\n'));
  ok(J(r.s) === J([['Clocks', ['right hand pattern', 'left hand octaves']], ['Yellow', ['intro']]]), '... but for a bold bullet over plain ones: it is their title: ' + J(r.s));
  r = brief(T.parse('**Songs**\n\n**Band on the Run**\n- intro riff\n\n**Your Song**\n- verse chords: C, F, G\n\n## Song 2\n- drum fill before the chorus\n\n## Piece of My Heart\n- key of E\n'));
  ok(J(r.s.map(x => x[0])) === J(['Band on the Run', 'Your Song', 'Song 2', 'Piece of My Heart']) && !r.r.length,
    'a bold title with "Song", "Band" or "Piece" in it is a song, not the next songs heading: ' + J(r.s.map(x => x[0])));
  r = brief(T.parse('**Songs for the gig**\n- Clocks\n  - right hand\n\n**Music Theory**\n- Circle of fifths: read chapter 2\n'));
  ok(J(r.s) === J([['Clocks', ['right hand']]]) && J(r.t) === J(['other|Circle of fifths: read chapter 2']), 'a bold heading may carry other words ("Songs for the gig", "Music Theory"): ' + J(r));
}

console.log('N6 red = this week');
{
  const line = (style, text) => '<ul><li><span style="' + style + '">' + text + '</span><ul><li>child line of it</li></ul></li></ul>';
  const redOf = style => T.parse({ html: '<p><b>Songs</b></p>' + line(style, 'Some Song') }, own).songs[0].red;
  ok(redOf('color:#980000') && redOf('color:#ff0000') && redOf('color: #cc0000;') && redOf('color:rgb(204, 0, 0)') && redOf('color:#C00') && redOf('COLOR: RED'), 'clearly red: #980000 #ff0000 #cc0000 rgb(204, 0, 0) #C00 red');
  ok(!redOf('color:#000000') && !redOf('color:#1155cc') && !redOf('color:#e06666') && !redOf('color:#85200c') && !redOf('color:#ff9900') && !redOf('background-color:#ff0000'),
    'not red: black, link blue, a light red, a brown, orange, a red BACKGROUND');
  let r = T.parse({ html: '<p><b>Technique</b></p><ul><li><span style="color:#980000">Scales</span><ul><li>G major</li><li>E minor</li></ul></li><li>Chords<ul><li>inversions</li></ul></li></ul>' }, own);
  ok(J(r.technique.map(x => x.red)) === J([true, true, false]), 'a red parent hands red to the lines under it, not to its neighbour: ' + J(r.technique.map(x => x.red)));
  r = T.parse({ html: '<p><b><span style="color:#cc0000">Pieces</span></b></p><ul><li>First Tune<ul><li>a</li></ul></li><li>Second Tune<ul><li>b</li></ul></li></ul>' }, own);
  ok(r.songs.length === 2 && r.songs.every(s => s.red), 'a red section heading: its songs are this week\'s');
  r = T.parse({ html: '<p><b>Pieces</b></p><ul><li><span style="color:#980000">Marked:</span><span style="color:#000000"> the start is red, the long rest of this line is black</span><ul><li>x</li></ul></li>' +
    '<li><span style="color:#000000">Plain start and a </span><span style="color:#980000">red</span><span style="color:#000000"> word in a long black line of text</span><ul><li>y</li></ul></li></ul>' }, own);
  ok(r.songs.length === 2 && r.songs[0].red === true && r.songs[1].red === false, 'a line that starts red is red; one red word in a black line is not: ' + J(r.songs.map(s => s.red)));
  r = T.parse('Songs\n- \ud83d\udd34 Clocks\n  - a\n- Yellow [this week]\n  - b\n- Fix You\n  - c\n');
  ok(J(r.songs.map(s => [s.name, s.red])) === J([['Clocks', true], ['Yellow', true], ['Fix You', false]]), 'plain text has no color: a red dot or [this week] marks a line, and is taken out of its text: ' + J(r.songs.map(s => [s.name, s.red])));
}

console.log('N7 chord lists');
{
  const yes = [
    ['G/B, Cm7, Ebmaj7/G, F(add2)', ['G/B', 'Cm7', 'Ebmaj7/G', 'F(add2)']],
    ['C, G, Am, F', ['C', 'G', 'Am', 'F']], ['A, E, D', ['A', 'E', 'D']],
    ['| C | G | Am | F |', ['C', 'G', 'Am', 'F']], ['D - A - Bm - G', ['D', 'A', 'Bm', 'G']], ['C-G-Am-F', ['C', 'G', 'Am', 'F']],
    ['C G Am F', ['C', 'G', 'Am', 'F']], ['Bb \u2192 Eb \u2192 F7', ['Bb', 'Eb', 'F7']], ['F#m7b5, B7b9, Em(maj7)', ['F#m7b5', 'B7b9', 'Em(maj7)']],
    ['Csus4, Cadd9, C6, Cdim7, Caug, C+, C5, Cm9', ['Csus4', 'Cadd9', 'C6', 'Cdim7', 'Caug', 'C+', 'C5', 'Cm9']],
    ['Intro: Am, F, C, G', ['Am', 'F', 'C', 'G']], ['Verse 2: bars 5-8: Em, D', ['Em', 'D']], ['Left hand: C/E (E G C)', ['C/E']],
    ['B\u266d, E\u266d, F\u266f', ['Bb', 'Eb', 'F#']], ['Am, F, C, G (twice through)', ['Am', 'F', 'C', 'G']], ['Chorus: Gmaj7', ['Gmaj7']]
  ];
  const badY = yes.filter(c => J(T.chordsOf(c[0])) !== J(c[1]));
  ok(!badY.length, yes.length + ' lines read as chord lists, names in order' + (badY.length ? ' :: ' + badY.map(c => c[0] + ' -> ' + J(T.chordsOf(c[0]))).join(' ; ') : ''));
  const no = ['D to G chord', 'Outro (D to G chord)', 'C in first inversion', 'Strings: thirds or sixths, either hand', 'A', 'Key: C', 'A B A C', 'Go, Be, Add, Dim',
    'bars 1-8', 'Hands together', 'Ending = slow down over the last two bars', 'C major scale', 'G, then back', 'H, I, J', 'Cmajor7th, D', '', 'ABBA', 'Be good, Da capo'];
  const badN = no.filter(t => T.chordsOf(t).length);
  ok(!badN.length, no.length + ' lines of words are NOT chords (one bare letter, form letters, sentences)' + (badN.length ? ' :: ' + badN.map(t => t + ' -> ' + J(T.chordsOf(t))).join(' ; ') : ''));
  ok(T.chordName('F(add2)') === 'F(add2)' && T.chordName('Dm7/A') === 'Dm7/A' && T.chordName('Add') === '' && T.chordName('Hm') === '' && T.chordName('Cm7.') === 'Cm7', 'chordName: a chord symbol or nothing');
  const r = T.parse('Songs\n- Clocks\n  - Verse:\n\nD   Am   Em\n\nD   Am   Em7\n');
  ok(J(r.songs[0].notes) === J([{ text: 'Verse: D, Am, Em', chords: ['D', 'Am', 'Em'] }, { text: 'Verse: D, Am, Em7', chords: ['D', 'Am', 'Em7'] }]), 'loose chord lines typed with wide gaps, under a label that ends with a colon: ' + J(r.songs[0].notes));
  ok(T.parse('Songs\n- Clocks\n  - a note\n').songs[0].notes[0].chords.length === 0, 'chords is an empty list when the note is not one');
}

console.log('N8 skills by their words');
{
  const table = { five: ['Five Finger Exercises', '5-finger warm up', 'Finger exercise no. 3', 'Five finger patterns'], scale: ['Scales', 'C major scale, two octaves'],
    chords: ['Inversions, all three', 'Arpeggios, two octaves', 'Broken chords, hands apart', 'Triads in every key'], improv: ['Improvisation', 'Improvise over the loop'],
    theory: ['Theory worksheet', 'Sight reading', 'Ear training', 'Rhythm clapping'], other: ['Learn the year dates', 'Posture', 'Hear the bass'] };
  const lines = [].concat(...Object.keys(table).map(k => table[k].map(t => [t, k])));
  const bad = lines.filter(x => T.skillOf(x[0]) !== x[1]);
  ok(!bad.length && lines.length === 19, lines.length + ' lines: five / scale / chords / improv / theory / other' + (bad.length ? ' :: ' + bad.map(x => x[0] + ' -> ' + T.skillOf(x[0])).join(' ; ') : ''));
  const r = T.parse('Technique\n- Scales\n  - practice with rhythm variations\n  - Hanon style exercise first\n- Posture\n  - sit tall\n  - scale of effort: light\n');
  ok(J(r.technique.map(x => x.skill)) === J(['scale', 'scale', 'other', 'scale']), 'a child has its parent\'s skill; under a parent with none its own words say it: ' + J(r.technique.map(x => x.skill)));
  const q = T.parse('Technique\n- Scales\n  - [here](https://example.org/x)\n- Chords\n');
  ok(J(q.technique.map(x => x.text)) === J(['Scales', 'Chords']) && J(q.rest) === J(['here']), 'a parent whose only line is a bare link stands alone; the link is the rest: ' + J(q));
}

console.log('N9 links, struck lines, twice, HTML with text');
{
  let r = T.parse({ html: '<p><b>Songs</b></p><ul><li>Clocks<ul><li><a href="javascript:alert(1)">tap here now</a></li><li><a href="https://example.org/a b">bad address</a></li><li><a href="HTTPS://example.org/ok">lead sheet</a></li></ul></li></ul>' }, own);
  ok(J(r.songs[0].notes.map(n => n.href || '')) === J(['', '', 'HTTPS://example.org/ok']), 'href only for a web address (http or https, no spaces): ' + J(r.songs[0].notes.map(n => n.href || '')));
  r = T.parse({ html: '<p><b>Songs</b></p><ul><li><span style="text-decoration:line-through">Old Tune</span><ul><li>x</li></ul></li><li><s>Older Tune</s></li><li>New Tune<ul><li>y</li></ul></li></ul>' }, own);
  ok(J(r.songs.map(s => s.name)) === J(['New Tune']) && r.rest.indexOf('Old Tune') >= 0 && r.rest.indexOf('Older Tune') >= 0, 'a struck-out line is done with: the rest, not a song: ' + J(r.rest));
  r = T.parse('Songs\n- Clocks\n  - a\n- Yellow\n  - b\n- clocks:\n  - c\n');
  ok(J(r.songs.map(s => [s.name, s.notes.length])) === J([['Clocks', 2], ['Yellow', 1]]), 'the same song twice is one song with all its notes');
  const html = F.clipboard(), text = F.markdown();
  same(T.parse({ html, text }, own), F.EXPECT, 'a paste has both: the HTML is read');
  same(T.parse({ html: '<span>' + text.replace(/[<>&]/g, '').replace(/\n/g, '<br>') + '</span>', text }, own), F.EXPECT, 'HTML that kept no list, text that has one: the text is read');
  same(T.parse({ html: '', text }, own), F.EXPECT, 'empty HTML: the text');
  same(T.parse({ text: html }, own), F.EXPECT, 'HTML pasted as text is still read as HTML');
  ok(T.MAX_TEXT === 128 * 1024 && T.MAX_HTML >= T.MAX_TEXT, 'the caps: ' + T.MAX_TEXT + ' characters of text, ' + T.MAX_HTML + ' of HTML');
}

console.log('N10 odd input never throws');
{
  const shape = r => r && Array.isArray(r.technique) && Array.isArray(r.method) && Array.isArray(r.songs) && Array.isArray(r.rest);
  const junk = [undefined, null, 0, 42, true, '', '   \n\n\t', {}, [], { html: 5, text: {} }, { html: null }, { text: null }, '<', '<<<<>>>>', '</ul></li></p>', '<ul><li>a<li>b<ul><li>c', '<p', '<a href="x', '&&&&#xZZ;&#99999999;&bogus;',
    '<li>alone</li>', '\u0000\u0001\u0002\ufffd\ud83d', '- \n- \n-\n', '****', '# ', '[]()', '<style>.a{', '<ul>'.repeat(3000), '<div>'.repeat(6000) + 'deep' + '</div>'.repeat(6000),
    '<b>'.repeat(2000) + 'x', 'x'.repeat(300000), ('- ' + 'word '.repeat(50) + '\n').repeat(4000), { html: '<ul>' + '<li>a line</li>'.repeat(60000) + '</ul>' }];
  let threw = 0, bad = 0;
  const t0 = Date.now();
  junk.forEach(j => { try { if (!shape(T.parse(j, own))) bad++; if (!shape(T.parse(j))) bad++; } catch (e) { threw++; console.log('   threw on', String(J(j)).slice(0, 60), e && e.message); } });
  const ms = Date.now() - t0;
  ok(threw === 0 && bad === 0, junk.length + ' odd inputs: no throw, always the four lists');
  ok(ms < 8000, '... and quickly, the huge ones too: ' + ms + ' ms');
  ok(J(T.parse(null)) === J(T.empty()) && J(T.empty()) === J({ technique: [], method: [], songs: [], rest: [] }), 'nothing in = four empty lists');
  const deep = T.parse({ html: '<div>'.repeat(6000) + 'deep' + '</div>'.repeat(6000) }, own);
  ok(shape(deep), 'six thousand nested boxes: read or left out, never a crash');
  const big = T.parse({ html: '<p><b>Songs</b></p><ul>' + '<li>Song Title<ul><li>note</li></ul></li>'.repeat(500) + '</ul>' }, own);
  ok(big.songs.length === 1 && big.songs[0].notes.length <= 80, 'the same song 500 times: one song, its notes capped: ' + big.songs[0].notes.length);
  const many = T.parse({ text: 'Songs\n' + Array.from({ length: 400 }, (x, i) => '- Tune Number ' + i + '\n  - note\n').join('') });
  ok(many.songs.length === 80, 'four hundred songs: the first 80 are kept: ' + many.songs.length);
  const long = T.parse({ text: 'Technique\n- Scales: ' + 'very '.repeat(400) + 'long\n' });
  ok(long.technique.length === 1 && long.technique[0].text.length <= 400, 'a line of two thousand characters is cut to 400');
  // a pasted style block or attribute must not reach Object.prototype
  T.parse({ html: '<style>.__proto__{polluted:yes;color:#980000}.constructor{polluted:yes}</style><p class="__proto__ constructor" __proto__="x" style="__proto__:1">Songs</p><ul><li class="__proto__">A Tune<ul><li>n</li></ul></li></ul>' }, own);
  ok(({}).polluted === undefined && Object.prototype.color === undefined, 'class and attribute names like __proto__ change nothing outside the reader');
  const xs = T.parse({ html: '<p><b>Songs</b></p><ul><li>Tune &lt;script&gt;alert(1)&lt;/script&gt;<ul><li><img src=x onerror=alert(1)>note <b>one</b></li></ul></li></ul><script>alert(2)</script>' }, own);
  ok(xs.songs.length === 1 && xs.songs[0].name === 'Tune <script>alert(1)</script>' && xs.songs[0].notes[0].text === 'note one' && !J(xs).includes('alert(2)'),
    'what comes out is TEXT (a page must still escape it): tags are not kept, an escaped tag is its characters, a script\'s code is not read');
}

console.log(fails ? fails + ' FAILED' : 'ALL PASS');
process.exit(fails ? 1 : 0);
