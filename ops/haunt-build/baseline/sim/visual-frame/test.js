'use strict';

const { describe, it } = require('node:test');
const { strictEqual } = require('node:assert/strict');
const { frame } = require('./index.js');

describe('frame', () => {
  it('bottle', () => {
    const f = frame('bottle');
    strictEqual(f.bottomCut.fraction, 0.25);
    strictEqual(f.bottomCut.status, 'LOCKED');
    strictEqual(f.maxHeight.fraction, 0.5);
    strictEqual(f.maxHeight.status, 'LOCKED');
    strictEqual(f.showTop.fraction, 0.75);
    strictEqual(f.showTop.status, 'LOCKED');
    strictEqual(f.renderHands, false);
    strictEqual(f.quickDraw, false);
    strictEqual(f.handModel, false);
  });

  it('renderHands is false for bottle', () => {
    strictEqual(frame('bottle').renderHands, false);
  });

  it('quickDraw is false for bottle', () => {
    strictEqual(frame('bottle').quickDraw, false);
  });

  it('sword', () => {
    const f = frame('sword');
    strictEqual(f.showsHandle, false);
    strictEqual(f.bottomCut.fraction, 0.25);
    strictEqual(f.bottomCut.status, 'LOCKED');
    strictEqual(f.maxHeight.fraction, 0.5);
    strictEqual(f.maxHeight.status, 'LOCKED');
    strictEqual(f.renderHands, false);
    strictEqual(f.quickDraw, false);
    strictEqual(f.handModel, false);
  });

  it('renderHands is false for sword', () => {
    strictEqual(frame('sword').renderHands, false);
  });

  it('quickDraw is false for sword', () => {
    strictEqual(frame('sword').quickDraw, false);
  });

  it('magnifier', () => {
    const f = frame('magnifier');
    strictEqual(f.handleBottomCut.fraction, 0.5);
    strictEqual(f.handleBottomCut.status, 'LOCKED');
    strictEqual(f.bottomCut.fraction, 0.25);
    strictEqual(f.bottomCut.status, 'LOCKED');
    strictEqual(f.maxHeight.fraction, 0.5);
    strictEqual(f.maxHeight.status, 'LOCKED');
    strictEqual(f.renderHands, false);
    strictEqual(f.quickDraw, false);
    strictEqual(f.handModel, false);
  });

  it('renderHands is false for magnifier', () => {
    strictEqual(frame('magnifier').renderHands, false);
  });

  it('quickDraw is false for magnifier', () => {
    strictEqual(frame('magnifier').quickDraw, false);
  });

  it('drink', () => {
    const f = frame('drink');
    strictEqual(f.grows, true);
    strictEqual(f.scale.status, 'OPEN');
    strictEqual(f.scale.fraction, undefined);
    strictEqual(f.scale.value, undefined);
    strictEqual(f.bottomCut.fraction, 0.25);
    strictEqual(f.bottomCut.status, 'LOCKED');
    strictEqual(f.maxHeight.fraction, 0.5);
    strictEqual(f.maxHeight.status, 'LOCKED');
    strictEqual(f.renderHands, false);
    strictEqual(f.quickDraw, false);
    strictEqual(f.handModel, false);
  });

  it('renderHands is false for drink', () => {
    strictEqual(frame('drink').renderHands, false);
  });

  it('quickDraw is false for drink', () => {
    strictEqual(frame('drink').quickDraw, false);
  });
});
