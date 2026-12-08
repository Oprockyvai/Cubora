import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MIN_WINDOW_FRAMES,
  QUALITY_PROFILES,
  getQualityPref,
  getQualityTier,
  initialTier,
  nextTier,
  reportFrameWindow,
  setQualityPref,
  summarizeFrames,
} from './quality';

const frames = (ms: number, n = 120) => Array<number>(n).fill(ms);

test('profiles get strictly cheaper from High to Low', () => {
  const { high, balanced, low } = QUALITY_PROFILES;
  for (const key of ['fxScale', 'maxParticles', 'dprCap', 'ambientDots', 'dustCount'] as const) {
    assert.ok(high[key] > balanced[key] && balanced[key] > low[key], key);
  }
  assert.ok(high.ambientEvery < balanced.ambientEvery && balanced.ambientEvery < low.ambientEvery);
  assert.equal(low.ambientDots, 0);
});

test('initial tier follows cheap device hints', () => {
  assert.equal(initialTier({ cores: 8, memoryGb: 8 }), 'high');
  assert.equal(initialTier({ cores: 4 }), 'balanced');
  assert.equal(initialTier({ memoryGb: 2 }), 'balanced');
  assert.equal(initialTier({ cores: 8, reducedMotion: true }), 'low');
  assert.equal(initialTier({}), 'high');
});

test('summarizeFrames reports median, p95 and fps and ignores junk', () => {
  const s = summarizeFrames([...frames(16, 95), ...frames(80, 5), Number.NaN, -3, 0]);
  assert.equal(s.count, 100);
  assert.equal(s.medianMs, 16);
  assert.equal(s.p95Ms, 80);
  assert.ok(Math.abs(s.avgMs - 19.2) < 0.01 && Math.abs(s.fps - 52.08) < 0.1);
  assert.equal(summarizeFrames([]).count, 0);
});

test('nextTier only steps down, one step at a time, and needs enough frames', () => {
  const fast = summarizeFrames(frames(16));
  const slow = summarizeFrames(frames(40));
  const spiky = summarizeFrames([...frames(16, 100), ...frames(90, 20)]);
  assert.equal(nextTier('high', fast), 'high');
  assert.equal(nextTier('high', slow), 'balanced');
  assert.equal(nextTier('balanced', slow), 'low');
  assert.equal(nextTier('low', slow), 'low');
  assert.equal(nextTier('high', spiky), 'balanced', 'p95 spikes also trigger a downgrade');
  assert.equal(nextTier('high', summarizeFrames(frames(100, MIN_WINDOW_FRAMES - 1))), 'high');
  assert.equal(nextTier('low', fast), 'low', 'never upgrades automatically');
});

test('auto downgrades on slow windows; a manual choice is never overridden', () => {
  setQualityPref('high');
  reportFrameWindow(frames(100));
  assert.equal(getQualityTier(), 'high', 'manual High stays High');

  setQualityPref('auto');
  assert.equal(getQualityPref(), 'auto');
  const start = getQualityTier();
  reportFrameWindow(frames(100));
  assert.notEqual(getQualityTier(), start === 'low' ? 'high' : start, 'slow window must downgrade');
  reportFrameWindow(frames(100));
  reportFrameWindow(frames(100));
  assert.equal(getQualityTier(), 'low');

  setQualityPref('balanced');
  assert.equal(getQualityTier(), 'balanced');
  setQualityPref('auto');
});
