import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { calculateSubcategoryScore, type AnalyzedSource } from '@/lib/validation/source-searcher';
import { buildCanonicalDescription } from '@/lib/validation/canonical-description';
import { PILLARS } from '@/lib/validation/config';

const source = (relevanceScore: number, impactOnScore: number): AnalyzedSource => ({
  apiId: 'serper', apiName: 'Google', apiIcon: '', apiColor: '',
  status: 'found', relevanceScore, impactOnScore,
});
const score = (sources: AnalyzedSource[]) =>
  calculateSubcategoryScore('idea', PILLARS[0].key, PILLARS[0].subcategories[0].key, sources);

describe('calculateSubcategoryScore', () => {
  beforeEach(() => vi.stubEnv('OPENROUTER_API_KEY', 'fake'));
  afterEach(() => vi.unstubAllEnvs());

  it('scores strong evidence against the idea below neutral', async () => {
    expect(await score(Array(5).fill(source(95, -20)))).toBeLessThan(10);
  });

  it('scores strong evidence for the idea above neutral', async () => {
    expect(await score(Array(5).fill(source(95, 20)))).toBeGreaterThan(90);
  });

  it('does not raise the score because sources are merely relevant or many', async () => {
    expect(await score([source(95, 0)])).toBe(50);
    expect(await score(Array(5).fill(source(95, 0)))).toBe(50);
  });

  it('lets the more relevant source weigh more', async () => {
    expect(await score([source(90, -10), source(10, 10)])).toBeLessThan(50);
  });
});

describe('buildCanonicalDescription', () => {
  it('keeps the idea of the user and every normalized phrase', () => {
    const analysis = Object.fromEntries(
      ['problem', 'market', 'competition', 'solution', 'monetization', 'gtm', 'timing'].map(k => [k, `text of ${k}`])
    );
    const text = buildCanonicalDescription('my idea', analysis);
    expect(text.startsWith('my idea\n')).toBe(true);
    for (const phrase of Object.values(analysis)) expect(text).toContain(phrase);
  });
});
