<script lang="ts">
  // Reusable step controller. Every visualization is "a function of a step number";
  // this component owns the number, the caption and the keyboard; the viz owns the drawing.
  import type { NavLink } from '../chapters';
  import Scrubber from './Scrubber.svelte';
  import type { Timeline } from './timeline.svelte';
  import { recordStep } from '../progress';
  interface Props {
    step: number; total: number; caption: string; onchange: (s: number) => void;
    prev?: NavLink; next?: NavLink;   // neighbouring chapters: ← on the first step and → on the last go there
    timeline?: Timeline;              // a step that moves: its scrubber sits right after the two buttons
  }
  let { step, total, caption, onchange, prev, next, timeline }: Props = $props();
  const atStart = $derived(step === 0);
  const atEnd = $derived(step === total - 1);
  const prevLink = $derived(atStart && prev?.ready ? prev : undefined);
  const nextLink = $derived(atEnd && next?.ready ? next : undefined);

  function go(delta: number) {
    const next = Math.min(total - 1, Math.max(0, step + delta));
    if (next !== step) onchange(next);
  }
  function jump(s: number) { if (s !== step) onchange(s); }

  // One viz per page, so the whole window drives it: ← → step.
  function onkey(e: KeyboardEvent) {
    const t = e.target as HTMLElement | null;
    if (t && /^(input|textarea|select)$/i.test(t.tagName)) return;
    if (e.shiftKey || e.altKey || e.metaKey || e.ctrlKey) return;   // Shift+← → belong to the scrubber
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
  }
  const pad = (n: number) => String(n).padStart(2, '0');

  // ← on a chapter's first step opens the previous chapter at its last step (?step=last); each viz reads only numbers
  $effect(() => { if (new URLSearchParams(location.search).get('step') === 'last') onchange(total - 1); });
  // remember how far the reader got (src/progress.ts), for the front page and the sidebar
  $effect(() => { const slug = location.pathname.match(/\/ch\/([^/]+)\/?$/)?.[1]; if (slug) recordStep(slug, step, total); });
</script>

<svelte:window onkeydown={onkey} />

<!-- Every slot keeps its size on every step: two round buttons, then the scrubber, then the progress bar and counter.
     The name of the next chapter only fills the free space in the middle, so nothing around it moves. -->
<div class="controls">
  <p class="caption"><span>{@html caption}</span></p>
  <div class="row">
    <div class="buttons">
      {#if prevLink}
        <a class="icon" href={`${prevLink.href}?step=last`} title="Back to {prevLink.title}" aria-label="previous chapter: {prevLink.title}">←</a>
      {:else}
        <button class="icon" onclick={() => go(-1)} disabled={atStart} title="Previous step" aria-label="previous step">←</button>
      {/if}
      {#if nextLink}
        <a class="icon accent" href={nextLink.href} title="Next: {nextLink.title}" aria-label="next chapter: {nextLink.title}">→</a>
      {:else}
        <button class="icon" onclick={() => go(1)} disabled={atEnd} title="Next step" aria-label="next step">→</button>
      {/if}
    </div>
    <div class="mid">
      {#if timeline?.span}<Scrubber tl={timeline} />{/if}
      {#if nextLink}<a class="chapter" href={nextLink.href}><span>Next: {nextLink.title}</span></a>{/if}
    </div>
    <div class="progress" role="tablist">
      {#each Array(total) as _, i}
        <button class="seg" class:on={i <= step} class:cur={i === step} onclick={() => jump(i)} aria-label="step {i + 1}"></button>
      {/each}
    </div>
    <span class="counter">{pad(step + 1)} <em>/</em> {pad(total)}</span>
  </div>
</div>

<style>
  .controls { font-family: var(--sans); flex: 0 0 auto; }
  /* Fixed height (3 lines) so the canvas above never shifts when a caption wraps differently. Keep captions to 3 lines at 60ch. */
  .caption { --lh: 1.45; height: calc(1.3rem * var(--lh) * 3); margin: 0.6rem auto; display: flex; align-items: center; justify-content: center; overflow: hidden; font-size: 1.3rem; line-height: var(--lh); letter-spacing: -0.01em; }
  .caption span { max-width: 60ch; text-align: center; text-wrap: balance; }
  .caption :global(b) { font-weight: 650; }
  .caption :global(code) { font-family: var(--mono); font-size: 0.82em; background: var(--code-bg); padding: 0.1em 0.35em; border-radius: 5px; }
  .row { display: flex; align-items: center; gap: 1rem; }
  .buttons { display: flex; gap: 0.45rem; flex: 0 0 auto; }
  .mid { flex: 1 1 0; min-width: 0; display: flex; align-items: center; gap: 1rem; }
  .mid :global(.scrub) { flex: 0 1 24rem; }
  button, .icon, .chapter { font: inherit; font-size: 0.95rem; height: 40px; display: inline-flex; align-items: center; justify-content: center; line-height: 1; border-radius: 999px; border: 1px solid var(--line); background: white; color: var(--fg); cursor: pointer; text-decoration: none; transition: border-color 150ms, background 150ms, transform 100ms; }
  button:hover:not(:disabled), .icon:hover, .chapter:hover { border-color: var(--faint); }
  button:active:not(:disabled) { transform: translateY(1px); }
  button:disabled { opacity: 0.35; cursor: default; }
  .icon { width: 40px; padding: 0; font-size: 1.05rem; flex: 0 0 40px; }
  .icon.accent { background: var(--accent); border-color: var(--accent); color: white; }
  .icon.accent:hover { filter: brightness(1.07); }
  /* the next chapter's name, on the last step: in the middle's free space, cut short rather than pushing anything */
  .chapter { margin-left: auto; min-width: 0; padding: 0 1rem; font-size: 0.9rem; background: var(--accent-soft); border-color: transparent; color: var(--accent); font-weight: 550; white-space: nowrap; }
  .chapter span { overflow: hidden; text-overflow: ellipsis; }
  .chapter:hover { border-color: var(--accent); }
  /* many steps: the segments narrow rather than squeeze the scrubber */
  .progress { display: flex; gap: 5px; flex: 0 1 auto; min-width: 0; }
  .seg { flex: 0 1 26px; width: 26px; min-width: 8px; height: 6px; padding: 0; border-radius: 3px; border: 0; background: var(--line); transition: background 200ms; }
  .seg.on { background: var(--accent); opacity: 0.45; }
  .seg.cur { opacity: 1; }
  .seg:hover { opacity: 0.8; background: var(--accent); }
  .counter { font-family: var(--mono); color: var(--muted); font-size: 0.85rem; font-variant-numeric: tabular-nums; }
  .counter em { font-style: normal; color: var(--faint); }

  /* Phones: the stage is narrower than 60ch, so a caption can take more than three lines. Let it grow past a five-line floor
     (most captions fit in five, so the buttons rarely move), put the progress bar on its own line under the buttons and scrubber, and let its segments shrink. */
  @media (max-width: 900px) {
    .caption { font-size: 1.05rem; height: auto; min-height: calc(1.05rem * var(--lh) * 5); margin: 0.4rem 0; overflow: visible; }
    .caption span { max-width: 100%; overflow-wrap: anywhere; }
    .row { flex-wrap: wrap; gap: 0.6rem 0.75rem; }
    .mid { flex: 1 1 calc(100% - 7rem); }   /* the buttons and the middle share a line; the progress bar wraps under them */
    .mid :global(.scrub) { flex: 1 1 auto; }
    .progress { flex: 1 1 60%; gap: 3px; }
    .seg { flex: 1 1 26px; width: auto; min-width: 3px; max-width: 26px; height: 8px; }
  }
</style>
