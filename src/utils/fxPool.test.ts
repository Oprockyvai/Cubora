import test from 'node:test';
import assert from 'node:assert/strict';
import { fxPool } from '../components/BackgroundCanvas';
import { QUALITY_PROFILES, setQualityPref } from './quality';

function count(spawn: () => void): number {
  fxPool.particles.length = 0;
  spawn();
  return fxPool.particles.length;
}

test('particle counts scale down with the quality tier and respect the caps', () => {
  fxPool.width = 390;
  fxPool.height = 780;
  fxPool.reducedMotion = false;
  const results: Record<string, number[]> = {};
  for (const tier of ['high', 'balanced', 'low'] as const) {
    setQualityPref(tier);
    results[tier] = [
      count(() => fxPool.spawnConfetti()),
      count(() => fxPool.spawnBoomExplosion(100, 100)),
      count(() => fxPool.spawnBurst(100, 100, 1)),
    ];
    const scale = QUALITY_PROFILES[tier].fxScale;
    assert.equal(results[tier][0], Math.max(2, Math.round(76 * scale)), `${tier} confetti`);
    assert.equal(results[tier][1], Math.max(2, Math.round(34 * scale)), `${tier} boom`);
    // a full pool refuses further bursts
    fxPool.particles.length = 0;
    for (let i = 0; i < QUALITY_PROFILES[tier].maxParticles + 5; i++) {
      fxPool.particles.push({ x: 0, y: 0, vx: 0, vy: 0, life: 1, dur: 1, size: 3, rot: 0, vrot: 0, color: '#fff', square: true });
    }
    const before = fxPool.particles.length;
    fxPool.spawnBurst(1, 1, 0);
    assert.equal(fxPool.particles.length, before, `${tier} cap`);
  }
  for (let i = 0; i < 3; i++) {
    assert.ok(results.high[i] > results.balanced[i] && results.balanced[i] > results.low[i], `step ${i}`);
  }
  fxPool.particles.length = 0;
  setQualityPref('auto');
});
