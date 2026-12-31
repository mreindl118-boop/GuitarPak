/* soundLAB teacher's notes reader (window.SLTeacherNotes; require() in Node).
 * Pure: no App, no store, no network, nothing kept. The page that takes the
 * paste (Practice > Today) stores what it wants; this file only reads.
 *
 * WHY (the owner, 2026-12-31: "update the learning tools from [my teacher's]
 * google doc ... skills and specifics as separate things ... technique and
 * song are separate"): a teacher keeps the homework in a shared document: a
 * few headings, nested bullets, this week's work in red. The person copies the
 * document and pastes it; this reader sorts it into the two lanes of the page.
 *
 * parse({ html, text }) -> {
 *   technique: [{ skill, text, red, href? }]   skills, one note per line that says something
 *                                              skill: five | scale | chords | theory | improv | other
 *   method:    [text]                          how to practice (the "practice strategy" list)
 *   songs:     [{ name, red, notes: [{ text, chords, href? }] }]
 *                                              chords = [] unless the note is a list of chord names
 *   rest:      [text]                          the title, goals, library, bare links: text only
 * }
 * red = this week's homework (a clearly red text color on the line, on its
 * parent, or on the line its songs are listed under). href = the line's first
 * web link, when it has one. It never throws: odd input gives empty lists.
 *
 * THREE SHAPES of input:
 *   a) HTML as Google Docs puts it on the clipboard (nested lists, a style on
 *      every span, loose <p> lines between lists) and as its web page export
 *      writes it (flat sibling lists, the level in a class name, styles in a
 *      <style> block). DOMParser reads it when there is one; readHtml() below
 *      is the same job for Node and stands in anywhere ({ own: true } forces it).
 *   b) Markdown / plain text with indented "- " or "* " bullets.
 *   c) Flat lines with no bullets or one level only: the heading words and
 *      "a short title line, then longer lines" give the levels (shape()).
 * All three become LINES {text, li, level, bold, under, red, link, ...}; one
 * pass (build) sorts the lines.
 *
 * HOW A LINE IS SORTED (the teacher's indentation is not always right):
 *   - a heading with technique, theory, warm-up or skills opens the skills;
 *     one with projects, pieces, repertoire, songs or band opens the songs;
 *     goals, library and resources go to rest.
 *   - skills: a line with lines under it is their context ("Five finger
 *     patterns: keep the wrists loose"); a child has its parent's skill.
 *   - songs: "practice strategy" -> method; "improvisation" -> one skill note;
 *     "band pieces", "songs", "repertoire" are lists of songs, not songs; a
 *     line with lines under it, an underlined line or a short title is a SONG;
 *     what is under a song are its notes ("Parent: child" below a parent);
 *     a long line or a loose paragraph right after a song belongs to it.
 *
 * Suite tests/teachernotes.test.js (pure Node; made-up sheets only: no real
 * person's notes belong in this repository).
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SLTeacherNotes = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  var MAX_TEXT = 128 * 1024;   // characters of plain text read
  var MAX_HTML = 512 * 1024;   // ... of HTML (Google's clipboard HTML is about ten times its text)
  var CAP = { technique: 150, method: 30, songs: 80, notes: 80, rest: 300, text: 400 };

  // ------------------------------------------------------------------ small helpers
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function tidy(s) { return String(s == null ? '' : s).replace(/[\u00a0\u2000-\u200b\u202f\ufeff\s]+/g, ' ').trim(); }
  function words(s) { var t = tidy(s); return t ? t.split(' ').length : 0; }
  function noColon(s) { return tidy(s).replace(/\s*[:：]\s*$/, ''); }
  function clip(s) { s = tidy(s); return s.length > CAP.text ? s.slice(0, CAP.text - 1) + '…' : s; }
  function isUpper(c) { return !!c && ((c.toUpperCase() === c && c.toLowerCase() !== c) || /[0-9]/.test(c)); }
  function isUrl(s) { return /^(?:https?:\/\/|www\.)\S+$/i.test(tidy(s)); }
  function webLink(h) { h = tidy(h); return /^https?:\/\/[^\s"'<>]+$/i.test(h) ? h.slice(0, 600) : ''; }

  var GENERIC = /^(?:resources?|links?|here|click here|see here|website|web ?site|site|videos?|this|more|read more|pdf|page|source|references?|watch|listen|example|examples)$/i;
  function bare(L) { return !!L.link && (isUrl(L.text) || GENERIC.test(noColon(L.text))); }   // a link that says nothing by itself
  function says(L) { return /[A-Za-z0-9\u00c0-\uffff]/.test(L.text) && !isUrl(L.text) && !bare(L); }

  // ------------------------------------------------------------------ chord names
  // root, a quality, (add2)-style brackets, /bass: strict, so prose never reads as chords
  var CHORD = /^[A-G](?:#|b)?(?:(?:maj|Maj|MAJ|min|Min|MIN|dim|Dim|aug|Aug|sus|Sus|add|Add|m|M|\+|°|ø|Δ)|(?:[#b]?(?:13|11|9|7|6|5|4|2)))*(?:\((?:(?:add|sus|maj|Maj|no|omit)\s?)?[#b]?(?:13|11|9|7|6|5|4|3|2)\))*(?:\/[A-G](?:#|b)?)?$/;
  function chordName(s) {
    var t = tidy(s).replace(/\u266f/g, '#').replace(/\u266d/g, 'b').replace(/^[\[(|]+|[\]|.;,]+$/g, '');
    return t && t.length <= 16 && CHORD.test(t) ? t : '';
  }
  function plainLetter(c) { return /^[A-G][#b]?$/.test(c); }
  // "C   G   Am   F": the wide gaps are the commas (a line's text is kept with single spaces)
  function wideGaps(raw) {
    var parts = String(raw).replace(/\u00a0/g, ' ').trim().split(/ {2,}|\t+/);
    return parts.length >= 2 && parts.every(function (x) { return !!chordName(x); }) ? parts.map(chordName).join(', ') : raw;
  }
  function chordList(part) {
    var t = tidy(part).replace(/\s*\((?=[^()]*\s)[^()]*\)\s*$/, '');   // a remark in brackets at the end ("(twice)") is not a chord
    if (!t || t.length > 200) return [];
    var bits = t.split(/\s*[,|;]\s*|\s+[-\u2013\u2014]+>?\s+|\s*(?:\u2192|->)\s*|\s{2,}|\t+/).map(tidy).filter(Boolean), out = [], i, c;
    if (bits.length === 1 && /[-\u2013]/.test(bits[0]) && !/\s/.test(bits[0])) bits = bits[0].split(/[-\u2013]+/).filter(Boolean);   // C-G-Am-F
    if (bits.length === 1 && /\s/.test(bits[0])) {                     // C G Am F: every word a chord, and not letters only
      var ws = bits[0].split(' ');
      for (i = 0; i < ws.length; i++) if (!chordName(ws[i])) return [];
      if (ws.every(function (w) { return plainLetter(chordName(w)); })) return [];
      bits = ws;
    }
    for (i = 0; i < bits.length; i++) { c = chordName(bits[i]); if (!c) return []; out.push(c); }
    if (out.length === 1 && plainLetter(out[0])) return [];           // one bare letter is a word, not a chord list
    return out.slice(0, 32);
  }
  // the chords of a note: the whole text, or what follows its label ("Intro: Am, F, C, G")
  function chordsOf(text) {
    var t = tidy(text), a = chordList(t), i;
    if (a.length) return a;
    for (i = t.lastIndexOf(': '); i > 0; i = t.lastIndexOf(': ', i - 1)) { a = chordList(t.slice(i + 2)); if (a.length) return a; }
    return [];
  }

  // ------------------------------------------------------------------ what a line is, by its words
  var STRATEGY = /\bpracti[cs]e (?:strateg|method|tips?|approach|routine|plan\b)|\bhow to practi[cs]e/i;
  var IMPROV = /^improvis/i;
  var CONTAINER = /^(?:(?:band|my|our|current|new|old|other|solo|recital|gig|church|worship|group|ensemble)\s+)*(?:pieces|songs|repertoire|covers|tunes|set ?list|numbers)(?:\s+(?:to learn|in progress|for (?:the )?(?:band|gig|recital|show|concert)))?$/i;
  var BOX = /^(?:homework|this week|assignments?|to[- ]?do|practi[cs]e|notes?|lesson notes?|reminders?|focus|for next (?:week|lesson|time)|next (?:week|lesson))$/i;
  var TECH_HEAD = /\b(?:techni(?:que|cal)|theory|warm[- ]?ups?|skills?|fundamentals|drills|exercises)\b/i;
  var SONG_HEAD = /\b(?:projects?|pieces|repertoire|songs?|band|tunes|set ?list|covers)\b/i;
  var SONG_HEAD_MANY = /\b(?:projects|pieces|repertoire|songs|tunes|set ?lists?|covers)\b/i;
  var REST_HEAD = /\b(?:goals?|library|resources|links|references?|archive|completed|finished|long[- ]term|wish ?list)\b/i;
  var HEADWORDS = {};
  ('technique technical theory warm up ups warmup warmups skills skill fundamentals drills exercises projects project pieces current ' +
   'repertoire songs song band tunes setlist set list covers goals goal library resources links references reference archive completed ' +
   'finished practice practise strategy and the my our new work this week weeks long short term wishlist wish').split(' ').forEach(function (w) { HEADWORDS[w] = 1; });

  function skillOf(text) {
    var t = tidy(text).toLowerCase();
    if (/\b(?:five|5)[- ]?finger|finger exercise|pentascale|\bhanon\b/.test(t)) return 'five';
    if (/\bscales?\b/.test(t)) return 'scale';
    if (/inversion|arpeggi|\bchords?\b|\btriads?\b/.test(t)) return 'chords';
    if (/improvis/.test(t)) return 'improv';
    if (/theory|exercise|reading|\bear\b|rhythm/.test(t)) return 'theory';
    return 'other';
  }
  // "Practice strategy:" (what may follow the colon is the first way to practice)
  function strategyOf(L) {
    var t = tidy(L.text), i = t.search(/[:\uff1a]/), head = i >= 0 ? t.slice(0, i) : t;
    return words(head) <= 6 && STRATEGY.test(head) ? { tail: i >= 0 ? tidy(t.slice(i + 1)) : '' } : null;
  }
  function isStrategy(L) { return !!strategyOf(L); }
  function isImprov(L) { return words(L.text) <= 4 && IMPROV.test(L.text); }
  function isContainer(L) { return CONTAINER.test(noColon(L.text)); }
  // Title Case: the first word and every longer word start with a capital ("Take On Me", "Dancing in the Dark")
  function titleCase(text) {
    var w = noColon(text).replace(/["\u201c\u201d'\u2018\u2019()]/g, ' ').split(/\s+/).filter(Boolean), caps = 0, i;
    if (!w.length || w.length > 8 || !isUpper(w[0].charAt(0))) return false;
    for (i = 0; i < w.length; i++) {
      if (isUpper(w[i].charAt(0))) caps++;
      else if (w[i].replace(/[^A-Za-z\u00c0-\uffff]/g, '').length > 3) return false;
    }
    return w.length === 1 || caps >= 2;
  }
  function shortLine(L, max) {
    var t = tidy(L.text);
    return words(t) <= (max || 6) && t.length <= 60 && !/[.!?;,]$/.test(t) && !/^[(\[]/.test(t) && t.indexOf('=') < 0 && !L.hasLink && !chordsOf(t).length;
  }
  function titleLike(L) { return shortLine(L, 8) && titleCase(L.text); }
  // a paragraph that is a section heading -> technique | songs | rest | null
  function secOf(L) {
    var t = noColon(L.text), n = words(t);
    if (!n || n > 6 || /[.!?]$/.test(L.text) || L.hasLink) return null;
    var styled = L.bold || L.under || L.heading;
    var ws = t.toLowerCase().split(/[\s\/&,+\-\u2013]+/).filter(Boolean);
    var all = ws.length > 0 && ws.every(function (w) { return has(HEADWORDS, w.replace(/[^a-z]/g, '')); });
    if (!styled && (n > 4 || !all)) return null;
    if (REST_HEAD.test(t)) return 'rest';
    if (STRATEGY.test(t)) return null;               // a line with its list under it, not a section (build)
    if (TECH_HEAD.test(t)) return 'technique';
    // a bold title with other words in it ("Morning Song", "Band on the Run") is a song, not the songs heading
    if ((all ? SONG_HEAD : SONG_HEAD_MANY).test(t)) return 'songs';
    return null;
  }

  // ------------------------------------------------------------------ colors, sizes, styles
  var NAMED = { red: [255, 0, 0], darkred: [139, 0, 0], crimson: [220, 20, 60], firebrick: [178, 34, 34], maroon: [128, 0, 0], black: [0, 0, 0] };
  function rgbOf(v) {
    v = tidy(v).toLowerCase();
    var m = /^#([0-9a-f]{3,8})$/.exec(v), h;
    if (m) {
      h = m[1];
      if (h.length === 3 || h.length === 4) return [parseInt(h.charAt(0) + h.charAt(0), 16), parseInt(h.charAt(1) + h.charAt(1), 16), parseInt(h.charAt(2) + h.charAt(2), 16)];
      if (h.length >= 6) return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
      return null;
    }
    m = /^rgba?\(\s*([\d.]+)\s*[, ]\s*([\d.]+)\s*[, ]\s*([\d.]+)/.exec(v);
    if (m) return [Math.round(+m[1]), Math.round(+m[2]), Math.round(+m[3])];
    return has(NAMED, v) ? NAMED[v] : null;
  }
  function isRed(v) { var c = rgbOf(v); return !!c && c[0] >= 140 && c[1] <= 80 && c[2] <= 80; }
  function toPt(v) {
    var m = /^(-?[\d.]+)\s*(pt|px|in|em|rem|cm|mm)?$/.exec(tidy(v).toLowerCase());
    if (!m) return 0;
    return parseFloat(m[1]) * ({ pt: 1, px: 0.75, 'in': 72, em: 12, rem: 12, cm: 28.35, mm: 2.835 }[m[2] || 'px'] || 0);
  }
  function marginLevel(v) { return v ? Math.max(0, Math.round(toPt(v) / 36) - 1) : 0; }   // Google: 36 pt per level, the first at 36
  function parseDecl(str, into) {
    String(str || '').split(';').forEach(function (d) {
      var i = d.indexOf(':');
      if (i > 0) into[d.slice(0, i).trim().toLowerCase()] = d.slice(i + 1).replace(/!important/i, '').trim();
    });
    return into;
  }

  // ------------------------------------------------------------------ HTML -> a small tree
  // node = { t: tag | '#text' | '#root', a: {attributes}, c: [children], x: text }
  var VOID = { br: 1, hr: 1, img: 1, meta: 1, link: 1, input: 1, col: 1, wbr: 1, area: 1, base: 1, source: 1, embed: 1 };
  var RAW = { style: 1, script: 1, title: 1, textarea: 1 };
  var BLOCK = {};
  ('p div ul ol li table thead tbody tfoot tr td th h1 h2 h3 h4 h5 h6 blockquote pre hr section article header footer main nav aside ' +
   'dl dt dd form address figure figcaption center caption body html').split(' ').forEach(function (t) { BLOCK[t] = 1; });
  var SKIP = { script: 1, style: 1, title: 1, meta: 1, link: 1, template: 1, noscript: 1, svg: 1, math: 1, select: 1, input: 1, img: 1, iframe: 1, object: 1, head: 0 };
  var ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', ndash: '\u2013', mdash: '\u2014', hellip: '\u2026',
    lsquo: '\u2018', rsquo: '\u2019', ldquo: '\u201c', rdquo: '\u201d', bull: '\u2022', middot: '\u00b7', rarr: '\u2192', larr: '\u2190',
    deg: '\u00b0', copy: '\u00a9', times: '\u00d7', frac12: '\u00bd', eacute: '\u00e9', egrave: '\u00e8', uuml: '\u00fc', ouml: '\u00f6', auml: '\u00e4', szlig: '\u00df' };
  function decode(s) {
    if (s.indexOf('&') < 0) return s;
    return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);?/gi, function (m, e) {
      if (e.charAt(0) === '#') {
        var n = e.charAt(1).toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        if (!(n > 0 && n < 0x110000)) return '';
        return n < 0x10000 ? String.fromCharCode(n) : String.fromCharCode(0xd800 + ((n - 0x10000) >> 10), 0xdc00 + ((n - 0x10000) & 0x3ff));
      }
      return has(ENT, e) ? ENT[e] : has(ENT, e.toLowerCase()) ? ENT[e.toLowerCase()] : m;
    });
  }
  function attrs(raw) {
    var a = Object.create(null), re = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g, m;
    while ((m = re.exec(raw))) a[m[1].toLowerCase()] = decode(m[2] != null ? m[2] : m[3] != null ? m[3] : m[4] != null ? m[4] : '');
    return a;
  }
  // a tolerant tag reader: what a browser's parser would make of it, near enough for a pasted document
  function readHtml(html) {
    var rootN = { t: '#root', a: {}, c: [] }, stack = [rootN], i = 0, n = html.length;
    var LISTS = { ul: 1, ol: 1 }, PSTOP = { table: 1, td: 1, th: 1, caption: 1, button: 1 };
    function top() { return stack[stack.length - 1]; }
    function text(s) { if (s) top().c.push({ t: '#text', x: decode(s) }); }
    function openAt(tag, stops) {
      for (var k = stack.length - 1; k > 0; k--) { if (stack[k].t === tag) return k; if (stops && stops[stack[k].t]) return -1; }
      return -1;
    }
    while (i < n) {
      var lt = html.indexOf('<', i);
      if (lt < 0) { text(html.slice(i)); break; }
      if (lt > i) text(html.slice(i, lt));
      if (html.substr(lt, 4) === '<!--') { var ce = html.indexOf('-->', lt + 4); i = ce < 0 ? n : ce + 3; continue; }
      var c1 = html.charAt(lt + 1);
      if (c1 === '!' || c1 === '?') { var de = html.indexOf('>', lt); i = de < 0 ? n : de + 1; continue; }
      var m = /^<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)/.exec(html.substr(lt, 48));
      if (!m) { text('<'); i = lt + 1; continue; }
      var j = lt + m[0].length, q = '', ch;
      while (j < n) { ch = html.charAt(j); if (q) { if (ch === q) q = ''; } else if (ch === '"' || ch === "'") q = ch; else if (ch === '>') break; j++; }
      var raw = html.slice(lt + m[0].length, j), tag = m[2].toLowerCase(), k;
      i = j < n ? j + 1 : n;
      if (m[1]) { k = openAt(tag, null); if (k > 0) stack.length = k; continue; }
      if (tag === 'li') { k = openAt('li', LISTS); if (k > 0) stack.length = k; }
      else if (tag === 'td' || tag === 'th') { k = openAt('td', { tr: 1, table: 1 }); if (k < 0) k = openAt('th', { tr: 1, table: 1 }); if (k > 0) stack.length = k; }
      else if (tag === 'tr') { k = openAt('tr', { table: 1 }); if (k > 0) stack.length = k; }
      if (BLOCK[tag]) { k = openAt('p', PSTOP); if (k > 0) stack.length = k; }
      var node = { t: tag, a: attrs(raw), c: [] };
      top().c.push(node);
      if (RAW[tag]) {
        var re = new RegExp('</' + tag + '\\s*>', 'ig'); re.lastIndex = i;
        var mm = re.exec(html);
        if (tag === 'style') node.c.push({ t: '#text', x: html.slice(i, mm ? mm.index : n) });
        i = mm ? mm.index + mm[0].length : n;
        continue;
      }
      if (!VOID[tag] && !/\/\s*$/.test(raw)) stack.push(node);
    }
    return rootN;
  }
  // the same tree from a parsed document (the browser's own parser read the HTML)
  function fromDom(doc) {
    var out = { t: '#root', a: {}, c: [] };
    (function walk(el, into, depth) {
      if (depth > 400) return;
      for (var ch = el.firstChild; ch; ch = ch.nextSibling) {
        if (ch.nodeType === 3) into.c.push({ t: '#text', x: ch.nodeValue || '' });
        else if (ch.nodeType === 1) {
          var o = { t: String(ch.nodeName).toLowerCase(), a: Object.create(null), c: [] }, at = ch.attributes, k;
          for (k = 0; at && k < at.length; k++) o.a[String(at[k].name).toLowerCase()] = at[k].value;
          into.c.push(o);
          if (o.t !== 'script') walk(ch, o, depth + 1);
        }
      }
    })(doc, out, 0);
    return out;
  }

  // ------------------------------------------------------------------ the tree -> lines
  function newLine() {
    return { text: '', li: false, level: -1, heading: false, center: false, bold: false, ital: false, under: false, red: false,
      link: false, hasLink: false, href: '', strike: false, gap: false };
  }
  function linesFromTree(rootN) {
    var css = Object.create(null), lines = [], cur = null, pend = null, blk = { heading: false, center: false, margin: '' }, gap = false;
    // styles kept in a <style> block (the web page export): .c3{margin-left:72pt;color:#980000}
    (function collect(node, depth) {
      if (depth > 400) return;
      for (var i = 0; i < node.c.length; i++) {
        var ch = node.c[i];
        if (ch.t === 'style') {
          var txt = ch.c.map(function (x) { return x.x || ''; }).join(''), re = /([^{}]+)\{([^{}]*)\}/g, m;
          while ((m = re.exec(txt))) {
            var d = parseDecl(m[2], Object.create(null));
            m[1].split(',').forEach(function (sel) {
              var s = /^\s*[a-z0-9]*\.([\w-]+)\s*$/i.exec(sel);   // .name or tag.name only: no combinators, no :before
              if (!s) return;
              var into = css[s[1]] || (css[s[1]] = Object.create(null));
              for (var k in d) if (has(d, k)) into[k] = d[k];
            });
          }
        } else if (ch.c && ch.t !== '#text') collect(ch, depth + 1);
      }
    })(rootN, 0);
    function declOf(node) {
      var d = Object.create(null), cls = node.a['class'], st = node.a.style;
      if (cls) String(cls).split(/\s+/).forEach(function (c) { var r = css[c]; if (r) for (var k in r) if (has(r, k)) d[k] = r[k]; });
      if (st) parseDecl(st, d);
      return d;
    }
    function flush() {
      if (!cur) return;
      var L = cur.L, runs = cur.runs, tot = 0, b = 0, it = 0, u = 0, red = 0, s = 0, lk = 0, first = null, i, n;
      cur = null;
      L.text = tidy(wideGaps(runs.map(function (r) { return r.x; }).join('')));
      if (!L.text) { gap = true; return; }
      for (i = 0; i < runs.length; i++) {
        n = runs[i].x.replace(/[\s\u00a0]/g, '').length; if (!n) continue;
        if (!first) first = runs[i];
        tot += n; if (runs[i].b) b += n; if (runs[i].i) it += n; if (runs[i].red) red += n; if (runs[i].s) s += n;
        if (runs[i].href != null) { lk += n; if (!L.href) L.href = webLink(runs[i].href); } else if (runs[i].u) u += n;
      }
      L.bold = b / tot >= 0.8; L.ital = it / tot >= 0.8; L.strike = s / tot >= 0.8;
      L.under = tot > lk && u / (tot - lk) >= 0.8;
      L.red = (!!first && first.red) || red / tot >= 0.5;
      L.hasLink = lk > 0; L.link = lk / tot >= 0.95;
      if (!L.li) {                                   // a paragraph typed as a bullet ("• text", "- text")
        var m = /^(?:[\u2022\u25e6\u25cb\u25cf\u25aa\u25a0\u00b7\u2023\u2043*\-\u2013]|\d{1,2}[.)])\s+(\S.*)$/.exec(L.text);
        if (m) { L.li = true; L.level = marginLevel(cur_margin); L.text = m[1]; }
      }
      L.gap = gap; gap = false;
      lines.push(L);
    }
    var cur_margin = '';
    function addText(x, st) {
      if (!cur) {
        if (!/[^\s\u00a0]/.test(x)) return;
        var L = newLine();
        if (pend) { L.li = true; L.level = pend.level; pend = null; }
        L.heading = blk.heading; L.center = blk.center; cur_margin = blk.margin;
        cur = { L: L, runs: [] };
      }
      cur.runs.push({ x: x, b: st.b, i: st.i, u: st.u, s: st.s, red: st.red, href: st.href });
    }
    function derive(st, tag, d, a) {
      var s = { b: st.b, i: st.i, u: st.u, s: st.s, red: st.red, href: st.href }, v;
      if (tag === 'b' || tag === 'strong') s.b = true;
      else if (tag === 'i' || tag === 'em') s.i = true;
      else if (tag === 'u' || tag === 'ins') s.u = true;
      else if (tag === 's' || tag === 'strike' || tag === 'del') s.s = true;
      else if (tag === 'a' && a.href != null) s.href = String(a.href);
      else if (tag === 'font' && a.color) s.red = isRed(a.color);
      if ((v = d['font-weight'])) s.b = /^bold/i.test(v) || parseInt(v, 10) >= 600;
      if ((v = d['font-style'])) s.i = /italic|oblique/i.test(v);
      if ((v = d['text-decoration'] || d['text-decoration-line'])) {
        if (/underline/i.test(v)) s.u = true; else if (/none/i.test(v)) s.u = false;
        if (/line-through/i.test(v)) s.s = true; else if (/none/i.test(v)) s.s = false;
      }
      if ((v = d.color) && rgbOf(v)) s.red = isRed(v);
      return s;
    }
    (function walk(node, st, ctx, depth) {
      if (depth > 400) return;
      for (var i = 0; i < node.c.length; i++) {
        var ch = node.c[i], tag = ch.t;
        if (tag === '#text') { addText(ch.x || '', st); continue; }
        if (SKIP[tag]) continue;
        var d = declOf(ch);
        if (/^none$/i.test(d.display || '') || ch.a.hidden != null) continue;
        if (tag === 'br') { flush(); continue; }
        var s2 = derive(st, tag, d, ch.a);
        if (tag === 'ul' || tag === 'ol') {
          flush();
          var km = /lst-kix_[\w]+-(\d+)/.exec(String(ch.a['class'] || ''));
          walk(ch, s2, { depth: ctx.depth + 1, hint: km ? parseInt(km[1], 10) : null }, depth + 1);
          flush();
          continue;
        }
        if (tag === 'li') {
          flush();
          var lvl = Math.max(0, ctx.depth - 1), al = parseInt(ch.a['aria-level'], 10);
          if (al >= 1) lvl = Math.max(lvl, al - 1);
          if (ctx.hint != null) lvl = Math.max(lvl, ctx.hint);
          else if (d['margin-left']) lvl = Math.max(lvl, marginLevel(d['margin-left']));
          pend = { level: Math.min(lvl, 12) };
          walk(ch, s2, ctx, depth + 1);
          flush(); pend = null;
          continue;
        }
        if (BLOCK[tag]) {
          flush();
          var keep = blk;
          blk = { heading: keep.heading || /^h[1-6]$/.test(tag), center: keep.center || tag === 'center' || /center/i.test(d['text-align'] || ''), margin: d['margin-left'] || keep.margin };
          walk(ch, s2, ctx, depth + 1);
          flush(); blk = keep;
          continue;
        }
        walk(ch, s2, ctx, depth + 1);
      }
    })(rootN, { b: false, i: false, u: false, s: false, red: false, href: null }, { depth: 0, hint: null }, 0);
    flush();
    return lines;
  }
  function linesFromHtml(html, opts) {
    var tree = null;
    if (!(opts && opts.own) && typeof DOMParser === 'function') {
      try { tree = fromDom(new DOMParser().parseFromString(html, 'text/html')); } catch (e) { tree = null; }
    }
    return linesFromTree(tree || readHtml(html));
  }

  // ------------------------------------------------------------------ plain text / Markdown -> lines
  function inline(body, L) {
    var t = body, m;
    if (/<\/?(?:span|font|b|i|u|a|em|strong|s|del|ins)\b[^>]*>/i.test(t)) {   // inline HTML kept by an exporter (a color, an underline)
      var ls = linesFromTree(readHtml(t));
      if (ls.length) {
        t = ls.map(function (x) { return x.text; }).join(' ');
        L.bold = ls[0].bold; L.ital = ls[0].ital; L.under = ls[0].under; L.red = ls[0].red; L.strike = ls[0].strike;
        L.link = ls[0].link; L.hasLink = ls[0].hasLink; L.href = ls[0].href;
      }
    }
    if ((m = /^\[([ xX])\]\s+(.*)$/.exec(t))) { t = m[2]; if (m[1] !== ' ') L.strike = true; }   // - [x] done
    if (/^~~.+~~$/.test(t)) L.strike = true;
    var core = t.replace(/[:：]$/, ''), mb = /^(\*\*|__)(?=\S)([\s\S]+)\1$/.exec(core), mi;
    if (mb && mb[2].indexOf(mb[1]) < 0) L.bold = true;                       // **the whole line**
    else if ((mi = /^([*_])(?![*_\s])([\s\S]+)\1$/.exec(core)) && mi[2].indexOf(mi[1]) < 0) L.ital = true;
    var only = /^\s*\[([^\]]+)\]\(\s*<?([^)\s>]+)>?[^)]*\)\s*$/.exec(t) || /^\s*<((?:https?:\/\/|www\.)[^>\s]+)>\s*$/.exec(t);
    if (only || isUrl(t.replace(/\\(.)/g, '$1'))) L.link = true;
    t = t.replace(/!?\[([^\]]*)\]\(\s*<?([^)\s>]+)>?[^)]*\)/g, function (all, label, url) {
      L.hasLink = true; if (!L.href) L.href = webLink(url.replace(/\\(.)/g, '$1')); return label || url;
    });
    t = t.replace(/<((?:https?:\/\/|www\.)[^>\s]+)>/g, function (all, url) { L.hasLink = true; if (!L.href) L.href = webLink(url); return url; });
    if (!L.hasLink && (m = /(https?:\/\/[^\s)]+)/.exec(t))) { L.hasLink = true; L.href = webLink(m[1].replace(/\\(.)/g, '$1')); }
    t = t.replace(/(\*\*|__)(?=\S)(.+?)\1/g, '$2').replace(/~~(.+?)~~/g, '$1').replace(/`([^`]+)`/g, '$1')
      .replace(/(^|[^\w*\\])\*(?![\s*])([^*]+?)\*(?![\w*])/g, '$1$2').replace(/(^|[^\w\\])_(?![\s_])([^_]+?)_(?!\w)/g, '$1$2')
      .replace(/\\([\\`*_{}\[\]()#+\-.!=>|~<&])/g, '$1');
    L.text = tidy(t);
  }
  function linesFromText(text) {
    var out = [], stack = [], gap = false;
    String(text).replace(/\r\n?/g, '\n').split('\n').forEach(function (raw) {
      var line = raw.replace(/[\u00a0\u2007\u202f]/g, ' ').replace(/\s+$/, '');
      if (!line.trim() || /^\s*(?:[-*_]\s*){3,}$/.test(line)) { gap = true; return; }
      var ind = 0, i, c;
      for (i = 0; i < line.length; i++) { c = line.charAt(i); if (c === ' ') ind++; else if (c === '\t') ind += 4; else break; }
      var body = line.slice(i), L = newLine();
      var h = /^(#{1,6})\s+(.*?)\s*#*$/.exec(body), b;
      if (h) { L.heading = true; body = h[2]; stack = []; }
      else if ((b = /^(?:[-*+\u2022\u25e6\u25cb\u25cf\u25aa\u25a0\u00b7\u2023\u2043\u2013]|\d{1,2}[.)])\s+(\S.*)$/.exec(body))) {
        L.li = true; body = b[1];
        while (stack.length && stack[stack.length - 1] > ind) stack.pop();
        if (!stack.length || stack[stack.length - 1] < ind) stack.push(ind);
        L.level = Math.min(stack.length - 1, 12);
      }
      inline(wideGaps(body), L);
      if (!L.text) { gap = true; return; }
      L.gap = gap; gap = false;
      out.push(L);
    });
    return out;
  }

  // ------------------------------------------------------------------ flat sheets get their levels here
  function shape(lines) {
    var n = lines.length, i, j, L, deep = false, anyLi = false, anyPara = false;
    for (i = 0; i < n; i++) { L = lines[i]; if (L.li) { anyLi = true; if (L.level > 0) deep = true; } else if (!L.sec && !L.title) anyPara = true; }
    // a title paragraph right above bullets is their parent (the bullets move one level in)
    function paraParents(strict) {
      var hit = false;
      for (i = 0; i < n - 1; i++) {
        L = lines[i];
        if (L.li || L.sec || L.title || !lines[i + 1].li || lines[i + 1].level !== 0 || !shortLine(L)) continue;
        if (strict && !(L.bold || L.under || L.heading || /[:：]$/.test(L.text) || titleCase(L.text) || isStrategy(L) || isContainer(L) || isImprov(L))) continue;
        L.li = true; L.level = 0; hit = true;
        for (j = i + 1; j < n && lines[j].li; j++) lines[j].level++;
        i = j - 1;
      }
      return hit;
    }
    if (deep) { paraParents(true); return; }
    if (anyLi && anyPara && paraParents(false)) return;
    if (!n) return;
    // one level only: blocks between blank lines, else lines that read as titles. Bullets a person typed side
    // by side stay side by side, but for a bold or underlined one over plain ones.
    function styledTitle(L, next) {
      return (L.bold || L.under || L.heading) && shortLine(L) && !!next && !!next.li && !(next.bold || next.under || next.heading);
    }
    var gaps = false, cur = false, special = false, first, next, title, wc, strong;
    for (i = 1; i < n; i++) if (lines[i].gap && !lines[i - 1].sec && !lines[i - 1].title && !lines[i].sec) gaps = true;
    for (i = 0; i < n; i++) {
      L = lines[i];
      if (L.sec || L.title) { cur = false; special = false; continue; }
      next = lines[i + 1] && !lines[i + 1].sec ? lines[i + 1] : null;
      wc = words(L.text);
      if (gaps) {
        first = i === 0 || L.gap || !!lines[i - 1].sec || !!lines[i - 1].title;
        title = L.li ? styledTitle(L, next) : first && !!next && !next.gap && shortLine(L);
        if (first) cur = false;
      } else {
        strong = shortLine(L) && (L.bold || L.under || L.heading || /[:：]$/.test(L.text) || (wc >= 2 && titleCase(L.text)) || isStrategy(L) || isContainer(L) || isImprov(L));
        title = L.li ? styledTitle(L, next) : (strong || (!special && !!next && wc <= 4 && shortLine(L) && isUpper(tidy(L.text).charAt(0)) && words(next.text) > wc &&
          (wc === 1 || skillOf(L.text) !== 'other')));
      }
      L.li = true;
      if (title) { L.level = 0; cur = true; special = isStrategy(L) || isImprov(L); }
      else L.level = cur ? 1 : 0;
    }
  }

  // ------------------------------------------------------------------ lines -> the four lists
  function build(lines, out) {
    var n, i, j, L;
    // marks a person can type where there is no color: [red], [this week], a red dot
    lines.forEach(function (x) {
      var t = x.text.replace(/\s*(?:\ud83d\udd34|\[(?:red|this week)\])\s*/gi, ' ');
      if (t !== x.text) { x.red = true; x.text = tidy(t); }
    });
    lines = lines.filter(function (x) { return x && x.text; });
    n = lines.length;
    if (!n) return;
    // the document's own title: its first line, centered or a heading, with no list right under it
    if (!lines[0].li && (lines[0].center || lines[0].heading) && !secOf(lines[0]) && !(lines[1] && lines[1].li)) lines[0].title = true;
    for (i = 0; i < n; i++) if (!lines[i].li && !lines[i].title) lines[i].sec = secOf(lines[i]);
    shape(lines);
    // bullets under a line; loose paragraphs under a bullet that ends with a colon
    for (i = 0; i < n; i++) {
      L = lines[i]; L.kids = false; L.paraKids = false;
      if (!L.li) continue;
      for (j = i + 1; j < n; j++) {
        if (lines[j].sec || lines[j].title) break;
        if (!lines[j].li) continue;
        L.kids = lines[j].level > L.level;
        break;
      }
      if (!L.kids && /[:：]$/.test(L.text) && lines[i + 1] && !lines[i + 1].li && !lines[i + 1].sec) L.paraKids = true;
    }

    var sec = { type: 'none', base: 0, red: false, byLi: -1 };
    var T = { anc: [], para: null, last: null };
    var S = { container: null, song: null, anc: [], improv: null, para: null };
    var strat = null;                                // the open "practice strategy" line: { level | null }
    var N = { base: 0, mode: 'rest' };

    function rest(L) { if (out.rest.length < CAP.rest) out.rest.push(clip(L.text)); }
    function withHref(o, L) { if (L && L.href) o.href = L.href; return o; }

    // ---- skills
    function emitTech(skill, text, red, L) { if (out.technique.length < CAP.technique) out.technique.push(withHref({ skill: skill, text: clip(text), red: !!red }, L)); }
    function bump(e) { for (; e; e = e.par) e.count++; }
    function techPop() {
      var e = T.anc.pop();
      if (e && !e.count && e.says) { emitTech(e.skill, (e.par ? noColon(e.par.text) + ': ' : '') + e.text, e.red, e.L); bump(e.par); }
    }
    function techFlush() { while (T.anc.length) techPop(); T.para = null; }
    function techLine(L) {
      var par, skill, red, lvl, e;
      if (!L.li) {
        if (!says(L)) { rest(L); return; }
        if (T.para) { emitTech(T.para.skill, noColon(T.para.text) + ': ' + L.text, T.para.red || L.red, L); bump(T.para); return; }
        skill = T.last && T.last.skill !== 'other' ? T.last.skill : skillOf(L.text);
        emitTech(skill, L.text, L.red || sec.red, L);
        return;
      }
      T.para = null;
      lvl = Math.max(0, L.level - sec.base);
      while (T.anc.length && T.anc[T.anc.length - 1].level >= lvl) techPop();
      par = T.anc.length ? T.anc[T.anc.length - 1] : null;
      skill = par && par.skill !== 'other' ? par.skill : skillOf(L.text);
      red = L.red || (par ? par.red : sec.red);
      if (lvl === 0) T.last = { skill: skill };
      if (L.kids || L.paraKids) {
        e = { level: lvl, text: L.text, skill: skill, red: red, count: 0, says: says(L), par: par, L: L };
        T.anc.push(e);
        if (L.paraKids) T.para = e;
        return;
      }
      if (!says(L)) { rest(L); return; }
      emitTech(skill, par ? noColon(par.text) + ': ' + L.text : L.text, red, L);
      bump(par);
    }

    // ---- songs
    function addNote(text, L) {
      var s = S.song && S.song.obj;
      if (!s || s.notes.length >= CAP.notes) return;
      var t = clip(text);
      s.notes.push(withHref({ text: t, chords: chordsOf(t) }, L));
    }
    function chain() { return S.anc.map(function (a) { return noColon(a.text); }).join(': '); }
    function songPop() {
      var e = S.anc.pop();
      if (e && !e.count && e.says) { addNote((S.anc.length ? chain() + ': ' : '') + noColon(e.text), e.L); S.anc.forEach(function (a) { a.count++; }); }
    }
    function songFlush() { while (S.anc.length) songPop(); S.para = null; }
    function improvDone() {
      var im = S.improv; S.improv = null;
      if (im) emitTech('improv', noColon(im.head) + (im.parts.length ? ': ' + im.parts.join('; ') : ''), im.red, im.L);
    }
    function songsFlush() { songFlush(); improvDone(); }
    function newSong(L, lvl, red) {
      var name = noColon(L.text).slice(0, 120), key = name.toLowerCase(), obj = null, k;
      for (k = 0; k < out.songs.length; k++) if (out.songs[k].name.toLowerCase() === key) obj = out.songs[k];
      if (!obj) {
        if (out.songs.length >= CAP.songs) { S.song = null; return; }
        obj = { name: name, red: false, notes: [] }; out.songs.push(obj);
      }
      if (red) obj.red = true;
      S.song = { level: lvl, obj: obj }; S.anc = [];
    }
    function noteLine(L, lvl) {
      while (S.anc.length && S.anc[S.anc.length - 1].level >= lvl) songPop();
      if (L.kids || L.paraKids) {
        var e = { level: lvl, text: L.text, count: 0, says: says(L), L: L };
        S.anc.push(e);
        if (L.paraKids) S.para = e;
        return;
      }
      if (!says(L)) { rest(L); return; }
      addNote((S.anc.length ? chain() + ': ' : '') + L.text, L);
      S.anc.forEach(function (a) { a.count++; });
    }
    function songOrNote(L, lvl, i) {
      var red = L.red || (S.container ? S.container.red : false) || sec.red, after = !!S.song, nx = lines[i + 1];
      if (after && L.paraKids && nx && chordsOf(nx.text).length) {      // "Intro chords:" and the chords loose below it
        var e = { level: lvl + 1, text: L.text, count: 0, says: true, L: L };
        S.anc = [e]; S.para = e; return;
      }
      if (L.kids || L.paraKids) { newSong(L, lvl, red); return; }
      if (!says(L)) { rest(L); return; }
      if (after && (L.hasLink || L.text.indexOf('=') >= 0 || words(L.text) > 6 || chordsOf(L.text).length)) { addNote(L.text, L); return; }
      if (L.under || L.bold || L.heading || titleLike(L)) { newSong(L, lvl, red); return; }
      if (after) { addNote(L.text, L); return; }
      rest(L);
    }
    function songLine(L, i) {
      var lvl;
      if (!L.li) {                                   // a loose paragraph belongs to what stands above it
        if (S.improv) { if (says(L)) S.improv.parts.push(clip(L.text)); else rest(L); return; }
        if (!S.song || !says(L)) { rest(L); return; }
        if (S.para) { addNote(chain() + ': ' + L.text, L); S.anc.forEach(function (a) { a.count++; }); }
        else addNote(L.text, L);
        return;
      }
      S.para = null;
      lvl = Math.max(0, L.level - sec.base);
      if (S.improv) {
        if (lvl > S.improv.level) { if (says(L)) S.improv.parts.push(clip(L.text)); else rest(L); return; }
        improvDone();
      }
      if (S.song && lvl > S.song.level) { noteLine(L, lvl); return; }
      songFlush();
      if (isImprov(L)) { S.improv = { level: lvl, head: L.text, parts: [], red: L.red || sec.red, L: L }; S.song = null; return; }
      if (isContainer(L)) { S.container = { level: lvl, red: L.red || sec.red }; S.song = null; return; }
      songOrNote(L, lvl, i);
    }

    // ---- a sheet with no headings: each top line says what it is
    function noneLine(L, i) {
      var lvl, sk;
      if (!L.li) {
        if (N.mode === 'song') songLine(L, i);
        else if (N.mode === 'tech') techLine(L);
        else if (says(L) && skillOf(L.text) !== 'other') emitTech(skillOf(L.text), L.text, L.red, L);
        else rest(L);
        return;
      }
      if (L.level < N.base) N.base = L.level;
      sec.base = N.base;
      lvl = L.level - N.base;
      if (lvl > 0) {
        if (N.mode === 'song') songLine(L, i); else if (N.mode === 'tech') techLine(L); else rest(L);
        return;
      }
      if (BOX.test(noColon(L.text)) && L.kids) { techFlush(); songsFlush(); S.song = null; N.base = L.level + 1; N.mode = 'rest'; return; }
      if (isImprov(L) || isContainer(L)) { techFlush(); N.mode = 'song'; songLine(L, i); return; }
      sk = skillOf(L.text);
      if (sk !== 'other') { songsFlush(); S.song = null; N.mode = 'tech'; techLine(L); return; }
      if (L.kids || L.paraKids ? (L.under || L.bold || L.heading || shortLine(L, 8)) : (N.mode === 'song' && !!S.song)) {
        techFlush(); N.mode = 'song'; songLine(L, i); return;
      }
      techFlush(); songsFlush(); S.song = null; N.mode = 'rest';
      rest(L);
    }

    function closeSection() { techFlush(); songsFlush(); S.song = null; S.container = null; T.last = null; N.base = 0; N.mode = 'rest'; strat = null; }
    function method(L) { if (says(L) && out.method.length < CAP.method) out.method.push(clip(L.text)); else rest(L); }
    // a top bullet that names a section ("- Songs" with lines under it), in a sheet whose sections are bullets
    function liHead(L) {
      if (!L.li || !L.kids || L.hasLink || sec.type !== 'none' || L.level > N.base) return null;
      var t = noColon(L.text), ws = t.toLowerCase().split(/[\s\/&,+\-\u2013]+/).filter(Boolean);
      if (!ws.length || ws.length > 4 || !ws.every(function (w) { return has(HEADWORDS, w.replace(/[^a-z]/g, '')); })) return null;
      if (REST_HEAD.test(t)) return 'rest';
      if (STRATEGY.test(t)) return null;            // "Practice strategy" is a line of the songs part
      return TECH_HEAD.test(t) ? 'technique' : SONG_HEAD.test(t) ? 'songs' : null;
    }

    for (i = 0; i < n; i++) {
      L = lines[i];
      if (L.title || L.strike) { rest(L); continue; }
      if (sec.byLi >= 0 && L.li && L.level <= sec.byLi) { closeSection(); sec = { type: 'none', base: 0, red: false, byLi: -1 }; }
      var h = L.li ? liHead(L) : L.sec;
      if (h) {
        closeSection();
        sec = { type: h, base: L.li ? L.level + 1 : 0, red: !!L.red, byLi: L.li ? L.level : -1 };
        if (h === 'rest') rest(L);
        else if (h === 'songs' && L.li && isContainer(L)) S.container = { level: -1, red: !!L.red };
        continue;
      }
      // how to practice: the lines under a "practice strategy" line, wherever it stands
      if (strat) {
        if (strat.level == null ? !L.li : (!L.li || L.level > strat.level)) { method(L); continue; }
        strat = null;
      }
      var sg = sec.type !== 'rest' && (!L.li || L.level <= (sec.type === 'none' ? N.base : sec.base)) ? strategyOf(L) : null;
      if (sg) {
        techFlush(); songsFlush(); S.song = null;
        strat = { level: L.li ? L.level : null };
        if (sg.tail && out.method.length < CAP.method) out.method.push(clip(sg.tail));
        continue;
      }
      if (sec.type === 'technique') techLine(L);
      else if (sec.type === 'songs') songLine(L, i);
      else if (sec.type === 'rest') rest(L);
      else noneLine(L, i);
    }
    closeSection();
  }

  // ------------------------------------------------------------------ the one call
  function empty() { return { technique: [], method: [], songs: [], rest: [] }; }
  function isItem(x) { return x.li; }
  function isDeep(x) { return x.li && x.level > 0; }
  function looksHtml(s) { return /<\/?[a-z][a-z0-9]*(?:\s[^<>]*)?>/i.test(s); }
  function linesOf(input, opts) {
    input = input && typeof input === 'object' ? input : typeof input === 'string' ? { text: input } : {};
    var html = typeof input.html === 'string' ? input.html.slice(0, MAX_HTML) : '';
    var text = typeof input.text === 'string' ? input.text.slice(0, MAX_TEXT) : '';
    var lines = [], tl;
    if (!html && text && /<(?:ul|ol|li|p|span|div|b)\b[^>]*>/i.test(text) && /<\/(?:ul|ol|li|p|span|div|b)>/i.test(text)) { html = text; text = ''; }   // HTML pasted as text
    if (html && looksHtml(html)) lines = linesFromHtml(html, opts);
    if (text) {
      // the text is the better copy when it has a list (or its levels) and the HTML kept none
      if (!lines.length) lines = linesFromText(text);
      else if (!lines.some(isDeep)) {
        tl = linesFromText(text);
        if (tl.some(isDeep) || (!lines.some(isItem) && tl.some(isItem))) lines = tl;
      }
    } else if (!lines.length && html) lines = linesFromText(html);
    return lines;
  }
  function parse(input, opts) {
    var out = empty();
    try { build(linesOf(input, opts), out); } catch (e) { /* odd input: what was read up to there */ }
    return out;
  }

  return {
    parse: parse, empty: empty, chordsOf: chordsOf, chordName: chordName, skillOf: skillOf,
    MAX_TEXT: MAX_TEXT, MAX_HTML: MAX_HTML,
    // for the tests: the lines a sheet is read as, and the tag reader by itself
    _lines: function (input, opts) { try { return linesOf(input, opts); } catch (e) { return []; } },
    _readHtml: readHtml
  };
});
