/* soundLAB live auto-tune (AudioWorklet 'sl-voice-tune') for the Voice page's
 * Hear myself. Loaded after js/pitch-detector.js, js/voice-dsp.js and
 * js/voice-tune.js into the same worklet scope (their UMD wrappers put
 * SLPitchDetector / SLVoiceDSP / SLVoiceTune on the worklet's global), so the
 * page, the tests and this processor share ONE pitch engine and ONE tuner.
 *
 * In: mono voice. Out: the same voice, tuned (see js/voice-tune.js). Every
 * HOP samples the newest WIN samples are read for pitch (halved to ~24 kHz
 * first at 44.1 / 48 kHz, as the main-page detector does), the tracker
 * decides one hop late, the planner turns it into a correction and the
 * shifter's read speed ramps to it over the next hop.
 * Messages in:  {set: {mask, speed, amount, keepVibrato}}, {bypass: bool}
 * Messages out: {latency (s), midi, corr} about 4 times a second.
 */
/* global registerProcessor, sampleRate, AudioWorkletProcessor, SLPitchDetector, SLVoiceDSP, SLVoiceTune */
(function () {
  'use strict';
  var HOP = 512, WIN = 2048; // a pitch look every ~11 ms keeps the audio thread light

  class Tune extends AudioWorkletProcessor {
    constructor(options) {
      super();
      var self = this, o = (options && options.processorOptions) || {};
      this.sr = sampleRate;
      this.dec = sampleRate >= 40000 ? 2 : 1;
      this.ring = new Float32Array(WIN);
      this.small = new Float32Array(WIN / this.dec);
      this.since = 0;
      this.tracker = SLVoiceDSP.tracker({ lag: 1, gate: o.gate || 0.004 });
      this.plan = SLVoiceTune.planner(o);
      this.shift = SLVoiceTune.shifter(sampleRate, { live: true });
      this.r = 1; this.rTo = 1; this.period = NaN; this.midi = NaN; this.corr = 0;
      this.bypass = !!o.bypass;
      this.tell = 0;
      this.port.onmessage = function (e) {
        var d = e.data || {};
        if (d.set) self.plan.set(d.set);
        if ('bypass' in d) self.bypass = !!d.bypass;
      };
    }
  }

  Tune.prototype.analyse = function () {
    var dec = this.dec, small = this.small, ring = this.ring, i, rms = 0;
    for (i = 0; i < small.length; i++) small[i] = dec === 2 ? (ring[2 * i] + ring[2 * i + 1]) * 0.5 : ring[i];
    for (i = WIN - HOP; i < WIN; i++) rms += ring[i] * ring[i];
    rms = Math.sqrt(rms / HOP);
    var c = SLPitchDetector.candidates(small, this.sr / dec, { minFrequency: 65, maxFrequency: 1100, noiseFloor: 0.004 });
    var fr = this.tracker.push({ t: 0, rms: rms, cands: c ? c.list : [] });
    if (!fr) return;
    this.midi = fr.midi;
    var st = this.plan.step(fr.midi, HOP / this.sr);
    this.corr = st.corr;
    if (isFinite(fr.midi)) this.period = this.sr / (440 * Math.pow(2, (fr.midi - 69) / 12));
    this.rTo = Math.pow(2, st.corr / 12);
  };

  Tune.prototype.process = function (inputs, outputs) {
    var inp = inputs[0] && inputs[0][0], out = outputs[0] && outputs[0][0];
    if (!out) return true;
    if (!inp) { out.fill(0); return true; }
    if (this.bypass) { out.set(inp); return true; }
    var n = inp.length;
    this.ring.copyWithin(0, n);
    this.ring.set(inp, WIN - n);
    this.since += n;
    if (this.since >= HOP) { this.since -= HOP; this.analyse(); }
    // ramp the read speed toward the newest correction over one hop
    var step = (this.rTo - this.r) * Math.min(1, n / HOP), r0 = this.r, r1 = this.r + step;
    this.shift.process(inp, out, r0, r1, this.period);
    this.r = r1;
    this.tell += n;
    if (this.tell >= this.sr / 4) {
      this.tell = 0;
      this.port.postMessage({ latency: this.shift.latency() / this.sr, midi: this.midi, corr: this.corr });
    }
    return true;
  };

  registerProcessor('sl-voice-tune', Tune);
})();
