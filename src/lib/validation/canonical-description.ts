const FIELDS = [
  ['problem', 'Problem'],
  ['market', 'Market'],
  ['competition', 'Competition'],
  ['solution', 'Solution'],
  ['monetization', 'Monetization'],
  ['gtm', 'Go-to-market'],
  ['timing', 'Timing'],
] as const;

/**
 * Text that every pillar is researched against: the user's own idea first,
 * then each phrase the normalizer produced.
 */
export function buildCanonicalDescription(idea: string, analysis: Record<string, unknown>): string {
  const lines = FIELDS.flatMap(([key, label]) => {
    const value = analysis[key];
    return typeof value === 'string' && value.trim() ? [`${label}: ${value.trim()}`] : [];
  });
  return [idea.trim(), ...lines].join('\n');
}
