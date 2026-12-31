"use strict";

const REPETITION_NOTICE =
  "\n\n[Generation stopped: repetitive output detected. " +
  "Automatic continuation and pending tool calls were cancelled.]";

class RepetitionGuard {
  constructor() {
    this.tail = "";
    this.fenced = false;
    this.ticks = 0;
    this.sentenceSegmenter = new Intl.Segmenter(undefined, {
      granularity: "sentence",
    });
  }
  _repeatedSentences(text) {
    if (text.length < 800) return false;
    const counts = new Map();
    let total = 0;
    for (const { segment } of this.sentenceSegmenter.segment(text)) {
      const sentence = segment.trim().toLowerCase();
      if (!/[.!?\u3002\uff01\uff1f]$/u.test(sentence)) continue;
      total += sentence.length;
      if (sentence.length < 48 || !/\p{L}/u.test(sentence)) continue;
      counts.set(sentence, (counts.get(sentence) || 0) + 1);
    }
    const repeated = [...counts].filter(([, count]) => count >= 2);
    return total >= 800 && repeated.length >= 2 &&
      repeated.some(([, count]) => count >= 3) &&
      repeated.reduce((sum, [sentence, count]) =>
        sum + sentence.length * count, 0) >= total * 0.45;
  }
  push(delta) {
    let prose = "";
    for (const character of delta) {
      if (character === "`") {
        this.ticks += 1;
        if (this.ticks === 3) {
          this.fenced = !this.fenced;
          this.ticks = 0;
          this.tail = "";
          prose = "";
        }
      } else {
        this.ticks = 0;
      }
      if (!this.fenced) prose += character;
    }
    this.tail = (this.tail + prose).slice(-8192);
    if (this.fenced) return false;
    const text = this.tail.replace(/\s+/g, " ").trimEnd();
    for (let length = 32; length <= 2048; length++) {
      const count = length > 512 ? 3 : Math.max(6, Math.ceil(600 / length));
      if (text.length < length * count) continue;
      const unit = text.slice(-length);
      if (!/\p{L}/u.test(unit)) continue;
      if (text.endsWith(unit.repeat(count))) return true;
    }
    return this._repeatedSentences(text);
  }
}
module.exports = { RepetitionGuard, REPETITION_NOTICE };