/* soundLAB: YOUR VOICE PLAYS, on the audio thread (3.6; AudioWorklet 'sl-voice-notes'). Loaded after js/pitch-detector.js,
 * js/voice-dsp.js and js/voice-notes.js into the same worklet scope, so this thread, the page and the tests run ONE listener.
 * It lives here because a hummed note has to sound within a few hundredths of a second: the page's own clock (a picture to
 * draw, a window behind FL Studio) is no place to wait.
 *
 * In: the voice, mono. Out: nothing to hear.
 * Messages in:  {set: {mask, care, shift, bends}} (js/voice-notes.js), {stop: true} = let go of the note
 * Messages out: {ev: [events]} (on / off / bend / level, their t in this context's time) as they happen */
/* global registerProcessor, sampleRate, currentTime, AudioWorkletProcessor, SLVoiceNotes */
(function () {
  'use strict';
  class VoiceNotes extends AudioWorkletProcessor {
    constructor(options) {
      super();
      var self = this, o = (options && options.processorOptions) || {};
      this.player = SLVoiceNotes.player(sampleRate, o);
      this.quiet = 0;
      this.port.onmessage = function (e) {
        var d = e.data || {};
        if (d.set) self.player.set(d.set);
        if (d.stop) self.tell(self.player.stop());
      };
    }
  }
  VoiceNotes.prototype.tell = function (ev) { if (ev && ev.length) this.port.postMessage({ ev: ev }); };
  VoiceNotes.prototype.process = function (inputs) {
    var x = inputs[0] && inputs[0][0];
    // no input any more (the microphone was pulled out): what sounds ends
    if (!x) { if (++this.quiet === 20) this.tell(this.player.stop()); return true; }
    this.quiet = 0;
    this.tell(this.player.push(x, currentTime));
    return true;
  };
  registerProcessor('sl-voice-notes', VoiceNotes);
})();
