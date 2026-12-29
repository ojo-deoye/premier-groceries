import { db } from '../db.js';

export function evaluateEligibility({ name = '', category = '', storage = 'ambient', ingredients = '' }) {
  const rules = db.prepare('SELECT * FROM eligibility_rules WHERE is_active = 1').all();
  const haystack = `${name} ${category} ${storage} ${ingredients}`.toLowerCase();

  // Check prohibited rules first so AI/defaults can never override confirmed restrictions (PRD §9.3)
  const ordered = [
    ...rules.filter((r) => r.classification === 'prohibited'),
    ...rules.filter((r) => r.classification === 'requires_review'),
  ];

  for (const rule of ordered) {
    const keywords = rule.keywords
      .split(',')
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean);

    const hit = keywords.find((kw) => haystack.includes(kw));
    if (hit) {
      return {
        status: rule.classification,
        reason: rule.reason,
        matchedRule: rule.name,
        matchedKeyword: hit,
      };
    }
  }

  return {
    status: 'allowed',
    reason: 'Cleared for ambient UK-to-Lagos air freight.',
    matchedRule: null,
    matchedKeyword: null,
  };
}
