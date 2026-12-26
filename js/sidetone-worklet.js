/* soundLAB Hear myself (AudioWorklet 'sl-sidetone'). Loaded after
 * js/sidetone-dsp.js into the same worklet scope (its UMD wrapper puts
 * SLSidetone on the worklet's global), so the page's tests and this processor
 * run ONE smoother.
 *
 * In: the input as Chrome hands it over (stereo: input 1 left, input 2 right).
 * Out: the chosen side, mono, one render block late, with every gap Chrome
 * filled with digital silence played as a short loop of what was just heard
 * (see js/sidetone-dsp.js: why the gaps come and how they are hidden).
 * Messages in:  {side: 'left'|'right'|'both'}, {period: samples|null}
 * Messages out: {holes, hideSec, peak, blocks} twice a second.
 */
/* global registerProcessor, sampleRate, AudioWorkletProcessor, SLSidetone */
(function () {
  'use strict';

  class Sidetone extends AudioWorkletProcessor {
    constructor(options) {
      super();
      var self = this, o = (options && options.processorOptions) || {};
      this.sm = SLSidetone.smoother({ sr: sampleRate, side: o.side });
      this.zeros = new Float32Array(128);
      this.tell = 0;
      this.every = Math.max(1, Math.round(sampleRate / 128 / 2));
      this.port.onmessage = function (e) {
        var d = e.data || {};
        if (d.side) self.sm.side(d.side);
        if ('period' in d) self.sm.period(d.period);
      };
    }
  }

  Sidetone.prototype.process = function (inputs, outputs) {
    var out = outputs[0] && outputs[0][0];
    if (!out) return true;
    var inp = inputs[0] || [], L = inp[0], R = inp[1] || null;
    if (!L) { if (this.zeros.length !== out.length) this.zeros = new Float32Array(out.length); L = this.zeros; R = null; }
    this.sm.push(L, R, out);
    if (++this.tell >= this.every) { this.tell = 0; this.port.postMessage(this.sm.stats()); }
    return true;
  };

  registerProcessor('sl-sidetone', Sidetone);
})();
