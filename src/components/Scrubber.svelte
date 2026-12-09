<script lang="ts">
  // The bar under a step that moves: play or pause, drag anywhere along it, and ticks at its marks.
  // Space plays or pauses; Shift+← and Shift+→ jump mark to mark (plain ← → stay the chapter's steps); Home and End jump to either end.
  import type { Timeline } from './timeline.svelte';
  let { tl }: { tl: Timeline } = $props();

  let track: HTMLDivElement;
  const pct = (t: number) => (tl.span ? (t / tl.span) * 100 : 0);
  const SNAP_PX = 6;   // a drag this close to a mark lands on it

  function seekAt(e: PointerEvent) {
    const r = track.getBoundingClientRect();
    const x = Math.max(0, Math.min(r.width, e.clientX - r.left));
    const near = tl.marks.find((m) => Math.abs((m.at / tl.span) * r.width - x) <= SNAP_PX);
    tl.seek(near ? near.at : (x / r.width) * tl.span);
  }
  function down(e: PointerEvent) {
    tl.stop();
    track.setPointerCapture(e.pointerId);
    seekAt(e);
  }
  function move(e: PointerEvent) { if (track.hasPointerCapture(e.pointerId)) seekAt(e); }

  function onkey(e: KeyboardEvent) {
    const el = e.target as HTMLElement | null;
    if (el && /^(input|textarea|select|button|a)$/i.test(el.tagName)) return;
    if (e.key === ' ') { e.preventDefault(); tl.toggle(); }
    else if (e.shiftKey && e.key === 'ArrowRight') { e.preventDefault(); tl.step(1); }
    else if (e.shiftKey && e.key === 'ArrowLeft') { e.preventDefault(); tl.step(-1); }
    else if (e.key === 'Home') { e.preventDefault(); tl.stop(); tl.seek(0); }
    else if (e.key === 'End') { e.preventDefault(); tl.stop(); tl.seek(tl.span); }
  }
  const current = $derived(tl.passed ? tl.marks[tl.passed - 1].label : '');
</script>

<svelte:window onkeydown={onkey} />

<div class="scrub">
  <button class="play" onclick={() => tl.toggle()} title={tl.playing ? 'Pause (space)' : tl.done ? 'Play again (space)' : 'Play (space)'} aria-label={tl.playing ? 'pause' : 'play'}>
    {#if tl.playing}
      <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><rect x="2" y="1.5" width="2.8" height="9" rx="0.8" /><rect x="7.2" y="1.5" width="2.8" height="9" rx="0.8" /></svg>
    {:else if tl.done}
      <svg viewBox="0 0 12 12" width="13" height="13" aria-hidden="true"><path d="M10 6a4 4 0 1 1-1.2-2.85" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" /><path d="M9.6 0.9v2.9H6.7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>
    {:else}
      <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M3 1.6v8.8a.6.6 0 0 0 .9.5l7-4.4a.6.6 0 0 0 0-1L3.9 1.1a.6.6 0 0 0-.9.5z" /></svg>
    {/if}
  </button>
  <div class="track" bind:this={track} onpointerdown={down} onpointermove={move}
    role="slider" tabindex="-1" aria-label="time within this step" aria-valuemin={0} aria-valuemax={tl.span} aria-valuenow={Math.round(tl.t)} aria-valuetext={current}>
    <div class="rail"></div>
    <div class="fill" style:width="{pct(tl.t)}%"></div>
    {#each tl.marks as m}
      <span class="mark" class:on={m.at <= tl.t} style:left="{pct(m.at)}%" title={m.label}></span>
    {/each}
    <span class="thumb" style:left="{pct(tl.t)}%"></span>
  </div>
</div>

<style>
  .scrub { display: flex; align-items: center; gap: 0.6rem; min-width: 8rem; }
  .play { flex: 0 0 auto; width: 40px; height: 40px; padding: 0; display: inline-flex; align-items: center; justify-content: center; border-radius: 999px; border: 1px solid var(--line); background: white; color: var(--fg); fill: currentColor; cursor: pointer; transition: border-color 150ms; }
  .play:hover { border-color: var(--faint); }
  .track { position: relative; flex: 1 1 auto; height: 40px; cursor: pointer; touch-action: none; }
  .rail, .fill { position: absolute; top: 50%; height: 4px; margin-top: -2px; border-radius: 2px; }
  .rail { left: 0; right: 0; background: var(--line); }
  .fill { left: 0; background: var(--muted); }
  .mark { position: absolute; top: 50%; width: 2px; height: 12px; margin: -6px 0 0 -1px; border-radius: 1px; background: var(--faint); }
  .mark.on { background: var(--fg); }
  .thumb { position: absolute; top: 50%; width: 14px; height: 14px; margin: -7px 0 0 -7px; border-radius: 50%; background: var(--fg); box-shadow: 0 0 0 3px white; }
</style>
