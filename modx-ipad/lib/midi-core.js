/*
 * MODX Controller - core logic library (midi-core.js)
 * ---------------------------------------------------
 * Classic script (no ES modules) so it works from file:// in Chrome/Edge.
 * Defines window.MODXCore (also globalThis.MODXCore).
 *
 * PURE FUNCTIONS ONLY. This file never touches navigator.requestMIDIAccess,
 * never opens ports and never sends MIDI. It only builds / parses bytes.
 *
 * Source of truth: sources\MODX-plus-Data-List.txt ("MODX+ Data List"),
 * cited below as "DL p.N" (the "===== PAGE N =====" markers).
 *
 * IMPORTANT finding (verified against 708 real bulk-dump messages in
 * capture\*.syx): the Byte Count field (bh bl) counts the bytes from the
 * Model ID (07) through the last data byte, i.e. 4 + data length; and the
 * checksum makes the low 7 bits of (07 + ah + am + al + data + cc) zero.
 * The bh/bl bytes themselves are NOT part of the checksum sum, even though
 * DL p.188 (3-5-4) words it as "Byte Count, Start Address, Data and Check sum".
 * Every real capture fails if bh/bl are included and passes if they are not.
 */
(function (global) {
  'use strict';

  // ---------------------------------------------------------------------
  // Constants (each cited)
  // ---------------------------------------------------------------------
  var SYSEX_START = 0xF0;           // DL p.186 "240/F0H ... beginning of a system exclusive message"
  var SYSEX_END = 0xF7;             // DL p.186 "247/F7H ... end of the system exclusive message"
  var YAMAHA_ID = 0x43;             // DL p.188 (3-5-3..6) "43 YAMAHA ID"
  var GROUP_HI = 0x7F;              // DL p.188 (3-5-3..6) "7F Group ID High"
  var GROUP_LO = 0x1C;              // DL p.188 (3-5-3..6) "1C Group ID Low"
  var MODEL_ID = 0x07;              // DL p.188 (3-5-3..6) "07 Model ID" (pypdf text shows binary
                                    //   "00000010" next to it; hex 07 matches all real captures)
  var DEV_BULK = 0x00;              // DL p.188 (3-5-4) BULK DUMP        "0000nnnn 0n"
  var DEV_PARAM_CHANGE = 0x10;      // DL p.188 (3-5-3) PARAMETER CHANGE "0001nnnn 1n"
  var DEV_DUMP_REQ = 0x20;          // DL p.188 (3-5-5) DUMP REQUEST     "0010nnnn 2n"
  var DEV_PARAM_REQ = 0x30;         // DL p.188 (3-5-6) PARAMETER REQUEST "0011nnnn 3n"
  // Identity request F0 7E 0n 06 01 F7 - DL p.187 receive flow, DL p.188 (3-5-1-2)
  // Identity reply   F0 7E 7F 06 02 43 00 41 dd dd mm 00 00 7F F7 - DL p.186, DL p.188 (3-5-1-3)
  var UNIVERSAL_NON_REALTIME = 0x7E; // DL p.188 (3-5-1)
  var UNIVERSAL_REALTIME = 0x7F;     // DL p.188 (3-5-2)
  // Device family codes - DL p.188 (3-5-1-3): MODX6+ 68 06, MODX7+ 69 06, MODX8+ 6A 06
  var FAMILY_NAMES = { '68 06': 'MODX6+', '69 06': 'MODX7+', '6A 06': 'MODX8+' };

  // Channel voice status nibbles - DL p.187-188 (3-1-1 .. 3-1-6)
  var ST_NOTE_OFF = 0x80;   // DL p.187 (3-1-1)
  var ST_NOTE_ON = 0x90;    // DL p.187 (3-1-2) (velocity 0 = note off)
  var ST_POLY_AT = 0xA0;    // DL p.186 transmit flow "KEY'S AFTER TOUCH AnH"
  var ST_CC = 0xB0;         // DL p.187 (3-1-3)
  var ST_PC = 0xC0;         // DL p.188 (3-1-4) program number 0-127
  var ST_CH_AT = 0xD0;      // DL p.188 (3-1-5)
  var ST_PITCH = 0xE0;      // DL p.188 (3-1-6) LSB then MSB
  var CC_BANK_MSB = 0x00;   // DL p.187 (3-1-3) "c = 0 BANK SELECT MSB"
  var CC_BANK_LSB = 0x20;   // DL p.187 (3-1-3) "c = 32 BANK SELECT LSB"
  // DL p.188: "Bank Select will be actually executed when the Program Change message is received."
  // => order is CC0, CC32, then Program Change.

  // Common CC names for the monitor - DL p.187 (3-1-3), DL p.188 (3-2)
  var CC_NAMES = {
    0: 'Bank MSB', 1: 'Modulation', 5: 'Portamento Time', 6: 'Data Entry MSB', 7: 'Volume',
    10: 'Pan', 11: 'Expression', 32: 'Bank LSB', 38: 'Data Entry LSB', 64: 'Sustain',
    65: 'Portamento Switch', 66: 'Sostenuto', 67: 'Soft Pedal', 71: 'Resonance',
    72: 'Release Time', 73: 'Attack Time', 74: 'Cutoff', 75: 'Decay Time', 91: 'Effect 1 Depth',
    98: 'NRPN LSB', 99: 'NRPN MSB', 100: 'RPN LSB', 101: 'RPN MSB',
    120: 'All Sound Off', 121: 'Reset All Controllers', 122: 'Local Control',
    123: 'All Notes Off', 124: 'Omni Off', 125: 'Omni On', 126: 'Mono', 127: 'Poly'
  };

  // Note naming: DL p.187 (3-1-1) "k = 0 (C-2) - 127 (G8)" => note 60 = C3.
  var NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var NOTE_BASE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

  // 88-key range used for zone gap checks: A-1 (21) .. C7 (108) (Yamaha naming)
  var KEY88_LO = 21;
  var KEY88_HI = 108;
  var MAX_KEYBOARD_PARTS = 8; // Reference Manual: Keyboard Control is for Parts 1-8

  // ---------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------
  function isInt(v) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v; }

  function checkRange(name, v, lo, hi) {
    if (!isInt(v) || v < lo || v > hi) {
      throw new RangeError(name + ' must be an integer ' + lo + '-' + hi + ' (got ' + v + ')');
    }
    return v;
  }

  function toByteArray(bytes) {
    if (bytes == null) throw new TypeError('bytes required');
    if (bytes instanceof Uint8Array) return bytes;
    if (bytes instanceof ArrayBuffer) return new Uint8Array(bytes);
    if (Array.isArray(bytes) || (typeof bytes === 'object' && typeof bytes.length === 'number')) {
      var out = new Uint8Array(bytes.length);
      for (var i = 0; i < bytes.length; i++) out[i] = checkRange('byte[' + i + ']', bytes[i], 0, 255);
      return out;
    }
    throw new TypeError('bytes must be an array or Uint8Array');
  }

  function hex2(b) { return (b < 16 ? '0' : '') + b.toString(16).toUpperCase(); }

  function checkData7(dataBytes) {
    var d = toByteArray(dataBytes || []);
    for (var i = 0; i < d.length; i++) checkRange('data[' + i + ']', d[i], 0, 127);
    return d;
  }

  function checkAddr(ah, am, al) {
    checkRange('ah', ah, 0, 127);
    checkRange('am', am, 0, 127);
    checkRange('al', al, 0, 127);
  }

  // ---------------------------------------------------------------------
  // Notes
  // ---------------------------------------------------------------------
  function noteName(n) {
    checkRange('note', n, 0, 127);
    return NOTE_NAMES[n % 12] + (Math.floor(n / 12) - 2);
  }

  function noteNumber(name) {
    if (typeof name !== 'string') throw new TypeError('note name must be a string');
    var m = /^\s*([A-Ga-g])([#b]?)(-?\d+)\s*$/.exec(name);
    if (!m) throw new Error('Invalid note name: "' + name + '" (expected e.g. C3, C#3, Bb-1)');
    var pc = NOTE_BASE[m[1].toUpperCase()];
    if (m[2] === '#') pc += 1;
    if (m[2] === 'b') pc -= 1;
    var n = (parseInt(m[3], 10) + 2) * 12 + pc;
    if (n < 0 || n > 127) throw new RangeError('Note "' + name + '" is outside C-2..G8 (0-127)');
    return n;
  }

  // ---------------------------------------------------------------------
  // Program change / performance select
  // ---------------------------------------------------------------------
  // DL p.188 (3-1-4): program number on the wire is 0-127; the MODX screen shows 1-128.
  function pcDisplayToWire(d) { return checkRange('Program number (display)', d, 1, 128) - 1; }
  function pcWireToDisplay(w) { return checkRange('Program number (wire)', w, 0, 127) + 1; }

  function performanceSelect(opts) {
    if (!opts || typeof opts !== 'object') throw new TypeError('performanceSelect needs {msb, lsb, pcDisplay, channel}');
    var msb = checkRange('Bank MSB', opts.msb, 0, 127);
    var lsb = checkRange('Bank LSB', opts.lsb, 0, 127);
    var pc = pcDisplayToWire(opts.pcDisplay);
    var ch = checkRange('MIDI channel', opts.channel, 1, 16) - 1;
    // Order per DL p.188: bank select is executed when the Program Change arrives.
    return [
      new Uint8Array([ST_CC | ch, CC_BANK_MSB, msb]),  // DL p.187 (3-1-3)
      new Uint8Array([ST_CC | ch, CC_BANK_LSB, lsb]),  // DL p.187 (3-1-3)
      new Uint8Array([ST_PC | ch, pc])                 // DL p.188 (3-1-4)
    ];
  }

  // ---------------------------------------------------------------------
  // SysEx builders
  // ---------------------------------------------------------------------
  // Checksum rule DL p.188 (3-5-4): low 7 bits of (covered bytes + cc) == 0.
  // Pass exactly the bytes the checksum covers. For MODX bulk dumps that is
  // [07, ah, am, al, data...] (see header note: verified on real captures).
  function yamahaChecksum(bytes) {
    var b = toByteArray(bytes);
    var sum = 0;
    for (var i = 0; i < b.length; i++) sum += b[i];
    return (128 - (sum & 0x7F)) & 0x7F;
  }

  // DL p.188 (3-5-6) PARAMETER REQUEST: F0 43 3n 7F 1C 07 ah am al F7
  function buildParamRequest(ah, am, al, dev) {
    dev = dev === undefined ? 0 : dev;
    checkAddr(ah, am, al); checkRange('device', dev, 0, 15);
    return new Uint8Array([SYSEX_START, YAMAHA_ID, DEV_PARAM_REQ | dev, GROUP_HI, GROUP_LO, MODEL_ID, ah, am, al, SYSEX_END]);
  }

  // DL p.188 (3-5-5) DUMP REQUEST: F0 43 2n 7F 1C 07 ah am al F7
  // (The p.187 receive-flow diagram shows "ddH...ddH" here; the detailed p.188
  //  table has no data bytes, and real requests without data were answered.)
  function buildDumpRequest(ah, am, al, dev) {
    dev = dev === undefined ? 0 : dev;
    checkAddr(ah, am, al); checkRange('device', dev, 0, 15);
    return new Uint8Array([SYSEX_START, YAMAHA_ID, DEV_DUMP_REQ | dev, GROUP_HI, GROUP_LO, MODEL_ID, ah, am, al, SYSEX_END]);
  }

  // DL p.188 (3-5-3) PARAMETER CHANGE: F0 43 1n 7F 1C 07 ah am al dd.. F7
  function buildParamChange(ah, am, al, dataBytes, dev) {
    dev = dev === undefined ? 0 : dev;
    checkAddr(ah, am, al); checkRange('device', dev, 0, 15);
    var d = checkData7(dataBytes);
    if (d.length < 1) throw new RangeError('Parameter change needs at least one data byte');
    var out = new Uint8Array(10 + d.length);
    out.set([SYSEX_START, YAMAHA_ID, DEV_PARAM_CHANGE | dev, GROUP_HI, GROUP_LO, MODEL_ID, ah, am, al], 0);
    out.set(d, 9);
    out[out.length - 1] = SYSEX_END;
    return out;
  }

  // DL p.188 (3-5-4) BULK DUMP: F0 43 0n 7F 1C bh bl 07 ah am al dd.. cc F7
  // Byte count = 4 + data length (07 + 3 address bytes + data), 14 bits: bh = high 7, bl = low 7.
  function buildBulkDump(ah, am, al, dataBytes, dev) {
    dev = dev === undefined ? 0 : dev;
    checkAddr(ah, am, al); checkRange('device', dev, 0, 15);
    var d = checkData7(dataBytes);
    var count = 4 + d.length;
    if (count > 0x3FFF) throw new RangeError('Bulk dump data too long');
    var covered = new Uint8Array(4 + d.length);
    covered.set([MODEL_ID, ah, am, al], 0);
    covered.set(d, 4);
    var out = new Uint8Array(13 + d.length);
    out.set([SYSEX_START, YAMAHA_ID, DEV_BULK | dev, GROUP_HI, GROUP_LO, (count >> 7) & 0x7F, count & 0x7F], 0);
    out.set(covered, 7);
    out[out.length - 2] = yamahaChecksum(covered);
    out[out.length - 1] = SYSEX_END;
    return out;
  }

  // ---------------------------------------------------------------------
  // Parsing
  // ---------------------------------------------------------------------
  function isYamahaModx(b) {
    return b.length >= 10 && b[0] === SYSEX_START && b[1] === YAMAHA_ID &&
      b[3] === GROUP_HI && b[4] === GROUP_LO && b[b.length - 1] === SYSEX_END;
  }

  // Returns {kind, dev, address, byteCount, data, checksumOk}.
  // checksumOk is true/false for bulkDump, null for kinds that carry no checksum.
  // Extra fields: identityReply adds {family, model, version}; bulkDump adds lengthOk;
  // 'other' adds subtype ('identityRequest'|'paramRequest'|'dumpRequest'|'unknown').
  function parseSysex(bytes) {
    var b = toByteArray(bytes);
    var res = { kind: 'other', dev: null, address: null, byteCount: null, data: new Uint8Array(0), checksumOk: null, subtype: 'unknown' };
    if (b.length < 2 || b[0] !== SYSEX_START || b[b.length - 1] !== SYSEX_END) return res;
    res.data = b.slice(1, b.length - 1);

    // Identity reply - DL p.188 (3-5-1-3)
    if (b.length === 15 && b[1] === UNIVERSAL_NON_REALTIME && b[3] === 0x06 && b[4] === 0x02 && b[5] === YAMAHA_ID) {
      var fam = hex2(b[8]) + ' ' + hex2(b[9]);
      return {
        kind: 'identityReply', dev: b[2], address: null, byteCount: null,
        data: b.slice(5, 14), checksumOk: null,
        family: [b[8], b[9]], model: FAMILY_NAMES[fam] || null,
        version: 1 + b[10] / 10 // DL p.188: mm = (version - 1.0) * 10
      };
    }
    // Identity request - DL p.188 (3-5-1-2)
    if (b.length === 6 && b[1] === UNIVERSAL_NON_REALTIME && b[3] === 0x06 && b[4] === 0x01) {
      res.dev = b[2]; res.subtype = 'identityRequest'; return res;
    }

    if (isYamahaModx(b)) {
      var hi = b[2] & 0xF0, dev = b[2] & 0x0F;
      if (hi === DEV_PARAM_CHANGE && b[5] === MODEL_ID && b.length >= 11) {
        // DL p.188 (3-5-3)
        var pd = b.slice(9, b.length - 1);
        return { kind: 'paramChange', dev: dev, address: [b[6], b[7], b[8]], byteCount: pd.length, data: pd, checksumOk: null };
      }
      if (hi === DEV_BULK && b.length >= 13 && b[7] === MODEL_ID) {
        // DL p.188 (3-5-4)
        var count = (b[5] << 7) | b[6];
        var covered = b.slice(7, b.length - 1); // 07 ah am al data cc
        var sum = 0;
        for (var i = 0; i < covered.length; i++) sum += covered[i];
        return {
          kind: 'bulkDump', dev: dev, address: [b[8], b[9], b[10]], byteCount: count,
          data: b.slice(11, b.length - 2), checksumOk: (sum & 0x7F) === 0,
          lengthOk: count === b.length - 9
        };
      }
      if ((hi === DEV_PARAM_REQ || hi === DEV_DUMP_REQ) && b.length === 10 && b[5] === MODEL_ID) {
        // DL p.188 (3-5-5), (3-5-6)
        res.dev = dev; res.address = [b[6], b[7], b[8]];
        res.subtype = hi === DEV_PARAM_REQ ? 'paramRequest' : 'dumpRequest';
        return res;
      }
    }
    return res;
  }

  // Splits a concatenated byte stream into complete F0..F7 messages.
  // Real-time bytes (F8-FF) inside a SysEx are skipped (MIDI allows them to
  // interleave). Any other status byte aborts the partial message; a new F0
  // restarts. Bytes outside SysEx are ignored. Incomplete tail is dropped.
  function splitSysex(bytes) {
    var b = toByteArray(bytes);
    var out = [], cur = null;
    for (var i = 0; i < b.length; i++) {
      var x = b[i];
      if (x === SYSEX_START) { cur = [x]; continue; }
      if (cur === null) continue;
      if (x === SYSEX_END) { cur.push(x); out.push(new Uint8Array(cur)); cur = null; continue; }
      if (x >= 0xF8) continue;
      if (x >= 0x80) { cur = null; continue; }
      cur.push(x);
    }
    return out;
  }

  // ---------------------------------------------------------------------
  // Hex
  // ---------------------------------------------------------------------
  function toHex(bytes) {
    var b = toByteArray(bytes), parts = [];
    for (var i = 0; i < b.length; i++) parts.push(hex2(b[i]));
    return parts.join(' ');
  }

  // Accepts "F0 43 10", "F0,43,10", "0xF0 0x43", "F04310", "F0H 43H". Throws on junk.
  function fromHex(str) {
    if (typeof str !== 'string') throw new TypeError('fromHex expects a string');
    var s = str.replace(/0x/gi, ' ').replace(/([0-9a-f]{2})h\b/gi, '$1').replace(/[\s,;:]+/g, ' ').trim();
    if (s === '') return new Uint8Array(0);
    var tokens = s.split(' '), out = [];
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      if (!/^[0-9a-fA-F]+$/.test(t)) throw new Error('Invalid hex: "' + t + '"');
      if (t.length === 1) t = '0' + t;
      if (t.length % 2) throw new Error('Odd-length hex token: "' + tokens[i] + '"');
      for (var j = 0; j < t.length; j += 2) out.push(parseInt(t.substr(j, 2), 16));
    }
    return new Uint8Array(out);
  }

  // ---------------------------------------------------------------------
  // Zones
  // ---------------------------------------------------------------------
  function validateZones(zones) {
    var errors = [], warnings = [];
    if (!Array.isArray(zones)) return { ok: false, errors: ['Zones must be a list'], warnings: [] };
    if (zones.length > MAX_KEYBOARD_PARTS) {
      errors.push('Too many keyboard parts: ' + zones.length + ' (the MODX allows at most ' + MAX_KEYBOARD_PARTS + ')');
    }
    var seen = {}, valid = [];
    zones.forEach(function (z, i) {
      var label = 'Zone ' + (i + 1);
      if (!z || typeof z !== 'object') { errors.push(label + ': missing settings'); return; }
      var velLo = z.velLo === undefined ? 1 : z.velLo;
      var velHi = z.velHi === undefined ? 127 : z.velHi;
      var bad = false;
      function rng(name, v, lo, hi, show) {
        if (!isInt(v) || v < lo || v > hi) { errors.push(label + ': ' + name + ' must be ' + show + ' (got ' + v + ')'); bad = true; }
      }
      rng('part', z.part, 1, 16, '1-16');
      rng('low key', z.lo, 0, 127, '0-127 (C-2..G8)');
      rng('high key', z.hi, 0, 127, '0-127 (C-2..G8)');
      rng('velocity low', velLo, 1, 127, '1-127');
      rng('velocity high', velHi, 1, 127, '1-127');
      if (isInt(z.part)) {
        label = 'Part ' + z.part;
        if (seen[z.part]) { errors.push('Part ' + z.part + ' is used by more than one zone'); bad = true; }
        seen[z.part] = true;
        if (z.part > MAX_KEYBOARD_PARTS && z.part <= 16) {
          warnings.push('Part ' + z.part + ': keyboard zones normally use Parts 1-8');
        }
      }
      if (!bad && z.lo > z.hi) { errors.push(label + ': low key ' + noteName(z.lo) + ' is above high key ' + noteName(z.hi)); bad = true; }
      if (!bad && velLo > velHi) { errors.push(label + ': velocity low ' + velLo + ' is above velocity high ' + velHi); bad = true; }
      if (!bad) valid.push({ part: z.part, lo: z.lo, hi: z.hi, velLo: velLo, velHi: velHi, layer: !!z.layer });
    });

    // Unintended overlaps: both key and velocity ranges overlap and neither zone is a layer.
    for (var a = 0; a < valid.length; a++) {
      for (var b = a + 1; b < valid.length; b++) {
        var A = valid[a], B = valid[b];
        var lo = Math.max(A.lo, B.lo), hi = Math.min(A.hi, B.hi);
        var vOverlap = Math.max(A.velLo, B.velLo) <= Math.min(A.velHi, B.velHi);
        if (lo <= hi && vOverlap && !A.layer && !B.layer) {
          warnings.push('Parts ' + A.part + ' and ' + B.part + ' overlap on ' + noteName(lo) + '-' + noteName(hi) +
            ' (mark one as a layer if that is intended)');
        }
      }
    }

    // Gaps across the 88-key range A-1 (21) .. C7 (108).
    if (valid.length) {
      var covered = [];
      for (var k = KEY88_LO; k <= KEY88_HI; k++) covered[k] = false;
      valid.forEach(function (z) {
        for (var n = Math.max(z.lo, KEY88_LO); n <= Math.min(z.hi, KEY88_HI); n++) covered[n] = true;
      });
      var start = -1;
      for (var n2 = KEY88_LO; n2 <= KEY88_HI + 1; n2++) {
        var c = n2 <= KEY88_HI ? covered[n2] : true;
        if (!c && start < 0) start = n2;
        if (c && start >= 0) {
          warnings.push('No part plays keys ' + noteName(start) + '-' + noteName(n2 - 1) + ' (gap)');
          start = -1;
        }
      }
    }
    return { ok: errors.length === 0, errors: errors, warnings: warnings };
  }

  // ---------------------------------------------------------------------
  // Monitor descriptions
  // ---------------------------------------------------------------------
  function addrHex(a) { return hex2(a[0]) + ' ' + hex2(a[1]) + ' ' + hex2(a[2]); }

  function describeSysex(b) {
    var p = parseSysex(b);
    if (p.kind === 'identityReply') {
      return 'SysEx Identity Reply: ' + (p.model ? 'Yamaha ' + p.model : 'family ' + hex2(p.family[0]) + ' ' + hex2(p.family[1])) +
        ' (version byte ' + hex2(b[10]) + ')';
    }
    if (p.kind === 'paramChange') return 'SysEx param reply ' + addrHex(p.address) + ' = ' + toHex(p.data);
    if (p.kind === 'bulkDump') {
      return 'SysEx bulk dump ' + addrHex(p.address) + ' (' + p.data.length + ' data bytes, checksum ' + (p.checksumOk ? 'OK' : 'BAD') + ')';
    }
    if (p.subtype === 'identityRequest') return 'SysEx Identity Request';
    if (p.subtype === 'paramRequest') return 'SysEx param request ' + addrHex(p.address);
    if (p.subtype === 'dumpRequest') return 'SysEx dump request ' + addrHex(p.address);
    if (b.length === 6 && b[1] === UNIVERSAL_NON_REALTIME && b[3] === 0x09 && b[4] === 0x01) return 'SysEx GM Mode On'; // DL p.188 (3-5-1-1)
    if (b.length === 8 && b[1] === UNIVERSAL_REALTIME && b[3] === 0x04 && b[4] === 0x01) return 'SysEx Master Volume ' + b[6]; // DL p.188 (3-5-2-1)
    return 'SysEx (' + b.length + ' bytes)';
  }

  function describeMidi(bytes) {
    var b;
    try { b = toByteArray(bytes); } catch (e) { return 'Invalid data'; }
    if (!b.length) return 'Empty message';
    var s = b[0];
    if (s < 0x80) return 'Data bytes ' + toHex(b);
    if (s === SYSEX_START) return describeSysex(b);
    if (s >= 0xF0) {
      // DL p.186-188 system common / real time
      switch (s) {
        case 0xF1: return 'MTC Quarter Frame';
        case 0xF2: return 'Song Position ' + (b.length >= 3 ? (b[1] | (b[2] << 7)) : '?');
        case 0xF3: return 'Song Select ' + (b.length >= 2 ? b[1] : '?');
        case 0xF6: return 'Tune Request';
        case 0xF7: return 'SysEx End';
        case 0xF8: return 'Clock';
        case 0xFA: return 'Start';
        case 0xFB: return 'Continue';
        case 0xFC: return 'Stop';
        case 0xFE: return 'Active Sensing';
        case 0xFF: return 'System Reset';
        default: return 'System message ' + hex2(s);
      }
    }
    var type = s & 0xF0, ch = (s & 0x0F) + 1, d1 = b[1], d2 = b[2];
    var need = (type === ST_PC || type === ST_CH_AT) ? 2 : 3;
    if (b.length < need) return 'Incomplete message ' + toHex(b);
    switch (type) {
      case ST_NOTE_OFF: return 'Note Off ch' + ch + ' ' + noteName(d1) + ' vel ' + d2;
      case ST_NOTE_ON:
        return d2 === 0 ? 'Note Off ch' + ch + ' ' + noteName(d1) + ' (Note On vel 0)'
          : 'Note On ch' + ch + ' ' + noteName(d1) + ' vel ' + d2;
      case ST_POLY_AT: return 'Key Aftertouch ch' + ch + ' ' + noteName(d1) + ' = ' + d2;
      case ST_CC:
        if (d1 === CC_BANK_MSB) return 'Bank MSB ' + d2 + ' (ch' + ch + ')';
        if (d1 === CC_BANK_LSB) return 'Bank LSB ' + d2 + ' (ch' + ch + ')';
        return 'CC' + d1 + (CC_NAMES[d1] ? ' ' + CC_NAMES[d1] : '') + ' ch' + ch + ' = ' + d2;
      case ST_PC: return 'Program Change ch' + ch + ' #' + d1 + ' (shows as ' + (d1 + 1) + ')';
      case ST_CH_AT: return 'Channel Aftertouch ch' + ch + ' = ' + d1;
      case ST_PITCH:
        var v = ((d2 << 7) | d1) - 8192;
        return 'Pitch Bend ch' + ch + ' ' + (v > 0 ? '+' : '') + v;
    }
    return 'Unknown ' + toHex(b);
  }

  // ---------------------------------------------------------------------
  // Read-only guard
  // ---------------------------------------------------------------------
  // True only for: identity request (DL p.188 3-5-1-2), parameter request
  // (DL p.188 3-5-6), dump request (DL p.188 3-5-5). Exact length and 7-bit fields.
  function isAllowedSafeRequest(bytes) {
    var b;
    try { b = toByteArray(bytes); } catch (e) { return false; }
    if (b.length === 6) {
      return b[0] === SYSEX_START && b[1] === UNIVERSAL_NON_REALTIME && b[2] <= 0x7F &&
        b[3] === 0x06 && b[4] === 0x01 && b[5] === SYSEX_END;
    }
    if (b.length === 10) {
      var hi = b[2] & 0xF0;
      return b[0] === SYSEX_START && b[1] === YAMAHA_ID && (hi === DEV_PARAM_REQ || hi === DEV_DUMP_REQ) &&
        b[3] === GROUP_HI && b[4] === GROUP_LO && b[5] === MODEL_ID &&
        b[6] <= 0x7F && b[7] <= 0x7F && b[8] <= 0x7F && b[9] === SYSEX_END;
    }
    return false;
  }

  var MODXCore = {
    noteName: noteName,
    noteNumber: noteNumber,
    pcDisplayToWire: pcDisplayToWire,
    pcWireToDisplay: pcWireToDisplay,
    performanceSelect: performanceSelect,
    yamahaChecksum: yamahaChecksum,
    buildParamRequest: buildParamRequest,
    buildDumpRequest: buildDumpRequest,
    buildParamChange: buildParamChange,
    buildBulkDump: buildBulkDump,
    parseSysex: parseSysex,
    splitSysex: splitSysex,
    toHex: toHex,
    fromHex: fromHex,
    validateZones: validateZones,
    describeMidi: describeMidi,
    isAllowedSafeRequest: isAllowedSafeRequest
  };

  global.MODXCore = MODXCore;
  if (typeof globalThis !== 'undefined') globalThis.MODXCore = MODXCore;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
