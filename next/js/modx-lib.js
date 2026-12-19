/* MODXLib — the MODX8+ SysEx library, built from the MODX Controller project
 * (Music-Studio/MODX-Controller, TypeScript source in code/modx-controller.bundle,
 * 430 checks on real MODX captures). Vendored here unchanged except: readPerformance
 * also returns each Part's tone values (cutoff, resonance, attack, release, dry
 * level, velocity limits) so the Synth Deck can show them, and (2.7.5) its pitch
 * bend range (bendUp / bendDown, Part 0x20 / 0x21) and Receive Pitch Bend (0x40
 * bit 6) so a LUMI's bend can be sized to it (js/midihub.js). Every address is cited
 * to the MODX Data List (DL p.n). Used by js/synthdeck-modx.js. */
var MODXLib = (function(exports) {
	Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
	const UNIVERSAL_NON_REALTIME = 126;
	const FAMILY_NAMES = {
		"68 06": "MODX6+",
		"69 06": "MODX7+",
		"6A 06": "MODX8+"
	};
	const NOTE_NAMES = [
		"C",
		"C#",
		"D",
		"D#",
		"E",
		"F",
		"F#",
		"G",
		"G#",
		"A",
		"A#",
		"B"
	];
	const NOTE_BASE = {
		C: 0,
		D: 2,
		E: 4,
		F: 5,
		G: 7,
		A: 9,
		B: 11
	};
	function isInt$1(v) {
		return typeof v === "number" && Number.isFinite(v) && Math.floor(v) === v;
	}
	function checkRange(name, v, lo, hi) {
		if (!isInt$1(v) || v < lo || v > hi) throw new RangeError(`${name} must be an integer ${lo}-${hi} (got ${String(v)})`);
		return v;
	}
	function toByteArray(bytes) {
		if (bytes == null) throw new TypeError("bytes required");
		if (bytes instanceof Uint8Array) return bytes;
		if (bytes instanceof ArrayBuffer) return new Uint8Array(bytes);
		const out = new Uint8Array(bytes.length);
		for (let i = 0; i < bytes.length; i++) out[i] = checkRange(`byte[${i}]`, bytes[i], 0, 255);
		return out;
	}
	function hex2(b) {
		return (b < 16 ? "0" : "") + b.toString(16).toUpperCase();
	}
	function checkData7(dataBytes) {
		const d = toByteArray(dataBytes);
		for (let i = 0; i < d.length; i++) checkRange(`data[${i}]`, d[i], 0, 127);
		return d;
	}
	function checkAddr(ah, am, al) {
		checkRange("ah", ah, 0, 127);
		checkRange("am", am, 0, 127);
		checkRange("al", al, 0, 127);
	}
	function noteName(n) {
		checkRange("note", n, 0, 127);
		return NOTE_NAMES[n % 12] + (Math.floor(n / 12) - 2);
	}
	function noteNumber(name) {
		if (typeof name !== "string") throw new TypeError("note name must be a string");
		const m = /^\s*([A-Ga-g])([#b]?)(-?\d+)\s*$/.exec(name);
		if (!m) throw new Error(`Invalid note name: "${name}" (expected e.g. C3, C#3, Bb-1)`);
		let pc = NOTE_BASE[m[1].toUpperCase()];
		if (m[2] === "#") pc += 1;
		if (m[2] === "b") pc -= 1;
		const n = (parseInt(m[3], 10) + 2) * 12 + pc;
		if (n < 0 || n > 127) throw new RangeError(`Note "${name}" is outside C-2..G8 (0-127)`);
		return n;
	}
	/** DL p.188 (3-5-6) PARAMETER REQUEST: F0 43 3n 7F 1C 07 ah am al F7 */
	function buildParamRequest(ah, am, al, dev = 0) {
		checkAddr(ah, am, al);
		checkRange("device", dev, 0, 15);
		return new Uint8Array([
			240,
			67,
			48 | dev,
			127,
			28,
			7,
			ah,
			am,
			al,
			247
		]);
	}
	/**
	* DL p.188 (3-5-5) DUMP REQUEST: F0 43 2n 7F 1C 07 ah am al F7
	* (The p.187 flow diagram shows data bytes here; the p.188 table has none, and real
	* requests without data were answered. docs/DISCREPANCIES.md #2.)
	*/
	function buildDumpRequest(ah, am, al, dev = 0) {
		checkAddr(ah, am, al);
		checkRange("device", dev, 0, 15);
		return new Uint8Array([
			240,
			67,
			32 | dev,
			127,
			28,
			7,
			ah,
			am,
			al,
			247
		]);
	}
	/** DL p.188 (3-5-3) PARAMETER CHANGE: F0 43 1n 7F 1C 07 ah am al dd.. F7 */
	function buildParamChange(ah, am, al, dataBytes, dev = 0) {
		checkAddr(ah, am, al);
		checkRange("device", dev, 0, 15);
		const d = checkData7(dataBytes);
		if (d.length < 1) throw new RangeError("Parameter change needs at least one data byte");
		const out = new Uint8Array(10 + d.length);
		out.set([
			240,
			67,
			16 | dev,
			127,
			28,
			7,
			ah,
			am,
			al
		], 0);
		out.set(d, 9);
		out[out.length - 1] = 247;
		return out;
	}
	function isYamahaModx(b) {
		return b.length >= 10 && b[0] === 240 && b[1] === 67 && b[3] === 127 && b[4] === 28 && b[b.length - 1] === 247;
	}
	function parseSysex(bytes) {
		const b = toByteArray(bytes);
		const res = {
			kind: "other",
			dev: null,
			address: null,
			byteCount: null,
			data: /* @__PURE__ */ new Uint8Array(0),
			checksumOk: null,
			subtype: "unknown"
		};
		if (b.length < 2 || b[0] !== 240 || b[b.length - 1] !== 247) return res;
		res.data = b.slice(1, b.length - 1);
		if (b.length === 15 && b[1] === UNIVERSAL_NON_REALTIME && b[3] === 6 && b[4] === 2 && b[5] === 67) {
			const fam = hex2(b[8]) + " " + hex2(b[9]);
			return {
				kind: "identityReply",
				dev: b[2],
				address: null,
				byteCount: null,
				data: b.slice(5, 14),
				checksumOk: null,
				family: [b[8], b[9]],
				model: FAMILY_NAMES[fam] ?? null,
				version: 1 + b[10] / 10
			};
		}
		if (b.length === 6 && b[1] === UNIVERSAL_NON_REALTIME && b[3] === 6 && b[4] === 1) {
			res.dev = b[2];
			res.subtype = "identityRequest";
			return res;
		}
		if (isYamahaModx(b)) {
			const hi = b[2] & 240;
			const dev = b[2] & 15;
			if (hi === 16 && b[5] === 7 && b.length >= 11) {
				const pd = b.slice(9, b.length - 1);
				return {
					kind: "paramChange",
					dev,
					address: [
						b[6],
						b[7],
						b[8]
					],
					byteCount: pd.length,
					data: pd,
					checksumOk: null
				};
			}
			if (hi === 0 && b.length >= 13 && b[7] === 7) {
				const count = b[5] << 7 | b[6];
				const covered = b.slice(7, b.length - 1);
				let sum = 0;
				for (let i = 0; i < covered.length; i++) sum += covered[i];
				return {
					kind: "bulkDump",
					dev,
					address: [
						b[8],
						b[9],
						b[10]
					],
					byteCount: count,
					data: b.slice(11, b.length - 2),
					checksumOk: (sum & 127) === 0,
					lengthOk: count === b.length - 9
				};
			}
			if ((hi === 48 || hi === 32) && b.length === 10 && b[5] === 7) {
				res.dev = dev;
				res.address = [
					b[6],
					b[7],
					b[8]
				];
				res.subtype = hi === 48 ? "paramRequest" : "dumpRequest";
				return res;
			}
		}
		return res;
	}
	/**
	* Splits a byte stream into complete F0..F7 messages. Real-time bytes (F8-FF) inside a SysEx
	* are skipped. Any other status byte aborts the partial message; a new F0 restarts.
	* Bytes outside SysEx are ignored. An incomplete tail is dropped.
	*/
	function splitSysex(bytes) {
		const b = toByteArray(bytes);
		const out = [];
		let cur = null;
		for (let i = 0; i < b.length; i++) {
			const x = b[i];
			if (x === 240) {
				cur = [x];
				continue;
			}
			if (cur === null) continue;
			if (x === 247) {
				cur.push(x);
				out.push(new Uint8Array(cur));
				cur = null;
				continue;
			}
			if (x >= 248) continue;
			if (x >= 128) {
				cur = null;
				continue;
			}
			cur.push(x);
		}
		return out;
	}
	function toHex(bytes) {
		const b = toByteArray(bytes);
		const parts = [];
		for (let i = 0; i < b.length; i++) parts.push(hex2(b[i]));
		return parts.join(" ");
	}
	/**
	* True only for: identity request (DL p.188 3-5-1-2), parameter request (DL p.188 3-5-6),
	* dump request (DL p.188 3-5-5). Exact length and 7-bit fields. These never change the MODX.
	*/
	function isAllowedSafeRequest(bytes) {
		let b;
		try {
			b = toByteArray(bytes);
		} catch {
			return false;
		}
		if (b.length === 6) return b[0] === 240 && b[1] === UNIVERSAL_NON_REALTIME && b[2] <= 127 && b[3] === 6 && b[4] === 1 && b[5] === 247;
		if (b.length === 10) {
			const hi = b[2] & 240;
			return b[0] === 240 && b[1] === 67 && (hi === 48 || hi === 32) && b[3] === 127 && b[4] === 28 && b[5] === 7 && b[6] <= 127 && b[7] <= 127 && b[8] <= 127 && b[9] === 247;
		}
		return false;
	}
	// src/core/blocks.ts
	const P191 = "DL p.191 Parameter Base Address";
	const P192 = "DL p.192 Bulk Dump Block";
	const CITE = `${P191}; ${P192}`;
	const COMMON_BLOCKS = {
		64: [
			"perfCommon",
			"Performance Common",
			94
		],
		65: [
			"reverb",
			"Reverb",
			71
		],
		66: [
			"variation",
			"Variation",
			72
		],
		67: [
			"adInsA",
			"Insertion A for A/D",
			68
		],
		68: [
			"adInsB",
			"Insertion B for A/D",
			68
		],
		69: [
			"masterEq",
			"Master EQ",
			21
		],
		70: [
			"masterFx",
			"Master Effect",
			72
		],
		71: [
			"arpCommon",
			"Arpeggio Common",
			13
		],
		72: [
			"msCommon",
			"Motion Seq Common Settings",
			6
		],
		73: [
			"msAdLaneSettings",
			"Motion Seq AD Part Lane Settings",
			64
		],
		74: [
			"superKnobLane",
			"Super Knob Lane Settings",
			15
		],
		75: [
			"superKnob",
			"Super Knob Settings",
			28
		],
		76: [
			"sceneCommon",
			"Scene Common",
			128
		],
		77: [
			"audition",
			"Audition",
			4
		],
		78: [
			"audioIn1",
			"Audio In Part1 (A/D)",
			28
		],
		79: [
			"audioIn2",
			"Audio In Part2 (USB)",
			23
		],
		80: [
			"commonKnobNames",
			"Assignable Knob Name",
			128
		],
		81: [
			"commonCtrl1",
			"Common/AD Controller 1-13",
			117
		],
		82: [
			"commonCtrl2",
			"Common/AD Controller 14-16",
			27
		]
	};
	const PART_BLOCKS_31 = {
		0: [
			"perfPart",
			"Performance Part",
			121
		],
		1: [
			"msPartLaneSettings",
			"Motion Seq Part/Lane Settings",
			64
		],
		2: [
			"insA",
			"Insertion A",
			68
		],
		3: [
			"insB",
			"Insertion B",
			68
		],
		4: [
			"lfo",
			"LFO",
			39
		],
		5: [
			"zone",
			"Zone Setting",
			17
		],
		6: [
			"arpPart",
			"Arpeggio Part",
			92
		]
	};
	/** What a block address means. Never throws: unknown addresses come back as scope "undocumented". */
	function describeBlock(ah, am, al) {
		const hi = am >> 4;
		const lo = am & 15;
		const undocumented = (why) => ({
			id: "undocumented",
			name: `Not in the Data List (${why})`,
			scope: "undocumented",
			size: null,
			cite: "none"
		});
		if (al !== 0 && ah !== 14 && ah !== 15) return undocumented("address low byte is not 00");
		if (ah === 14) return {
			id: "header",
			name: "Bulk Header",
			scope: "header",
			size: 0,
			cite: `${P192}; DL p.193 BULK CONTROL`
		};
		if (ah === 15) return {
			id: "footer",
			name: "Bulk Footer",
			scope: "footer",
			size: 0,
			cite: `${P192}; DL p.193 BULK CONTROL`
		};
		if (ah === 48) {
			const c = COMMON_BLOCKS[am];
			if (c) return {
				id: c[0],
				name: c[1],
				scope: "common",
				size: c[2],
				cite: CITE
			};
			if (hi <= 3 && lo <= 7) return {
				id: "msAdLaneSeq",
				name: "Motion Seq AD Part Lane Sequence",
				scope: "common",
				size: 50,
				cite: CITE,
				lane: hi,
				index: lo
			};
			if (hi === 6 && lo <= 7) return {
				id: "superKnobSeq",
				name: "Super Knob Sequence",
				scope: "common",
				size: 50,
				cite: CITE,
				index: lo
			};
			return undocumented("30 xx 00 is not a Performance Common block");
		}
		if (ah === 49) {
			const p = PART_BLOCKS_31[hi];
			if (p) return {
				id: p[0],
				name: p[1],
				scope: "part",
				size: p[2],
				cite: CITE,
				part: lo
			};
			return undocumented("31 xp 00 with x above 6");
		}
		if (ah >= 50 && ah <= 53) {
			if (hi <= 7) return {
				id: "msLaneSeq",
				name: `Motion Seq Lane ${ah - 49} Sequence`,
				scope: "part",
				size: 50,
				cite: CITE,
				part: lo,
				lane: ah - 50,
				index: hi
			};
			return undocumented("sequence number above 7");
		}
		if (ah === 54) {
			if (hi <= 7) return {
				id: "scenePart",
				name: "Scene Part",
				scope: "part",
				size: 26,
				cite: `${CITE}; DL p.213`,
				part: lo,
				index: hi
			};
			return undocumented("scene number above 7");
		}
		if (ah === 55 && hi === 0) return {
			id: "partKnobNames",
			name: "Assignable Knob Name",
			scope: "part",
			size: 128,
			cite: CITE,
			part: lo
		};
		if (ah === 56 && hi === 0) return {
			id: "partCtrl1",
			name: "Controller 1-13",
			scope: "part",
			size: 117,
			cite: CITE,
			part: lo
		};
		if (ah === 56 && hi === 1) return {
			id: "partCtrl2",
			name: "Controller 14-16",
			scope: "part",
			size: 27,
			cite: CITE,
			part: lo
		};
		if (ah === 65 && hi <= 7) return {
			id: "elementOsc",
			name: "Element Oscillator + Amplitude + Pitch",
			scope: "part",
			size: 103,
			cite: CITE,
			part: lo,
			index: hi,
			engine: "AWM2"
		};
		if (ah === 66 && hi <= 7) return {
			id: "elementFilter",
			name: "Element Filter + EQ + LFO",
			scope: "part",
			size: 70,
			cite: CITE,
			part: lo,
			index: hi,
			engine: "AWM2"
		};
		if (ah === 72 && hi === 0) return {
			id: "fmCommon",
			name: "FM Part Common",
			scope: "part",
			size: 86,
			cite: CITE,
			part: lo,
			engine: "FM-X"
		};
		if (ah === 73 && hi <= 7) return {
			id: "fmOperator",
			name: "FM Part Operator",
			scope: "part",
			size: 47,
			cite: CITE,
			part: lo,
			index: hi,
			engine: "FM-X"
		};
		if (ah >= 80 && ah <= 95 && am <= 72) return {
			id: "drumKey",
			name: "Drum Part Key",
			scope: "part",
			size: 47,
			cite: CITE,
			part: ah & 15,
			index: am,
			engine: "Drum"
		};
		return undocumented("no Performance block at this address");
	}
	/** Reads a .syx capture (one or many F0..F7 messages) into blocks and checks every message. */
	function parseDump(bytes) {
		const blocks = [];
		const errors = [];
		let device = null;
		splitSysex(bytes).forEach((msg, i) => {
			const p = parseSysex(msg);
			if (p.kind !== "bulkDump" || !p.address) {
				errors.push(`message ${i + 1}: not a MODX bulk dump message`);
				return;
			}
			const where = `message ${i + 1} (${toHex(p.address)})`;
			if (!p.checksumOk) errors.push(`${where}: checksum is wrong`);
			if (!p.lengthOk) errors.push(`${where}: byte count does not match the data length`);
			if (device === null) device = p.dev;
			blocks.push({
				ah: p.address[0],
				am: p.address[1],
				al: p.address[2],
				data: p.data
			});
		});
		return {
			blocks,
			errors,
			device
		};
	}
	/** Which Part numbers (0-based) a dump holds. */
	function partsIn(blocks) {
		const seen = /* @__PURE__ */ new Set();
		for (const b of blocks) {
			const info = describeBlock(b.ah, b.am, b.al);
			if (info.scope === "part" && info.part !== void 0) seen.add(info.part);
		}
		return [...seen].sort((a, b) => a - b);
	}
	/** AWM2 / FM-X / Drum, judged from which engine blocks the Part has. null = none found. */
	function partEngine(blocks, part) {
		const engines = /* @__PURE__ */ new Set();
		for (const b of blocks) {
			const info = describeBlock(b.ah, b.am, b.al);
			if (info.scope === "part" && info.part === part && info.engine) engines.add(info.engine);
		}
		if (engines.size !== 1) return null;
		return [...engines][0];
	}
	/** The block list a complete Part must have (DL p.192), as "id" or "id#index" / "id#lane.index". */
	function expectedPartBlockKeys(engine) {
		const keys = [
			"perfPart",
			"msPartLaneSettings",
			"insA",
			"insB",
			"lfo",
			"zone",
			"arpPart"
		];
		for (let lane = 0; lane < 4; lane++) for (let s = 0; s < 8; s++) keys.push(`msLaneSeq#${lane}.${s}`);
		for (let c = 0; c < 8; c++) keys.push(`scenePart#${c}`);
		keys.push("partKnobNames", "partCtrl1", "partCtrl2");
		if (engine === "AWM2") {
			for (let e = 0; e < 8; e++) keys.push(`elementOsc#${e}`);
			for (let e = 0; e < 8; e++) keys.push(`elementFilter#${e}`);
		} else if (engine === "FM-X") {
			keys.push("fmCommon");
			for (let o = 0; o < 8; o++) keys.push(`fmOperator#${o}`);
		} else for (let k = 0; k <= 72; k++) keys.push(`drumKey#${k}`);
		return keys;
	}
	/** The documented Performance Common block list (DL p.192): 19 named + 32 A/D lane sequences + 8 Super Knob sequences. */
	function expectedCommonBlockKeys() {
		const keys = Object.values(COMMON_BLOCKS).map((c) => c[0]);
		for (let lane = 0; lane < 4; lane++) for (let m = 0; m < 8; m++) keys.push(`msAdLaneSeq#${lane}.${m}`);
		for (let m = 0; m < 8; m++) keys.push(`superKnobSeq#${m}`);
		return keys;
	}
	function blockKey(b) {
		const info = describeBlock(b.ah, b.am, b.al);
		if (info.lane !== void 0 && info.index !== void 0) return `${info.id}#${info.lane}.${info.index}`;
		if (info.index !== void 0) return `${info.id}#${info.index}`;
		return info.id;
	}
	/** Compares a list of blocks (one Part, or the Common) against the documented list and sizes. */
	function checkBlockList(blocks, expected) {
		const have = /* @__PURE__ */ new Map();
		const extra = [];
		const wrongSize = [];
		for (const b of blocks) {
			const key = blockKey(b);
			const info = describeBlock(b.ah, b.am, b.al);
			if (have.has(key) || !expected.includes(key)) extra.push(`${key} (${toHex([
				b.ah,
				b.am,
				b.al
			])})`);
			have.set(key, b);
			if (info.size !== null && info.size !== b.data.length) wrongSize.push(`${key}: ${b.data.length} bytes, the Data List says ${info.size}`);
		}
		return {
			missing: expected.filter((k) => !have.has(k)),
			extra,
			wrongSize
		};
	}
	function findBlock(blocks, ah, am, al = 0) {
		return blocks.find((b) => b.ah === ah && b.am === am && b.al === al);
	}
	/** ASCII name stored in a block (Performance name, Part name): 20 bytes, space padded. */
	function readName(data, offset = 0, length = 20) {
		let s = "";
		for (let i = 0; i < length; i++) s += data[offset + i] ? String.fromCharCode(data[offset + i]) : " ";
		return s.replace(/\s+$/, "");
	}
	// src/core/params.ts
	/** Performance Common, block 30 40 00 (94 bytes) - DL p.197 */
	const PERF_COMMON = {
		ADDRESS: [
			48,
			64,
			0
		],
		name: 0,
		NAME_LENGTH: 20,
		tempo: 44,
		volume: 56
	};
	/** Arpeggio Common, block 30 47 00 (13 bytes) - DL p.200 */
	const ARP_COMMON = {
		ADDRESS: [
			48,
			71,
			0
		],
		masterSwitch: 3
	};
	/**
	* Scene Common, block 30 4C 00 (128 bytes) - DL p.202-203.
	* Offset 00 = Scene Select. Scene n (1-8) uses the 11 bytes from 0x10*(n-1) + 1.
	*/
	const SCENE_COMMON = {
		ADDRESS: [
			48,
			76,
			0
		],
		sceneSelect: 0,
		/** offset of a per-Scene field: base(scene) + field */
		base: (scene) => 16 * (scene - 1),
		arpSelect: 1,
		msSelect: 2,
		arpMaster: 3,
		msMaster: 4,
		arpMemorize: 5,
		msMemorize: 6,
		superKnobMemorize: 7,
		mixingMemorize: 8,
		aegMemorize: 9,
		arpMsFxMemorize: 10,
		superKnobValue: 11
	};
	/** Performance Part, block 31 0p 00 (121 bytes) - DL p.207-208 */
	const PART = {
		AH: 49,
		name: 0,
		NAME_LENGTH: 20,
		mainCategory: 20,
		subCategory: 21,
		partSwitch: 22,
		kbdCtrl: 23,
		mute: 24,
		velocityLow: 28,
		velocityHigh: 29,
		noteLow: 30,
		noteHigh: 31,
		bendUpper: 32,
		bendLower: 33,
		volume: 36,
		pan: 37,
		reverbSend: 41,
		variationSend: 42,
		dryLevel: 44,
		noteShift: 45,
		aegAttack: 70,
		aegDecay: 71,
		aegSustain: 72,
		aegRelease: 73,
		fegDepth: 78,
		cutoff: 80,
		resonance: 81,
		receiveSwitches: 64
	};
	/** Arpeggio Part, block 31 6p 00 (92 bytes) - DL p.210 */
	const ARP_PART = {
		AH: 49,
		AM_HI: 96,
		partArpSwitch: 0
	};
	/** Scene Part, block 36 cp 00 (26 bytes), c = Scene 0-7, p = Part 0-15 - DL p.213 */
	const SCENE_PART = {
		AH: 54,
		mute: 0,
		volume: 1,
		pan: 2,
		reverbSend: 3,
		variationSend: 4,
		dryLevel: 5,
		cutoff: 6,
		resonance: 7,
		fegDepth: 8,
		aegAttack: 9,
		aegDecay: 10,
		aegSustain: 11,
		aegRelease: 12
	};
	/** Limits used by the gates. */
	const LIMITS = {
		MAX_KEYBOARD_PARTS: 8,
		NOTE_SHIFT_MIN: -24,
		NOTE_SHIFT_MAX: 24,
		TEMPO_MIN: 5,
		TEMPO_MAX: 300
	};
	/** Reverb, block 30 41 00 (71 bytes) - DL p.197-198 */
	const REVERB = {
		ADDRESS: [
			48,
			65,
			0
		],
		type: 0,
		ret: 68
	};
	/** Variation, block 30 42 00 (72 bytes) - DL p.198 */
	const VARIATION = {
		ADDRESS: [
			48,
			66,
			0
		],
		type: 0,
		sideChainPart: 67,
		ret: 68,
		toReverb: 70,
		switch: 71
	};
	/** Master Effect, block 30 46 00 (72 bytes) - DL p.199-200 */
	const MASTER_FX = {
		ADDRESS: [
			48,
			70,
			0
		],
		type: 0,
		sideChainPart: 67
	};
	/** Super Knob Settings, block 30 4B 00 (28 bytes) - DL p.202 */
	const SUPER_KNOB = {
		ADDRESS: [
			48,
			75,
			0
		],
		value: 0,
		syncPart: 18
	};
	/**
	* Side Chain Part byte of an effect block (Variation, Master Effect, Insertion A/B):
	* "0: Part 1, 1: Part 2 - 15: Part 16, 16: A/D, 17: Master, 127: Off" - DL p.198, p.200, p.209, p.210
	*/
	const SIDE_CHAIN = {
		OFFSET: 67,
		LAST_PART: 15,
		AD: 16,
		MASTER: 17,
		OFF: 127
	};
	/** Insertion A / B of a Part, blocks 31 2p 00 and 31 3p 00 (68 bytes each) - DL p.209, p.210 */
	const INSERTION = {
		type: 0,
		sideChainPart: 67
	};
	/**
	* Controller Sets. Nine bytes per set, 16 sets:
	*   Common: block 30 51 00 = sets 1-13, block 30 52 00 = sets 14-16 - DL p.204-206
	*   Part:   block 38 0p 00 = sets 1-13, block 38 1p 00 = sets 14-16 - DL p.214-216
	*/
	const CTRL_SET = {
		BYTES: 9,
		SETS_IN_FIRST_BLOCK: 13,
		SETS_IN_SECOND_BLOCK: 3,
		source: 0,
		destination: 1
	};
	/** Controller Box Source numbers - DL p.178 "Control List" */
	const CTRL_SOURCE = {
		ASSIGN_KNOB_FIRST: 8,
		ASSIGN_KNOB_LAST: 15,
		ENV_FOLLOW_FIRST: 22,
		ENV_FOLLOW_LAST: 37
	};
	/** Controller Box Destination numbers of the COMMON controller sets - DL p.178-180 "Control List" */
	const COMMON_DEST = {
		OFF: 0,
		REVERB_PARAM_FIRST: 49,
		REVERB_PARAM_LAST: 72,
		VARIATION_PARAM_FIRST: 73,
		VARIATION_PARAM_LAST: 96,
		PART_ASSIGN_FIRST: 124,
		PART_ASSIGN_LAST: 251
	};
	// src/core/effects.ts
	const EFFECT_TYPES = [
		[
			0,
			0,
			"---",
			"THRU",
			false,
			144
		],
		[
			1,
			3,
			"REV",
			"HD HALL",
			false,
			144
		],
		[
			1,
			0,
			"REV",
			"REV-X HALL",
			false,
			144
		],
		[
			1,
			1,
			"REV",
			"R3 HALL",
			false,
			144
		],
		[
			1,
			2,
			"REV",
			"SPX HALL",
			false,
			144
		],
		[
			1,
			19,
			"REV",
			"HD ROOM",
			false,
			144
		],
		[
			1,
			16,
			"REV",
			"REV-X ROOM",
			false,
			144
		],
		[
			1,
			17,
			"REV",
			"R3 ROOM",
			false,
			144
		],
		[
			1,
			18,
			"REV",
			"SPX ROOM",
			false,
			144
		],
		[
			1,
			33,
			"REV",
			"HD PLATE",
			false,
			144
		],
		[
			1,
			32,
			"REV",
			"R3 PLATE",
			false,
			144
		],
		[
			1,
			48,
			"REV",
			"SPX STAGE",
			false,
			144
		],
		[
			1,
			64,
			"REV",
			"SPACE SIMULATOR",
			false,
			144
		],
		[
			1,
			80,
			"REV",
			"GATED REVERB",
			false,
			144
		],
		[
			1,
			88,
			"REV",
			"REVERSE REVERB",
			false,
			144
		],
		[
			2,
			0,
			"DLY",
			"CROSS DELAY",
			false,
			144
		],
		[
			2,
			16,
			"DLY",
			"TEMPO CROSS DELAY",
			false,
			144
		],
		[
			2,
			32,
			"DLY",
			"TEMPO DELAY MONO",
			false,
			144
		],
		[
			2,
			40,
			"DLY",
			"TEMPO DELAY STEREO",
			false,
			144
		],
		[
			2,
			48,
			"DLY",
			"CONTROL DELAY",
			false,
			144
		],
		[
			2,
			64,
			"DLY",
			"DELAY LR",
			false,
			144
		],
		[
			2,
			80,
			"DLY",
			"DELAY LCR",
			false,
			144
		],
		[
			2,
			96,
			"DLY",
			"ANALOG DELAY RETRO",
			false,
			144
		],
		[
			2,
			104,
			"DLY",
			"ANALOG DELAY MODERN",
			false,
			144
		],
		[
			3,
			0,
			"CHO",
			"G CHORUS",
			false,
			144
		],
		[
			3,
			16,
			"CHO",
			"2 MODULATOR",
			false,
			144
		],
		[
			3,
			32,
			"CHO",
			"SPX CHORUS",
			false,
			144
		],
		[
			3,
			48,
			"CHO",
			"SYMPHONIC",
			false,
			144
		],
		[
			3,
			64,
			"CHO",
			"ENSEMBLE DETUNE",
			false,
			144
		],
		[
			4,
			0,
			"FLG",
			"VCM FLANGER",
			false,
			144
		],
		[
			4,
			16,
			"FLG",
			"CLASSIC FLANGER",
			false,
			144
		],
		[
			4,
			32,
			"FLG",
			"TEMPO FLANGER",
			false,
			144
		],
		[
			4,
			48,
			"FLG",
			"DYNAMIC FLANGER",
			true,
			144
		],
		[
			4,
			8,
			"FLG",
			"CONTROL FLANGER",
			false,
			144
		],
		[
			5,
			0,
			"PHA",
			"VCM PHASER MONO",
			false,
			144
		],
		[
			5,
			16,
			"PHA",
			"VCM PHASER STEREO",
			false,
			144
		],
		[
			5,
			32,
			"PHA",
			"TEMPO PHASER",
			false,
			144
		],
		[
			5,
			48,
			"PHA",
			"DYNAMIC PHASER",
			true,
			144
		],
		[
			5,
			24,
			"PHA",
			"CONTROL PHASER",
			false,
			144
		],
		[
			6,
			0,
			"T&R",
			"AUTO PAN",
			false,
			144
		],
		[
			6,
			16,
			"T&R",
			"TREMOLO",
			false,
			144
		],
		[
			6,
			32,
			"T&R",
			"ROTARY SPEAKER 1",
			false,
			144
		],
		[
			6,
			48,
			"T&R",
			"ROTARY SPEAKER 2",
			false,
			144
		],
		[
			7,
			0,
			"DST",
			"AMP SIMULATOR 1",
			false,
			144
		],
		[
			7,
			16,
			"DST",
			"AMP SIMULATOR 2",
			false,
			144
		],
		[
			7,
			32,
			"DST",
			"COMP DISTORTION",
			false,
			144
		],
		[
			7,
			48,
			"DST",
			"COMP DISTORTION DELAY",
			false,
			144
		],
		[
			7,
			64,
			"DST",
			"US COMBO",
			false,
			144
		],
		[
			7,
			65,
			"DST",
			"JAZZ COMBO",
			false,
			144
		],
		[
			7,
			66,
			"DST",
			"US HIGH GAIN",
			false,
			144
		],
		[
			7,
			67,
			"DST",
			"BRITISH LEAD",
			false,
			144
		],
		[
			7,
			68,
			"DST",
			"MULTI FX",
			false,
			144
		],
		[
			7,
			69,
			"DST",
			"SMALL STEREO",
			false,
			144
		],
		[
			7,
			70,
			"DST",
			"BRITISH COMBO",
			false,
			144
		],
		[
			7,
			71,
			"DST",
			"BRITISH LEGEND",
			false,
			144
		],
		[
			8,
			0,
			"CMP",
			"VCM COMPRESSOR 376",
			true,
			144
		],
		[
			8,
			16,
			"CMP",
			"CLASSIC COMPRESSOR",
			true,
			144
		],
		[
			8,
			32,
			"CMP",
			"MULTI BAND COMP",
			true,
			144
		],
		[
			8,
			48,
			"CMP",
			"UNI COMP DOWN",
			true,
			144
		],
		[
			8,
			56,
			"CMP",
			"UNI COMP UP",
			true,
			144
		],
		[
			8,
			64,
			"CMP",
			"PARALLEL COMP",
			false,
			144
		],
		[
			10,
			0,
			"WAH",
			"VCM AUTO WAH",
			false,
			144
		],
		[
			10,
			16,
			"WAH",
			"VCM TOUCH WAH",
			false,
			144
		],
		[
			10,
			32,
			"WAH",
			"VCM PEDAL WAH",
			false,
			144
		],
		[
			11,
			0,
			"L-F",
			"LO-FI",
			false,
			145
		],
		[
			11,
			16,
			"L-F",
			"NOISY",
			false,
			145
		],
		[
			11,
			32,
			"L-F",
			"DIGITAL TURNTABLE",
			false,
			145
		],
		[
			11,
			48,
			"L-F",
			"BIT CRUSHER",
			false,
			145
		],
		[
			12,
			0,
			"TEC",
			"RING MODULATOR",
			true,
			145
		],
		[
			12,
			16,
			"TEC",
			"DYNAMIC RING MODULATOR",
			true,
			145
		],
		[
			12,
			32,
			"TEC",
			"DYNAMIC FILTER",
			true,
			145
		],
		[
			12,
			48,
			"TEC",
			"AUTO SYNTH",
			false,
			145
		],
		[
			12,
			56,
			"TEC",
			"SPIRALIZER P",
			false,
			145
		],
		[
			12,
			57,
			"TEC",
			"TEMPO SPIRALIZER P",
			false,
			145
		],
		[
			12,
			58,
			"TEC",
			"SPIRALIZER F",
			false,
			145
		],
		[
			12,
			59,
			"TEC",
			"TEMPO SPIRALIZER F",
			false,
			145
		],
		[
			12,
			64,
			"TEC",
			"ISOLATOR",
			false,
			145
		],
		[
			12,
			80,
			"TEC",
			"SLICE",
			false,
			145
		],
		[
			12,
			96,
			"TEC",
			"TECH MODULATION",
			false,
			145
		],
		[
			12,
			40,
			"TEC",
			"CONTROL FILTER",
			false,
			145
		],
		[
			12,
			112,
			"TEC",
			"VINYL BREAK",
			false,
			145
		],
		[
			12,
			120,
			"TEC",
			"BEAT REPEAT EVEN",
			false,
			145
		],
		[
			12,
			121,
			"TEC",
			"BEAT REPEAT TRIPLET",
			false,
			145
		],
		[
			12,
			122,
			"TEC",
			"BEAT REPEAT EVEN+TRIPLET",
			false,
			145
		],
		[
			12,
			123,
			"TEC",
			"BEAT REPEAT FREE",
			false,
			145
		],
		[
			13,
			0,
			"MSC",
			"VCM EQ 501",
			false,
			145
		],
		[
			13,
			8,
			"MSC",
			"PRESENCE",
			false,
			145
		],
		[
			13,
			16,
			"MSC",
			"HARMONIC ENHANCER",
			false,
			145
		],
		[
			13,
			24,
			"MSC",
			"STEREOPHONIC OPTIMIZER",
			false,
			145
		],
		[
			13,
			32,
			"MSC",
			"TALKING MODULATOR",
			false,
			145
		],
		[
			13,
			40,
			"MSC",
			"WAVE FOLDER",
			false,
			145
		],
		[
			13,
			41,
			"MSC",
			"VCM MINI FILTER",
			false,
			145
		],
		[
			13,
			42,
			"MSC",
			"VCM MINI BOOSTER",
			false,
			145
		],
		[
			13,
			48,
			"MSC",
			"DAMPER RESONANCE",
			false,
			145
		],
		[
			13,
			64,
			"MSC",
			"PITCH CHANGE",
			false,
			145
		],
		[
			13,
			80,
			"MSC",
			"EARLY REFLECTION",
			false,
			145
		],
		[
			13,
			96,
			"MSC",
			"VOCODER",
			true,
			145
		],
		[
			13,
			112,
			"MSC",
			"NOISE GATE+COMP+EQ",
			false,
			145
		]
	];
	/** Looks an effect type up by its two type bytes (first two bytes of an effect block). null = not in the list. */
	function effectType(msb, lsb) {
		const row = EFFECT_TYPES.find((r) => r[0] === msb && r[1] === lsb);
		if (!row) return null;
		return {
			msb: row[0],
			lsb: row[1],
			category: row[2],
			name: row[3],
			sideChain: row[4],
			cite: `DL p.${row[5]} Effect Type List`
		};
	}
	/** "HD HALL" or, for a code the list does not have, "type 01 7F (not in the Data List)". */
	function effectName(msb, lsb, slot = "system") {
		if (msb === 0 && lsb === 0) return slot === "system" ? "NO EFFECT" : "THRU";
		const t = effectType(msb, lsb);
		const hex = (n) => n.toString(16).toUpperCase().padStart(2, "0");
		return t ? t.name : `type ${hex(msb)} ${hex(lsb)} (not in the Data List)`;
	}
	// src/core/links.ts
	/** Reads the 16 controller sets out of the two blocks that hold them (13 + 3 sets, 9 bytes each). */
	function controllerSets(first, second) {
		const out = [];
		const read = (block, count, firstSet) => {
			if (!block || block.data.length !== count * CTRL_SET.BYTES) return;
			for (let i = 0; i < count; i++) {
				const o = i * CTRL_SET.BYTES;
				out.push({
					set: firstSet + i,
					source: block.data[o + CTRL_SET.source],
					destination: block.data[o + CTRL_SET.destination] << 7 | block.data[o + CTRL_SET.destination + 1]
				});
			}
		};
		read(first, CTRL_SET.SETS_IN_FIRST_BLOCK, 1);
		read(second, CTRL_SET.SETS_IN_SECOND_BLOCK, 1 + CTRL_SET.SETS_IN_FIRST_BLOCK);
		return out;
	}
	/** The Common controller sets that drive a Part's Assignable Knob ("Part p Assign k", DL p.179-180). */
	function commonKnobLinks(blocks) {
		const sets = controllerSets(findBlock(blocks, 48, 81), findBlock(blocks, 48, 82));
		const out = [];
		for (const s of sets) {
			if (s.destination < COMMON_DEST.PART_ASSIGN_FIRST || s.destination > COMMON_DEST.PART_ASSIGN_LAST) continue;
			const n = s.destination - COMMON_DEST.PART_ASSIGN_FIRST;
			const isKnob = s.source >= CTRL_SOURCE.ASSIGN_KNOB_FIRST && s.source <= CTRL_SOURCE.ASSIGN_KNOB_LAST;
			out.push({
				set: s.set,
				commonKnob: isKnob ? s.source - CTRL_SOURCE.ASSIGN_KNOB_FIRST + 1 : null,
				part: Math.floor(n / 8) + 1,
				knob: n % 8 + 1
			});
		}
		return out;
	}
	function sideChain(block, what, cite, out) {
		if (!block || block.data.length <= SIDE_CHAIN.OFFSET) return;
		const v = block.data[SIDE_CHAIN.OFFSET];
		if (v <= SIDE_CHAIN.LAST_PART) out.push({
			what,
			part: v + 1,
			cite
		});
	}
	/** Part numbers the Performance Common points at, other than the knob links. */
	function commonReferences(blocks) {
		const out = [];
		sideChain(findBlock(blocks, ...VARIATION.ADDRESS), "the Variation effect takes its side chain from", "DL p.198", out);
		sideChain(findBlock(blocks, 48, 67), "the A/D Insertion A takes its side chain from", "DL p.198", out);
		sideChain(findBlock(blocks, 48, 68), "the A/D Insertion B takes its side chain from", "DL p.199", out);
		sideChain(findBlock(blocks, ...MASTER_FX.ADDRESS), "the Master Effect takes its side chain from", "DL p.200", out);
		const lane = findBlock(blocks, 48, 74);
		const sk = findBlock(blocks, ...SUPER_KNOB.ADDRESS);
		if (lane && sk && lane.data[0] === 1 && sk.data.length > SUPER_KNOB.syncPart) out.push({
			what: "the Super Knob Motion Seq syncs to",
			part: sk.data[SUPER_KNOB.syncPart] + 1,
			cite: "DL p.202"
		});
		return out;
	}
	/** Part numbers one Part (0-based) points at: Insertion side chains and Envelope Follower sources. */
	function partReferences(blocks, part) {
		const out = [];
		sideChain(findBlock(blocks, 49, 32 | part), "its Insertion A takes its side chain from", `DL p.209 (${INSERTION.sideChainPart.toString(16)}h)`, out);
		sideChain(findBlock(blocks, 49, 48 | part), "its Insertion B takes its side chain from", `DL p.210 (${INSERTION.sideChainPart.toString(16)}h)`, out);
		for (const s of controllerSets(findBlock(blocks, 56, part), findBlock(blocks, 56, 16 | part))) {
			if (s.destination === 0) continue;
			if (s.source >= CTRL_SOURCE.ENV_FOLLOW_FIRST && s.source <= CTRL_SOURCE.ENV_FOLLOW_LAST) out.push({
				what: `its controller set ${s.set} follows the level of`,
				part: s.source - CTRL_SOURCE.ENV_FOLLOW_FIRST + 1,
				cite: "DL p.178, p.214-216"
			});
		}
		return out;
	}
	function isInt(v) {
		return typeof v === "number" && Number.isFinite(v) && Math.floor(v) === v;
	}
	function validateZones(zones) {
		const errors = [];
		const warnings = [];
		if (!Array.isArray(zones)) return {
			ok: false,
			errors: ["Zones must be a list"],
			warnings: []
		};
		if (zones.length > LIMITS.MAX_KEYBOARD_PARTS) errors.push(`Too many keyboard parts: ${zones.length} (the MODX allows at most ${LIMITS.MAX_KEYBOARD_PARTS})`);
		const seen = /* @__PURE__ */ new Set();
		const valid = [];
		zones.forEach((z, i) => {
			let label = `Zone ${i + 1}`;
			if (!z || typeof z !== "object") {
				errors.push(`${label}: missing settings`);
				return;
			}
			const velLo = z.velLo === void 0 ? 1 : z.velLo;
			const velHi = z.velHi === void 0 ? 127 : z.velHi;
			let bad = false;
			const rng = (name, v, lo, hi, show) => {
				if (!isInt(v) || v < lo || v > hi) {
					errors.push(`${label}: ${name} must be ${show} (got ${String(v)})`);
					bad = true;
				}
			};
			rng("part", z.part, 1, 16, "1-16");
			rng("low key", z.lo, 0, 127, "0-127 (C-2..G8)");
			rng("high key", z.hi, 0, 127, "0-127 (C-2..G8)");
			rng("velocity low", velLo, 1, 127, "1-127");
			rng("velocity high", velHi, 1, 127, "1-127");
			if (isInt(z.part)) {
				label = `Part ${z.part}`;
				if (seen.has(z.part)) {
					errors.push(`Part ${z.part} is used by more than one zone`);
					bad = true;
				}
				seen.add(z.part);
				if (z.part > LIMITS.MAX_KEYBOARD_PARTS && z.part <= 16) warnings.push(`Part ${z.part}: keyboard zones normally use Parts 1-8`);
			}
			if (!bad && z.lo > z.hi) {
				errors.push(`${label}: low key ${noteName(z.lo)} is above high key ${noteName(z.hi)}`);
				bad = true;
			}
			if (!bad && velLo > velHi) {
				errors.push(`${label}: velocity low ${velLo} is above velocity high ${velHi}`);
				bad = true;
			}
			if (!bad) valid.push({
				part: z.part,
				lo: z.lo,
				hi: z.hi,
				velLo,
				velHi,
				layer: !!z.layer
			});
		});
		for (let a = 0; a < valid.length; a++) for (let b = a + 1; b < valid.length; b++) {
			const A = valid[a];
			const B = valid[b];
			const lo = Math.max(A.lo, B.lo);
			const hi = Math.min(A.hi, B.hi);
			const vOverlap = Math.max(A.velLo, B.velLo) <= Math.min(A.velHi, B.velHi);
			if (lo <= hi && vOverlap && !A.layer && !B.layer) warnings.push(`Parts ${A.part} and ${B.part} overlap on ${noteName(lo)}-${noteName(hi)} (mark one as a layer if that is intended)`);
		}
		if (valid.length) {
			const covered = [];
			for (let k = 21; k <= 108; k++) covered[k] = false;
			for (const z of valid) for (let n = Math.max(z.lo, 21); n <= Math.min(z.hi, 108); n++) covered[n] = true;
			let start = -1;
			for (let n = 21; n <= 109; n++) {
				const c = n <= 108 ? covered[n] : true;
				if (!c && start < 0) start = n;
				if (c && start >= 0) {
					warnings.push(`No part plays keys ${noteName(start)}-${noteName(n - 1)} (gap)`);
					start = -1;
				}
			}
		}
		return {
			ok: errors.length === 0,
			errors,
			warnings
		};
	}
	// src/writer/gates.ts
	/** Checks a full Performance bulk (header ... footer) message by message, then as a whole. */
	function checkPerformanceBulk(messages, opts = {}) {
		const errors = [];
		const warnings = [];
		const blocks = [];
		let bytes = 0;
		messages.forEach((m, i) => {
			bytes += m.length;
			const p = parseSysex(m);
			const where = `message ${i + 1}`;
			if (p.kind !== "bulkDump" || !p.address) {
				errors.push(`${where}: not a MODX bulk dump message`);
				return;
			}
			const addr = toHex(p.address);
			if (!p.checksumOk) errors.push(`${where} (${addr}): checksum is wrong`);
			if (!p.lengthOk) errors.push(`${where} (${addr}): byte count is wrong`);
			const info = describeBlock(p.address[0], p.address[1], p.address[2]);
			if (info.scope === "undocumented") errors.push(`${where} (${addr}): this address is not in the Data List, so it may not be sent`);
			else if (info.size !== null && info.size !== p.data.length) errors.push(`${where} (${addr}, ${info.name}): ${p.data.length} data bytes, the Data List says ${info.size}`);
			blocks.push({
				ah: p.address[0],
				am: p.address[1],
				al: p.address[2],
				data: p.data
			});
		});
		let header = null;
		const first = blocks[0];
		const last = blocks[blocks.length - 1];
		if (!first || describeBlock(first.ah, first.am, first.al).scope !== "header") errors.push("The first message must be the Bulk Header");
		else header = [first.am, first.al];
		if (!last || describeBlock(last.ah, last.am, last.al).scope !== "footer") errors.push("The last message must be the Bulk Footer");
		else if (header && (last.am !== header[0] || last.al !== header[1])) errors.push("The Bulk Footer does not match the Bulk Header");
		const controls = blocks.filter((b) => ["header", "footer"].includes(describeBlock(b.ah, b.am, b.al).scope)).length;
		if (controls !== 2) errors.push(`Expected exactly one header and one footer, found ${controls} control messages`);
		const seen = /* @__PURE__ */ new Set();
		for (const b of blocks) {
			const k = toHex([
				b.ah,
				b.am,
				b.al
			]);
			if (seen.has(k)) errors.push(`Block ${k} is in the file twice`);
			seen.add(k);
		}
		const common = blocks.filter((b) => describeBlock(b.ah, b.am, b.al).scope === "common");
		const cc = checkBlockList(common, expectedCommonBlockKeys());
		cc.missing.forEach((k) => errors.push(`Performance Common: block ${k} is missing`));
		cc.extra.forEach((k) => errors.push(`Performance Common: unexpected block ${k}`));
		let name = null;
		let tempo = null;
		let volume = null;
		let arpMaster = null;
		const pc = common.find((b) => blockKey(b) === "perfCommon");
		if (pc && pc.data.length === 94) {
			name = readName(pc.data, PERF_COMMON.name, PERF_COMMON.NAME_LENGTH);
			for (let i = 0; i < PERF_COMMON.NAME_LENGTH; i++) {
				const c = pc.data[PERF_COMMON.name + i];
				if (c !== 0 && (c < 32 || c > 126)) errors.push(`Performance name: character ${i + 1} is not allowed (DL p.197)`);
			}
			if (!name) errors.push("The Performance has no name");
			tempo = pc.data[PERF_COMMON.tempo] << 7 | pc.data[PERF_COMMON.tempo + 1];
			if (tempo < LIMITS.TEMPO_MIN || tempo > LIMITS.TEMPO_MAX) errors.push(`Tempo ${tempo} is outside ${LIMITS.TEMPO_MIN}-${LIMITS.TEMPO_MAX} (DL p.197)`);
			volume = pc.data[PERF_COMMON.volume];
			if (volume === 0) warnings.push("Performance Volume is 0: nothing would be heard");
		}
		const typeOf = (address, size) => {
			const b = common.find((x) => x.ah === address[0] && x.am === address[1] && x.al === address[2]);
			return b && b.data.length === size ? effectName(b.data[0], b.data[1]) : null;
		};
		const reverb = typeOf(REVERB.ADDRESS, 71);
		const variation = typeOf(VARIATION.ADDRESS, 72);
		const masterEffect = typeOf(MASTER_FX.ADDRESS, 72);
		const ac = common.find((b) => blockKey(b) === "arpCommon");
		if (ac && ac.data.length === 13) arpMaster = ac.data[ARP_COMMON.masterSwitch] === 1;
		const parts = [];
		for (const p of partsIn(blocks)) {
			const mine = blocks.filter((b) => {
				const i = describeBlock(b.ah, b.am, b.al);
				return i.scope === "part" && i.part === p;
			});
			const engines = new Set(mine.map((b) => describeBlock(b.ah, b.am, b.al).engine).filter((e) => !!e));
			const who = `Part ${p + 1}`;
			if (engines.size !== 1) {
				errors.push(`${who}: needs the blocks of exactly one sound type, found ${engines.size ? [...engines].join(" + ") : "none"}`);
				continue;
			}
			const engine = [...engines][0];
			const pcz = checkBlockList(mine, expectedPartBlockKeys(engine));
			pcz.missing.forEach((k) => errors.push(`${who}: block ${k} is missing`));
			pcz.extra.forEach((k) => errors.push(`${who}: unexpected block ${k}`));
			const pb = mine.find((b) => blockKey(b) === "perfPart");
			const ab = mine.find((b) => blockKey(b) === "arpPart");
			if (!pb || pb.data.length !== 121) continue;
			const d = pb.data;
			const g = {
				part: p + 1,
				engine,
				name: readName(d, PART.name, PART.NAME_LENGTH),
				partSwitch: d[PART.partSwitch] === 1,
				kbdCtrl: d[PART.kbdCtrl] === 1,
				mute: d[PART.mute] === 1,
				noteLow: d[PART.noteLow],
				noteHigh: d[PART.noteHigh],
				velocityLow: d[PART.velocityLow],
				velocityHigh: d[PART.velocityHigh],
				volume: d[PART.volume],
				pan: d[PART.pan] - 64,
				noteShift: d[PART.noteShift] - 64,
				reverbSend: d[PART.reverbSend],
				variationSend: d[PART.variationSend],
				arpSwitch: !!ab && ab.data[ARP_PART.partArpSwitch] === 1
			};
			parts.push(g);
			if (d[PART.partSwitch] > 1 || d[PART.kbdCtrl] > 1 || d[PART.mute] > 1) errors.push(`${who}: a switch byte is not 0 or 1`);
			if (g.noteLow > g.noteHigh) errors.push(`${who}: low key ${noteName(g.noteLow)} is above high key ${noteName(g.noteHigh)}`);
			if (g.velocityLow < 1 || g.velocityHigh < 1 || g.velocityLow > g.velocityHigh) errors.push(`${who}: velocity limits ${g.velocityLow}-${g.velocityHigh} are not valid (1-127, low <= high)`);
			if (d[PART.pan] < 1) errors.push(`${who}: pan byte 00 is not allowed (01-7F)`);
			if (engine !== "Drum" && (d[PART.noteShift] < 40 || d[PART.noteShift] > 88)) errors.push(`${who}: Note Shift ${g.noteShift} is outside -24..+24`);
			if (g.kbdCtrl && g.part > LIMITS.MAX_KEYBOARD_PARTS) errors.push(`${who}: Keyboard Control is On, but it only works on Parts 1-8`);
			if (g.arpSwitch && arpMaster) warnings.push(`${who}: its arpeggio will run (Part Arp Switch and Arp Master are both On)`);
		}
		if (!parts.length) errors.push("The file holds no Part");
		const kbd = parts.filter((p) => p.kbdCtrl && p.partSwitch);
		if (kbd.length > LIMITS.MAX_KEYBOARD_PARTS) errors.push(`Too many keyboard Parts: ${kbd.length} (the MODX allows ${LIMITS.MAX_KEYBOARD_PARTS})`);
		const have = new Set(parts.map((p) => p.part));
		const links = commonKnobLinks(blocks);
		for (const l of links) if (!have.has(l.part)) warnings.push(`A Performance knob is linked to Part ${l.part}, which is not in the file (Common controller set ${l.set}, DL p.179-180)`);
		for (const r of commonReferences(blocks)) if (!have.has(r.part)) warnings.push(`In the Performance settings, ${r.what} Part ${r.part}, which is not in the file (${r.cite})`);
		for (const p of parts) {
			for (const r of partReferences(blocks, p.part - 1)) if (!have.has(r.part)) warnings.push(`Part ${p.part}: ${r.what} Part ${r.part}, which is not in the file (${r.cite})`);
			if (p.kbdCtrl && p.partSwitch && p.volume === 0 && !p.mute) warnings.push(`Part ${p.part} ("${p.name}") has volume 0: it would be silent`);
		}
		const layers = new Set(opts.layers ?? []);
		const zr = validateZones(kbd.map((p) => ({
			part: p.part,
			lo: p.noteLow,
			hi: p.noteHigh,
			velLo: p.velocityLow,
			velHi: p.velocityHigh,
			layer: layers.has(p.part)
		})));
		errors.push(...zr.errors);
		warnings.push(...zr.warnings);
		const scenes = [];
		const sc = common.find((b) => blockKey(b) === "sceneCommon");
		if (sc && sc.data.length === 128) for (let s = 1; s <= 8; s++) {
			const mixing = sc.data[SCENE_COMMON.base(s) + SCENE_COMMON.mixingMemorize] === 1;
			const sp = {
				scene: s,
				mixing,
				parts: []
			};
			for (const p of parts) {
				const sb = blocks.find((b) => b.ah === SCENE_PART.AH && b.am === (s - 1 << 4 | p.part - 1) && b.al === 0);
				if (sb && sb.data.length === 26) {
					sp.parts.push({
						part: p.part,
						mute: sb.data[SCENE_PART.mute] === 1,
						volume: sb.data[SCENE_PART.volume]
					});
					if (mixing && sb.data[SCENE_PART.pan] < 1) errors.push(`Scene ${s}, Part ${p.part}: pan byte 00 is not allowed`);
				}
			}
			if (mixing && sp.parts.length && sp.parts.every((x) => x.mute)) warnings.push(`Scene ${s} mutes every Part: it would be silent`);
			scenes.push(sp);
		}
		return {
			ok: errors.length === 0,
			errors,
			warnings,
			messages: messages.length,
			bytes,
			header,
			name,
			tempo,
			volume,
			arpMaster,
			reverb,
			variation,
			masterEffect,
			links,
			parts,
			scenes
		};
	}
	// src/writer/tweak.ts
	const int = (name, v, lo, hi) => checkRange(name, Number(v), lo, hi);
	const onOff = (v) => {
		const s = String(v).toLowerCase();
		if ([
			"on",
			"1",
			"true",
			"yes"
		].includes(s)) return 1;
		if ([
			"off",
			"0",
			"false",
			"no"
		].includes(s)) return 0;
		throw new Error(`Say on or off, not "${v}"`);
	};
	const plain = (label, lo, hi) => (v) => {
		const n = int(label, v, lo, hi);
		return {
			data: [n],
			shown: String(n)
		};
	};
	const centred = (label, lo, hi) => (v) => {
		const n = int(label, v, lo, hi);
		return {
			data: [64 + n],
			shown: n > 0 ? `+${n}` : String(n)
		};
	};
	const note = (label) => (v) => {
		const n = typeof v === "number" ? v : noteNumber(String(v));
		checkRange(label, n, 0, 127);
		return {
			data: [n],
			shown: noteName(n)
		};
	};
	const toggle = () => (v) => {
		const n = onOff(v);
		return {
			data: [n],
			shown: n ? "On" : "Off"
		};
	};
	/** Part fields, block 31 0p 00 (DL p.207-208) */
	const PART_FIELDS = {
		volume: {
			offset: PART.volume,
			cite: "DL p.207",
			label: "Volume",
			encode: plain("Volume", 0, 127)
		},
		pan: {
			offset: PART.pan,
			cite: "DL p.207",
			label: "Pan",
			encode: (v) => {
				const n = int("Pan", v, -63, 63);
				return {
					data: [64 + n],
					shown: n === 0 ? "C" : n < 0 ? `L${-n}` : `R${n}`
				};
			}
		},
		noteShift: {
			offset: PART.noteShift,
			cite: "DL p.207",
			label: "Note Shift",
			encode: centred("Note Shift", LIMITS.NOTE_SHIFT_MIN, LIMITS.NOTE_SHIFT_MAX)
		},
		noteLow: {
			offset: PART.noteLow,
			cite: "DL p.207",
			label: "Note Limit Low",
			encode: note("Note Limit Low")
		},
		noteHigh: {
			offset: PART.noteHigh,
			cite: "DL p.207",
			label: "Note Limit High",
			encode: note("Note Limit High")
		},
		velocityLow: {
			offset: PART.velocityLow,
			cite: "DL p.207",
			label: "Velocity Limit Low",
			encode: plain("Velocity Limit Low", 1, 127)
		},
		velocityHigh: {
			offset: PART.velocityHigh,
			cite: "DL p.207",
			label: "Velocity Limit High",
			encode: plain("Velocity Limit High", 1, 127)
		},
		mute: {
			offset: PART.mute,
			cite: "DL p.207",
			label: "Mute",
			encode: toggle()
		},
		partSwitch: {
			offset: PART.partSwitch,
			cite: "DL p.207",
			label: "Part Switch",
			encode: toggle()
		},
		kbdCtrl: {
			offset: PART.kbdCtrl,
			cite: "DL p.207",
			label: "Keyboard Control",
			encode: (v, part) => {
				const n = onOff(v);
				if (n && part > LIMITS.MAX_KEYBOARD_PARTS) throw new Error(`Keyboard Control is fixed Off for Part 9 or later (DL p.207); Part ${part} cannot have it`);
				return {
					data: [n],
					shown: n ? "On" : "Off"
				};
			}
		},
		reverbSend: {
			offset: PART.reverbSend,
			cite: "DL p.207",
			label: "Reverb Send",
			encode: plain("Reverb Send", 0, 127)
		},
		variationSend: {
			offset: PART.variationSend,
			cite: "DL p.207",
			label: "Variation Send",
			encode: plain("Variation Send", 0, 127)
		},
		dryLevel: {
			offset: PART.dryLevel,
			cite: "DL p.207",
			label: "Dry Level",
			encode: plain("Dry Level", 0, 127)
		},
		cutoff: {
			offset: PART.cutoff,
			cite: "DL p.208",
			label: "Filter Cutoff",
			encode: centred("Filter Cutoff", -64, 63)
		},
		resonance: {
			offset: PART.resonance,
			cite: "DL p.208",
			label: "Filter Resonance",
			encode: centred("Filter Resonance", -64, 63)
		},
		attack: {
			offset: PART.aegAttack,
			cite: "DL p.208",
			label: "AEG Attack Time",
			encode: centred("AEG Attack Time", -64, 63)
		},
		release: {
			offset: PART.aegRelease,
			cite: "DL p.208",
			label: "AEG Release Time",
			encode: centred("AEG Release Time", -64, 63)
		}
	};
	/** Performance Common fields, block 30 40 00 (DL p.197) */
	const COMMON_FIELDS = {
		volume: {
			offset: PERF_COMMON.volume,
			cite: "DL p.197",
			label: "Performance Volume",
			encode: plain("Performance Volume", 0, 127)
		},
		tempo: {
			offset: PERF_COMMON.tempo,
			cite: "DL p.197",
			label: "Tempo",
			encode: (v) => {
				const n = int("Tempo", v, LIMITS.TEMPO_MIN, LIMITS.TEMPO_MAX);
				return {
					data: [n >> 7 & 127, n & 127],
					shown: String(n)
				};
			}
		}
	};
	function make(what, cite, address, data, dev) {
		const message = buildParamChange(address[0], address[1], address[2], data, dev);
		return {
			what,
			cite,
			address,
			data,
			message,
			readback: buildParamRequest(address[0], address[1], address[2], dev),
			expectedReply: message
		};
	}
	/** One value of one Part (1-16). */
	function partTweak(part, field, value, dev = 0) {
		checkRange("Part", part, 1, 16);
		const f = PART_FIELDS[field];
		if (!f) throw new Error(`Unknown Part setting "${field}". Known: ${Object.keys(PART_FIELDS).join(", ")}`);
		const { data, shown } = f.encode(value, part);
		return make(`Part ${part}: ${f.label} = ${shown}`, f.cite, [
			PART.AH,
			part - 1,
			f.offset
		], data, dev);
	}
	/** One value of the Performance Common. */
	function commonTweak(field, value, dev = 0) {
		const f = COMMON_FIELDS[field];
		if (!f) throw new Error(`Unknown Performance setting "${field}". Known: ${Object.keys(COMMON_FIELDS).join(", ")}`);
		const { data, shown } = f.encode(value, 0);
		return make(`${f.label} = ${shown}`, f.cite, [
			PERF_COMMON.ADDRESS[0],
			PERF_COMMON.ADDRESS[1],
			f.offset
		], data, dev);
	}
	/** The dry-run line for a tweak. */
	function describeTweak(t) {
		return `${t.what}  [${t.cite}]\n  send     ${toHex(t.message)}\n  read     ${toHex(t.readback)}\n  expect   ${toHex(t.expectedReply)}`;
	}
	// src/app/lib-entry.ts
	/** Dump Request for the Performance in the edit buffer (DL p.193 "Performance Edit Buffer"; proven on the MODX, RUN-3). */
	const EDIT_BUFFER_REQUEST = buildDumpRequest(14, 37, 0);
	/** Parameter Request for the selected Scene (DL p.202 Scene Select, block 30 4C 00; proven RUN-4). */
	const SCENE_SELECT_REQUEST = buildParamRequest(48, 76, SCENE_COMMON.sceneSelect);
	/** Scene CC value for Scene 1-8: 0-15 = Scene 1, 16-31 = Scene 2 ... (RM p.233); proven with CC 92 on channel 1 (RUN-4). */
	const sceneValue = (scene) => (scene - 1) * 16;
	const sceneFromValue = (v) => Math.min(8, Math.floor(v / 16) + 1);
	const isData = (b) => !["header", "footer"].includes(describeBlock(b.ah, b.am, b.al).scope);
	function concat(messages) {
		const out = new Uint8Array(messages.reduce((n, m) => n + m.length, 0));
		let i = 0;
		for (const m of messages) {
			out.set(m, i);
			i += m.length;
		}
		return out;
	}
	/** True for a bulk dump message (F0 43 0n 7F 1C ...). */
	function isBulkMessage(m) {
		return m.length > 10 && m[0] === 240 && m[1] === 67 && (m[2] & 240) === 0 && m[3] === 127 && m[4] === 28;
	}
	/** Bulk header / footer address of a bulk message, or null. */
	function bulkAddress(m) {
		return isBulkMessage(m) ? [
			m[8],
			m[9],
			m[10]
		] : null;
	}
	/** A Part's Pitch Bend Range Upper / Lower (DL p.207: 10-58 = -48..+24 half steps); null outside it. */
	function bendRange(v) {
		return Number.isInteger(v) && v >= 16 && v <= 88 ? v - 64 : null;
	}
	/** Reads a whole edit-buffer readback (header ... footer) into what the screen shows. */
	function readPerformance(messages) {
		const parsed = parseDump(concat(messages));
		const undocumented = parsed.blocks.filter((b) => describeBlock(b.ah, b.am, b.al).scope === "undocumented");
		const report = checkPerformanceBulk(messages.filter((m) => {
			const a = bulkAddress(m);
			return a ? describeBlock(a[0], a[1], a[2]).scope !== "undocumented" : false;
		}));
		const blocks = parsed.blocks;
		const scene = findBlock(blocks, SCENE_COMMON.ADDRESS[0], SCENE_COMMON.ADDRESS[1]);
		const parts = partsIn(blocks).map((p) => {
			const d = findBlock(blocks, PART.AH, p).data;
			const gp = report.parts.find((x) => x.part === p + 1);
			return {
				part: p + 1,
				name: gp?.name ?? readName(d).trim(),
				engine: partEngine(blocks, p),
				noteLow: d[PART.noteLow],
				noteHigh: d[PART.noteHigh],
				noteLowName: noteName(d[PART.noteLow]),
				noteHighName: noteName(d[PART.noteHigh]),
				volume: d[PART.volume],
				pan: d[PART.pan] - 64,
				noteShift: d[PART.noteShift] - 64,
				mute: !!d[PART.mute],
				partSwitch: !!d[PART.partSwitch],
				kbdCtrl: !!d[PART.kbdCtrl],
				reverbSend: d[PART.reverbSend],
				variationSend: d[PART.variationSend],
				dryLevel: d[PART.dryLevel],
				velocityLow: d[PART.velocityLow],
				velocityHigh: d[PART.velocityHigh],
				cutoff: d[PART.cutoff] - 64,
				resonance: d[PART.resonance] - 64,
				attack: d[PART.aegAttack] - 64,
				release: d[PART.aegRelease] - 64,
				bendUp: bendRange(d[PART.bendUpper]),
				bendDown: bendRange(d[PART.bendLower]),
				receiveBend: d[PART.receiveSwitches] === void 0 ? true : !!(d[PART.receiveSwitches] & 64)
			};
		});
		const common = findBlock(blocks, PERF_COMMON.ADDRESS[0], PERF_COMMON.ADDRESS[1]);
		return {
			name: report.name ?? (common ? readName(common.data).trim() : ""),
			tempo: report.tempo,
			volume: report.volume,
			reverb: report.reverb,
			variation: report.variation,
			masterEffect: report.masterEffect,
			parts,
			scenes: report.scenes,
			sceneSelect: scene ? scene.data[SCENE_COMMON.sceneSelect] + 1 : null,
			blocks: blocks.filter(isData).length,
			undocumented: undocumented.length,
			problems: [...parsed.errors, ...report.errors]
		};
	}
	/** A Parameter Change the app may send: only the cited fields of tweak.ts, in the edit buffer (never System, never Store). */
	function isAllowedEdit(bytes) {
		const p = parseSysex(Uint8Array.from(bytes));
		if (p.kind !== "paramChange" || !p.address) return false;
		const [ah, am, al] = p.address;
		const len = p.data.length;
		const fits = (f, size) => f.offset === al && len === size;
		if (ah === PART.AH && am <= 15) return Object.entries(PART_FIELDS).some(([, f]) => fits(f, 1));
		if (ah === PERF_COMMON.ADDRESS[0] && am === PERF_COMMON.ADDRESS[1]) return Object.entries(COMMON_FIELDS).some(([k, f]) => fits(f, k === "tempo" ? 2 : 1));
		return false;
	}
	/** A whole Performance the app may send: header 0E 25 00 (edit buffer) and every gate passes. */
	function checkEditBufferBulk(messages) {
		const report = checkPerformanceBulk(messages);
		const errors = [...report.errors];
		const head = bulkAddress(messages[0] ?? /* @__PURE__ */ new Uint8Array());
		const foot = bulkAddress(messages[messages.length - 1] ?? /* @__PURE__ */ new Uint8Array());
		if (!head || head[0] !== 14 || head[1] !== 37 || head[2] !== 0) errors.push("The first message must be the edit-buffer header 0E 25 00");
		if (!foot || foot[0] !== 15 || foot[1] !== 37 || foot[2] !== 0) errors.push("The last message must be the edit-buffer footer 0F 25 00");
		return {
			ok: errors.length === 0,
			errors,
			report
		};
	}
	/** Compares what was sent with what the MODX gave back, block by block. */
	function compareBulk(sent, back) {
		const key = (b) => toHex([
			b.ah,
			b.am,
			b.al
		]);
		const s = parseDump(concat(sent)).blocks.filter(isData);
		const r = new Map(parseDump(concat(back)).blocks.filter(isData).map((b) => [key(b), toHex(b.data)]));
		const out = {
			identical: 0,
			total: s.length,
			missing: [],
			different: []
		};
		for (const b of s) {
			const other = r.get(key(b));
			if (other === void 0) out.missing.push(key(b));
			else if (other !== toHex(b.data)) out.different.push(key(b));
			else out.identical++;
		}
		return out;
	}
	/** Splits a .syx byte string into messages. */
	function splitMessages(bytes) {
		const b = Uint8Array.from(bytes);
		const out = [];
		let start = -1;
		for (let i = 0; i < b.length; i++) if (b[i] === 240) start = i;
		else if (b[i] === 247 && start >= 0) {
			out.push(b.slice(start, i + 1));
			start = -1;
		}
		return out;
	}
	exports.COMMON_FIELDS = COMMON_FIELDS;
	exports.EDIT_BUFFER_REQUEST = EDIT_BUFFER_REQUEST;
	exports.PART_FIELDS = PART_FIELDS;
	exports.SCENE_SELECT_REQUEST = SCENE_SELECT_REQUEST;
	exports.buildDumpRequest = buildDumpRequest;
	exports.buildParamRequest = buildParamRequest;
	exports.bulkAddress = bulkAddress;
	exports.checkEditBufferBulk = checkEditBufferBulk;
	exports.commonTweak = commonTweak;
	exports.compareBulk = compareBulk;
	exports.describeTweak = describeTweak;
	exports.isAllowedEdit = isAllowedEdit;
	exports.isAllowedSafeRequest = isAllowedSafeRequest;
	exports.isBulkMessage = isBulkMessage;
	exports.noteName = noteName;
	exports.noteNumber = noteNumber;
	exports.partTweak = partTweak;
	exports.readPerformance = readPerformance;
	exports.sceneFromValue = sceneFromValue;
	exports.sceneValue = sceneValue;
	exports.splitMessages = splitMessages;
	exports.toHex = toHex;
	return exports;
})({});

if (typeof window !== 'undefined') window.MODXLib = MODXLib;
