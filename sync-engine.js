/*
 * SplitSound sync engine.
 * Keeps the phone's YouTube player lined up with the TV's.
 *
 * It is fed "the TV is at position X right now" several times a second,
 * compares that with where the phone player is, and corrects the phone:
 *   - big error  (> 0.35 s): jump (seek) to the right place
 *   - small error (> 45 ms): briefly play 25% faster or slower
 *   - otherwise: leave it alone
 *
 * io = {
 *   now()            -> ms clock
 *   phoneEst()       -> phone position in seconds right now, or null if unknown
 *   seek(sec)        -> jump the phone player
 *   setRate(rate)    -> set phone playback speed
 *   rates()          -> array of speeds the player supports
 *   after(ms, fn)    -> run fn later
 *   report(obj)      -> status for the UI
 * }
 */
(function (root) {
  'use strict';

  var SEEK_THRESHOLD = 0.35;   // seconds
  var NUDGE_THRESHOLD = 0.045; // seconds
  var SAMPLES_PER_DECISION = 5;

  function median(list) {
    var a = list.slice().sort(function (x, y) { return x - y; });
    var mid = Math.floor(a.length / 2);
    return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
  }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function SyncEngine(io) {
    this.io = io;
    this.adj = 0;           // user offset in ms; positive = phone plays further ahead
    this.errs = [];
    this.holdUntil = 0;
    this.seekLead = 0.3;    // learned: how long the phone takes to resume after a jump
    this.afterSeek = false;
    this.lastMed = null;
    this.nudgeToken = 0;
    this.coarse = false;    // true = only make big corrections (used while the page is in the background)
  }

  SyncEngine.prototype.reset = function (holdMs) {
    this.errs = [];
    this.holdUntil = this.io.now() + (holdMs || 0);
  };

  SyncEngine.prototype.forgetSeek = function () { this.afterSeek = false; };

  /* Call only while BOTH players are playing. tvPosNow = TV position in seconds at this instant. */
  SyncEngine.prototype.sample = function (tvPosNow) {
    var io = this.io;
    var now = io.now();
    if (now < this.holdUntil) return;

    var est = io.phoneEst();
    if (est === null || est === undefined) return;

    var target = tvPosNow + this.adj / 1000;
    this.errs.push(est - target);          // positive = phone is ahead of the TV
    if (this.errs.length < SAMPLES_PER_DECISION) return;

    var med = median(this.errs);
    this.errs = [];
    this.lastMed = med;
    var abs = Math.abs(med);

    // Learn how long a jump takes, from how far off we landed after the last one.
    if (this.afterSeek) {
      this.afterSeek = false;
      if (abs < 1.5) this.seekLead = clamp(this.seekLead - med * 0.8, 0, 2.5);
    }

    if (abs > SEEK_THRESHOLD) {
      this._seek(target, now, med);
      return;
    }

    if (abs > NUDGE_THRESHOLD && !this.coarse) {
      var rate = med > 0 ? 0.75 : 1.25;
      var rates = io.rates() || [];
      if (rates.indexOf(rate) < 0) {
        if (abs > 0.15) this._seek(target, now, med);
        else io.report({ act: 'ok', med: med });
        return;
      }
      var dur = Math.min(1600, (abs / 0.25) * 1000);
      var token = ++this.nudgeToken;
      var self = this;
      io.setRate(rate);
      io.after(dur, function () {
        if (self.nudgeToken === token) io.setRate(1);
      });
      this.holdUntil = now + dur + 1200;
      io.report({ act: 'nudge', med: med, rate: rate, dur: dur });
      return;
    }

    io.report({ act: 'ok', med: med });
  };

  SyncEngine.prototype._seek = function (target, now, med) {
    this.nudgeToken++;            // cancel any pending speed restore
    this.io.setRate(1);
    this.io.seek(Math.max(0, target + this.seekLead));
    this.afterSeek = true;
    this.holdUntil = now + 2500;
    this.io.report({ act: 'seek', med: med });
  };

  SyncEngine.median = median;

  if (typeof module !== 'undefined' && module.exports) module.exports = SyncEngine;
  else root.SyncEngine = SyncEngine;
})(typeof window !== 'undefined' ? window : this);
