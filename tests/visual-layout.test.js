import test from 'node:test';
import assert from 'node:assert/strict';
import { keyboardLayout, isBlackKey, noteSpan, whiteKeyPosition, random01 } from '../src/visual-layout.js';

test('black keys occupy the gap between adjacent white keys', () => {
  const keys=keyboardLayout({min:60,max:72},.6);
  assert.equal(isBlackKey(61),true);
  assert.equal(isBlackKey(60),false);
  assert.ok(Math.abs(keys.x(61)-(keys.x(60)+keys.x(62))/2)<1e-8);
  assert.ok(Math.abs(keys.x(64)-keys.x(62)-.6)<1e-8);
  assert.equal(whiteKeyPosition(72)-whiteKeyPosition(60),7);
});

test('layout stays centered when a range starts or ends on a black key', () => {
  const keys=keyboardLayout({min:61,max:70},.4);
  assert.equal(keys.min,60);
  assert.equal(keys.max,71);
  assert.ok(Math.abs(keys.x(keys.min)+keys.x(keys.max))<1e-8);
});

test('note front reaches the strike exactly at onset and is held for its MIDI duration', () => {
  const note={time:2,duration:1.5};
  assert.equal(noteSpan(note,1,4,5).head,1);
  assert.equal(noteSpan(note,2,4,5).head,5);
  assert.equal(noteSpan(note,2.5,4,5).length,4);
  assert.equal(noteSpan(note,3.5,4,5),null);
});

test('seekable particle randomness is stable and bounded', () => {
  for(let i=0;i<100;i++){
    const r=random01(i);
    assert.ok(r>=0 && r<1);
    assert.equal(r,random01(i));
  }
});
