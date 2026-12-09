// What a reader has read, kept in this browser only (localStorage, never sent anywhere): the furthest step reached
// in each chapter, and the last chapter and step open. The front page and the sidebar read it with small inline
// scripts so it shows before the first paint; they use the same key and shape, so change all three together.
export const PROGRESS_KEY = 'learning-sglang:progress';
export interface Progress {
  last?: { slug: string; step: number };                 // 0-based step
  ch: Record<string, { max: number; total: number }>;    // furthest step reached (0-based) and the chapter's step count
}

export function loadProgress(): Progress {
  try { const p = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? ''); if (p && typeof p.ch === 'object') return p; } catch {}
  return { ch: {} };
}

/** a chapter page shows `step` of `total`; called on every step change */
export function recordStep(slug: string, step: number, total: number) {
  const p = loadProgress();
  const prev = p.ch[slug];
  p.ch[slug] = { max: Math.max(prev?.max ?? 0, step), total };
  p.last = { slug, step };
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(p)); } catch {}
}
