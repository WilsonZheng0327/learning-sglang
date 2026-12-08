<script lang="ts">
  import { fade } from 'svelte/transition';
  import StepControls from '../StepControls.svelte';
  import { arrowheads } from '../arrowheads';
  import { chapterNumber as chNum, type NavLink } from '../../chapters';
  import {
    ALIGNER_PORT, CASCADE_QUESTION as Q, CASCADE_REPLY, CASCADE_REPLY_SENTENCE_END_MS as SENT_END, CASCADE_TURN,
    CASCADE_INTERRUPT as INT, VAD_SILENCE_MS, OUTPUT_LEAD_MS, OUTPUT_SLICE_MS, CASCADE_REPLY_AT_MS as PLAY_AT,
    CASCADE_TEXT_AT_MS, CASCADE_WRITTEN_AT_MS, CASCADE_MADE as MADE, CASCADE_SENT as SENT_SEGS,
  } from '../../numbers';
  let { prev, next }: { prev?: NavLink; next?: NavLink } = $props();

  const CH_CASCADE = chNum('22-streaming-cascade'), CH_DUPLEX = chNum('21-full-duplex');
  const fmtS = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
  const T3 = CASCADE_TURN, T4 = CASCADE_TURN + 1;

  // the running example: Ch. 22 Step 8's turn, and the listener speaking into its reply
  const SENTENCES = CASCADE_REPLY.match(/[^.!?]+[.!?]/g)!.map((x) => x.trim());
  const SENT_START = [0, ...SENT_END.slice(0, -1)];
  const REPLY_MS = SENT_END[SENT_END.length - 1];
  const PLAY_END = PLAY_AT + REPLY_MS;
  const HEARD = INT.atMs;                                       // the device had played this much when the listener spoke
  const SENT = Math.min(REPLY_MS, HEARD + OUTPUT_LEAD_MS);     // the server had sent this much
  const HELD = REPLY_MS - SENT, UNPLAYED = SENT - HEARD;
  const keptBy = (ms: number) => SENT_END.filter((e) => e <= ms).length;   // whole sentences whose sound ended by ms
  const SPOKE = PLAY_AT + HEARD, SPOKE_END = SPOKE + INT.lenMs;            // the listener's words, on chapter 22's clock
  const ASR_MS = CASCADE_TEXT_AT_MS - (Q.toMs + VAD_SILENCE_MS);           // the ASR request, as in Ch. 22 Step 8
  const STOP_AT = SPOKE_END + VAD_SILENCE_MS, TEXT4_AT = STOP_AT + ASR_MS;  // vad's stop, then the words as text
  const FIRST_SOUND = PLAY_AT - Q.toMs;                                     // last word to first sound, Ch. 22 Step 8
  const REPLY4_AT = SPOKE_END + FIRST_SOUND, REPLY4_MS = 2600;              // turn 4's reply; its length illustrative
  const WRITTEN4_AT = TEXT4_AT + (CASCADE_WRITTEN_AT_MS - CASCADE_TEXT_AT_MS);
  // where each word of sentence 2 ends, illustrative; the forced aligner finds these
  const WORDS2 = [{ w: 'The', end: 1980 }, { w: 'high', end: 2180 }, { w: 'is', end: 2320 }, { w: '45', end: 2760 }, { w: 'degrees.', end: 3300 }];
  const lastWord = WORDS2.filter((x) => x.end <= HEARD).length;
  const WORD_CUT = `${SENTENCES[0]} ${WORDS2.slice(0, lastWord).map((x) => x.w).join(' ')}`;

  type Scene = 'problem' | 'where' | 'map' | 'trigger' | 'control' | 'drop' | 'aligner' | 'cut' | 'words' | 'prompt' | 'next';
  const ORDER: Scene[] = ['problem', 'where', 'map', 'trigger', 'control', 'drop', 'aligner', 'cut', 'words', 'prompt', 'next'];
  const at = (s: Scene) => ORDER.indexOf(s) + 1;
  const JOB = 'stopping a reply';
  const HEAD: Record<Scene, string> = {
    problem: 'the problem · the listener speaks during the reply',
    where: 'where the reply is · when the listener starts speaking',
    map: `${JOB} · four jobs`,
    trigger: `${JOB} · 1 of 4 · when to stop`,
    control: `${JOB} · 2 of 4 · stop llm and tts`,
    drop: `${JOB} · 3 of 4 · drop what the server holds`,
    aligner: `${JOB} · 4 of 4 · the aligner, where each sentence ends`,
    cut: `${JOB} · 4 of 4 · keep only what was heard`,
    words: `${JOB} · 4 of 4 · the aligner's setting`,
    prompt: `the next prompt · the cut reply marked as cut`,
    next: `the next turn · turn ${T4}, a new request`,
  };
  const CAPTIONS: Record<Scene, string> = {
    problem: `Ch. ${CH_CASCADE} Step 8's reply, but the listener says “${INT.text}” ${fmtS(HEARD)} into it. Nothing shown so far stops a reply, so it talks over them.`,
    where: `When the listener starts speaking, llm and tts have finished. The server holds the last ${fmtS(HELD)} of sound and turn.done, and the device holds ${fmtS(UNPLAYED)} it has not played.`,
    map: `Stopping the reply takes four jobs: notice the listener, stop llm and tts, drop what the server holds, and keep in the history only what was heard.`,
    trigger: `dialog stops the reply at speech.started, the listener's first sound. Waiting for the transcript would let the reply play over them for ${fmtS(TEXT4_AT - SPOKE)} more.`,
    control: `dialog sends interrupt to llm and tts on control edges. A control edge skips the inbox, so the interrupt does not wait behind the text it is meant to stop.`,
    drop: `Every chunk carries its turn number. The interrupt puts turn ${T3} on a list, the server drops every turn ${T3} chunk it holds or gets later, and dialog is told ${fmtS(SENT)} went out.`,
    aligner: `The reports give a time, but the history is text. The aligner, a node beside tts, reads the reply's text and sound and tells dialog when each sentence's sound ends.`,
    cut: `The history should keep only what was heard. dialog keeps none of the reply until a report arrives, then keeps the sentences whose sound ended by the smaller report.`,
    words: `The aligner node reports sentence ends, as in step ${at('cut')}, or with <code>method: forced</code> word ends too. This profile sets forced, so the history keeps “${WORDS2.slice(0, lastWord).map((x) => x.w).join(' ')}” of sentence 2.`,
    prompt: `The next prompt ends the cut reply with …, and a note in the system message says what … means. Without them, the model copied its cut replies and answered in fragments.`,
    next: `The listener's words become turn ${T4}. dialog sends them with the cut history as a new request, and turn ${T4}'s reply starts ${fmtS(FIRST_SOUND)} after they stop.`,
  };
  const steps = ORDER.map((scene) => ({ scene, caption: CAPTIONS[scene] }));

  let step = $state(0);
  $effect(() => {
    const q = Number(new URLSearchParams(window.location.search).get('step'));
    if (q >= 1 && q <= steps.length) step = q - 1;
  });
  const cur = $derived(steps[step]);

  // every step shows its parts one a second, as chapter 22's do
  const PARTS: Record<Scene, number> = { problem: 3, where: 5, map: 5, trigger: 4, control: 5, drop: 5, aligner: 4, cut: 4, words: 4, prompt: 5, next: 5 };
  const PART_MS = 1000;
  // the count is kept with its scene: effects run after the new step is drawn, so a bare count would show the
  // new step with the old step's parts for a frame, then fade them out
  let shown = $state({ scene: '' as Scene | '', n: 0 });
  $effect(() => {
    const scene = cur.scene, n = PARTS[scene];
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { shown = { scene, n }; return; }
    shown = { scene, n: 0 };
    const timers = Array.from({ length: n }, (_, k) => setTimeout(() => (shown = { scene, n: k + 1 }), 150 + k * PART_MS));
    return () => timers.forEach(clearTimeout);
  });
  const vis = (k: number) => (shown.scene === cur.scene && shown.n >= k ? 1 : 0);

  const W = 720, H = 400;
  const LIS = 'var(--gen)', MOD = 'var(--accent)', RED = 'var(--eos)', ADD = '#16a34a', ADD_SOFT = '#dcfce7';

  // chapter 22's clock (Ch. 22 Step 8): steps 1, 2 and 4 use its window, step 10 the same scale moved on
  const EX0 = 140, EX1 = 700, SPAN = 8700;
  const exFrom = (e0: number) => (ms: number) => EX0 + ((ms - e0) / SPAN) * (EX1 - EX0);
  const ex = exFrom(4500), ex10 = exFrom(7000);
  const TICKS = [5, 6, 7, 8, 9, 10, 11, 12, 13], TICKS10 = [7, 8, 9, 10, 11, 12, 13, 14, 15];
  const PLAYED = SENT_END.map((e, k) => ({ from: PLAY_AT + SENT_START[k], to: PLAY_AT + e }));
  const PY1 = 130, PY2 = 220, BAR = 18, AXIS_Y = 270;               // step 1
  const WROWS = ['the listener speaks', 'llm', 'tts', 'the server sends', 'the listener hears'];
  const wy = (i: number) => 76 + i * 40, WBAR = 14, WAXIS = 270;     // step 2
  // steps 8 and 9: the reply's own time, 0 to 5.2 s
  const rx = (ms: number) => 150 + ms * 0.1;
  // step 3's map
  const BY = 180, BW = 96, BH = 40;
  const X = { dialog: 104, llm: 230, tts: 356, server: 482, device: 608 };
</script>

<figure class="viz">
  <div class="canvas">
    <svg use:arrowheads viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Interruption, step {step + 1}">
      <defs>
        {#each [['in-arrow-fg', 'var(--fg)'], ['in-arrow-red', 'var(--eos)'], ['in-arrow-mod', 'var(--accent)'], ['in-arrow-gen', 'var(--gen)']] as [id, c]}
          <marker {id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill={c} />
          </marker>
        {/each}
      </defs>

      <!-- the reply's sound as numbered sentences on a time axis -->
      {#snippet segs(list: { from: number; to: number }[], x: (ms: number) => number, y: number, bar: number)}
        {#each list as sg, k}
          <rect x={x(sg.from) + (k ? 1 : 0)} y={y - bar / 2} width={x(sg.to) - x(sg.from) - (k ? 1 : 0)} height={bar} rx="3" fill={MOD} />
          <text x={(x(sg.from) + x(sg.to)) / 2} y={y + 4} text-anchor="middle" class="tag" style="fill: white">{k + 1}</text>
        {/each}
      {/snippet}
      {#snippet axis(x: (ms: number) => number, ticks: number[], y: number)}
        <line x1={EX0} y1={y} x2={EX1} y2={y} stroke="var(--line)" />
        {#each ticks as tk}
          <line x1={x(tk * 1000)} y1={y} x2={x(tk * 1000)} y2={y + 4} stroke="var(--muted)" />
          <text x={x(tk * 1000)} y={y + 16} text-anchor="middle" class="tag">{tk} s</text>
        {/each}
      {/snippet}
      {#snippet node(x: number, y: number, w: number, h: number, name: string, sub: string, green: boolean)}
        <rect {x} {y} width={w} height={h} rx="8" fill={green ? ADD_SOFT : 'white'} stroke={green ? ADD : 'var(--fg)'} stroke-width="1.4" />
        <text x={x + w / 2} y={y + (sub ? 17 : h / 2 + 4)} text-anchor="middle" class={green ? 'mono strong' : 'tag strong'}>{name}</text>
        {#if sub}<text x={x + w / 2} y={y + 31} text-anchor="middle" class="tag">{sub}</text>{/if}
      {/snippet}
      {#snippet mark(x: number, color: string, dash: string)}
        <line x1={x} y1="64" x2={x} y2="73" stroke={color} stroke-width="2" stroke-dasharray={dash} />
        <line x1={x} y1="98" x2={x} y2="126" stroke={color} stroke-width="2" stroke-dasharray={dash} />
      {/snippet}
      {#snippet badge(x: number, y: number, n: number)}
        <circle cx={x} cy={y} r="8" fill={RED} />
        <text {x} y={y + 3.5} text-anchor="middle" class="tag strong" style="fill: white">{n}</text>
      {/snippet}

      {#key cur.scene}
      <g transition:fade={{ duration: 250 }}>
      <text x="16" y="42" class="rowlabel">{HEAD[cur.scene]}</text>

      {#if cur.scene === 'problem'}
        <!-- 1: Ch. 22 Step 8's turn, the question and the reply -->
        <g style:opacity={vis(1)} style="transition: opacity 300ms">
          <text x="16" y={PY1 + 4} class="rowlabel">the listener speaks</text>
          <text x="16" y={PY2 + 4} class="rowlabel">the listener hears</text>
          {@render axis(ex, TICKS, AXIS_Y)}
          <rect x={ex(Q.fromMs)} y={PY1 - BAR / 2} width={ex(Q.toMs) - ex(Q.fromMs)} height={BAR} rx="3" fill={LIS} />
          <text x={ex(Q.toMs) + 8} y={PY1 + 4} class="tag">“{Q.text}”</text>
          {@render segs(PLAYED, ex, PY2, BAR)}
        </g>
        <!-- 2: the listener speaks, 2.4 s into the reply -->
        <g style:opacity={vis(2)} style="transition: opacity 300ms">
          <rect x={ex(SPOKE)} y={PY1 - BAR / 2} width={ex(SPOKE_END) - ex(SPOKE)} height={BAR} rx="3" fill={LIS} />
          <text x={ex(SPOKE_END) + 8} y={PY1 + 4} class="tag">“{INT.text}”</text>
          <line x1={ex(SPOKE)} y1={PY1 + BAR / 2 + 2} x2={ex(SPOKE)} y2={PY2 + BAR / 2 + 2} stroke="var(--faint)" stroke-dasharray="2 3" />
          <line x1={ex(PLAY_AT)} y1={PY2 - BAR / 2 - 8} x2={ex(SPOKE)} y2={PY2 - BAR / 2 - 8} stroke="var(--fg)" stroke-width="1.2" />
          {#each [PLAY_AT, SPOKE] as m}
            <line x1={ex(m)} y1={PY2 - BAR / 2 - 12} x2={ex(m)} y2={PY2 - BAR / 2 - 4} stroke="var(--fg)" stroke-width="1.2" />
          {/each}
          <text x={(ex(PLAY_AT) + ex(SPOKE)) / 2} y={PY2 - BAR / 2 - 13} text-anchor="middle" class="tag strong">{fmtS(HEARD)}</text>
        </g>
        <!-- 3: the rest of the reply plays over them -->
        <g style:opacity={vis(3)} style="transition: opacity 300ms">
          <rect x={ex(SPOKE)} y={PY2 - BAR / 2 - 3} width={ex(Math.min(SPOKE_END, PLAY_END)) - ex(SPOKE) + 2} height={BAR + 6} rx="4" fill="none" stroke={RED} stroke-width="2" />
          <text x={(ex(SPOKE) + ex(Math.min(SPOKE_END, PLAY_END))) / 2} y={PY2 + BAR / 2 + 20} text-anchor="middle" class="tag strong" style:fill={RED}>talks over the listener</text>
        </g>
        <text x={W / 2} y={H - 26} text-anchor="middle" class="footnote">the turn is Ch. {CH_CASCADE} Step 8's · its times are examples, except the first sound, which was measured</text>
        <text x={W / 2} y={H - 10} text-anchor="middle" class="footnote">amber: the listener's speech · blue: the reply's sound, its sentences numbered · red: the reply talking over the listener</text>

      {:else if cur.scene === 'where'}
        <!-- 1: Ch. 22 Step 8's rows for the reply -->
        <g style:opacity={vis(1)} style="transition: opacity 300ms">
          {#each WROWS as r, i}<text x="16" y={wy(i) + 4} class="rowlabel">{r}</text>{/each}
          {@render axis(ex, TICKS, WAXIS)}
          <rect x={ex(Q.fromMs)} y={wy(0) - WBAR / 2} width={ex(Q.toMs) - ex(Q.fromMs)} height={WBAR} rx="3" fill={LIS} />
          <rect x={ex(CASCADE_TEXT_AT_MS)} y={wy(1) - WBAR / 2} width={ex(CASCADE_WRITTEN_AT_MS) - ex(CASCADE_TEXT_AT_MS)} height={WBAR} rx="3" fill="var(--accent-soft)" stroke={MOD} />
          {@render segs(MADE, ex, wy(2), WBAR)}
          {#each SENT_SEGS as sg, k}
            {#each Array.from({ length: Math.floor((sg.to - sg.from) / OUTPUT_SLICE_MS) }) as _, j}
              {#if !(k && j === 0)}
                <rect x={ex(sg.from + j * OUTPUT_SLICE_MS)} y={wy(3) - WBAR / 2} width={ex(OUTPUT_SLICE_MS) - ex(0) - 1} height={WBAR} fill={MOD} />
              {/if}
            {/each}
            <rect x={(ex(sg.from) + ex(sg.to)) / 2 - 7} y={wy(3) - 6} width="14" height="12" rx="2" fill={MOD} />
            <text x={(ex(sg.from) + ex(sg.to)) / 2} y={wy(3) + 4} text-anchor="middle" class="tag" style="fill: white">{k + 1}</text>
          {/each}
          <rect x={ex(PLAY_END - OUTPUT_LEAD_MS) + 5} y={wy(3) - 8} width="54" height="16" rx="8" fill={ADD_SOFT} stroke={ADD} />
          <text x={ex(PLAY_END - OUTPUT_LEAD_MS) + 32} y={wy(3) + 4} text-anchor="middle" class="tag">turn.done</text>
          {@render segs(PLAYED, ex, wy(4), WBAR)}
        </g>
        <!-- 2: the moment the listener starts speaking -->
        <g style:opacity={vis(2)} style="transition: opacity 300ms">
          <rect x={ex(SPOKE)} y={wy(0) - WBAR / 2} width={ex(SPOKE_END) - ex(SPOKE)} height={WBAR} rx="3" fill={LIS} />
          <text x={ex(SPOKE_END) + 8} y={wy(0) + 4} class="tag">“{INT.text}”</text>
          <line x1={ex(SPOKE)} y1={wy(0) + WBAR / 2 + 2} x2={ex(SPOKE)} y2={wy(4) + WBAR / 2 + 4} stroke="var(--fg)" stroke-width="1.6" />
        </g>
        <!-- 3: llm and tts have finished -->
        <g style:opacity={vis(3)} style="transition: opacity 300ms">
          {#each [1, 2] as i}<text x={ex(SPOKE) + 7} y={wy(i) + 4} class="tag strong">finished</text>{/each}
        </g>
        <!-- 4: what the server still holds -->
        <g style:opacity={vis(4)} style="transition: opacity 300ms">
          <rect x={ex(SPOKE) + 2} y={wy(3) - WBAR / 2 - 1} width={ex(PLAY_END) - ex(SPOKE) - 2} height={WBAR + 2} fill="white" opacity="0.6" />
          <rect x={ex(SPOKE) + 2} y={wy(3) - WBAR / 2 - 3} width={ex(PLAY_END) - ex(SPOKE)} height={WBAR + 6} rx="4" fill="none" stroke={MOD} stroke-width="1.4" stroke-dasharray="3 2" />
          <text x={(ex(SPOKE) + ex(PLAY_END)) / 2} y={wy(3) - WBAR / 2 - 7} text-anchor="middle" class="tag strong" style:fill={MOD}>held: {fmtS(HELD)} of sound and turn.done</text>
        </g>
        <!-- 5: what the device holds, and what was heard -->
        <g style:opacity={vis(5)} style="transition: opacity 300ms">
          <rect x={ex(SPOKE) + 2} y={wy(4) - WBAR / 2 - 1} width={ex(PLAY_END) - ex(SPOKE) - 2} height={WBAR + 2} fill="white" opacity="0.6" />
          <rect x={ex(SPOKE) + 2} y={wy(4) - WBAR / 2 - 3} width={ex(SPOKE + UNPLAYED) - ex(SPOKE) - 2} height={WBAR + 6} rx="4" fill="none" stroke={MOD} stroke-width="1.4" stroke-dasharray="3 2" />
          <text x={ex(SPOKE) + 4} y={wy(4) + WBAR / 2 + 16} class="tag strong" style:fill={MOD}>{fmtS(UNPLAYED)} on the device, not played</text>
          <text x={ex(SPOKE) - 6} y={wy(4) + WBAR / 2 + 16} text-anchor="end" class="tag strong">heard: {fmtS(HEARD)}</text>
        </g>
        <text x={W / 2} y={H - 26} text-anchor="middle" class="footnote">the server sends at most {fmtS(OUTPUT_LEAD_MS)} ahead of what has played (Ch. {CH_CASCADE} Step 8) · times are examples, not measurements</text>
        <text x={W / 2} y={H - 10} text-anchor="middle" class="footnote">dark line: the listener starts speaking · dashed: sound not yet played</text>

      {:else if cur.scene === 'map'}
        <!-- 1: the path the reply takes, and vad beside it -->
        <g style:opacity={vis(1)} style="transition: opacity 300ms">
          <text x="16" y="100" class="tag strong" style:fill={LIS}>the listener</text>
          <line x1="78" y1="96" x2="101" y2="96" stroke={LIS} stroke-width="1.4" marker-end="url(#in-arrow-gen)" />
          {@render node(X.dialog, 76, BW, BH, 'vad', 'finds speech', true)}
          {@render node(X.dialog, BY, BW, BH, 'dialog', 'the conversation', true)}
          {@render node(X.llm, BY, BW, BH, 'llm', 'writes the text', true)}
          {@render node(X.tts, BY, BW, BH, 'tts', 'makes the sound', true)}
          {@render node(X.server, BY, BW, BH, 'the server', 'sends 1 s ahead', false)}
          {@render node(X.device, BY, BW, BH, 'the device', 'plays it', false)}
          {#each [X.dialog, X.llm, X.tts, X.server] as x0}
            <line x1={x0 + BW + 2} y1={BY + BH / 2} x2={x0 + BW + 27} y2={BY + BH / 2} stroke="var(--fg)" stroke-width="1.4" marker-end="url(#in-arrow-fg)" />
          {/each}
        </g>
        <!-- 2: notice the listener -->
        <g style:opacity={vis(2)} style="transition: opacity 300ms">
          <line x1="152" y1="118" x2="152" y2={BY - 3} stroke={RED} stroke-width="1.8" marker-end="url(#in-arrow-red)" />
          {@render badge(152, 148, 1)}
          <text x="166" y="152" class="tag strong" style:fill={RED}>notice: speech.started</text>
        </g>
        <!-- 3: stop llm and tts -->
        <g style:opacity={vis(3)} style="transition: opacity 300ms">
          <path d="M 160 {BY + BH + 2} C 160 254, 278 254, 278 {BY + BH + 16} V {BY + BH + 3}" fill="none" stroke={RED} stroke-width="1.8" marker-end="url(#in-arrow-red)" />
          <path d="M 172 {BY + BH + 2} C 172 288, 404 288, 404 {BY + BH + 16} V {BY + BH + 3}" fill="none" stroke={RED} stroke-width="1.8" marker-end="url(#in-arrow-red)" />
          {@render badge(288, 273, 2)}
          <text x="288" y="299" text-anchor="middle" class="tag strong" style:fill={RED}>stop: interrupt to llm and tts</text>
        </g>
        <!-- 4: drop what the server holds -->
        <g style:opacity={vis(4)} style="transition: opacity 300ms">
          <rect x={X.server - 4} y={BY - 4} width={BW + 8} height={BH + 8} rx="10" fill="none" stroke={RED} stroke-width="1.8" stroke-dasharray="4 3" />
          {@render badge(X.server + BW / 2, 158, 3)}
          <text x={X.server + BW / 2 + 14} y="162" class="tag strong" style:fill={RED}>drop what it holds</text>
        </g>
        <!-- 5: keep only what was heard -->
        <g style:opacity={vis(5)} style="transition: opacity 300ms">
          <path d="M {X.device + BW / 2} {BY + BH + 2} V 324 H 128 V {BY + BH + 3}" fill="none" stroke={RED} stroke-width="1.8" stroke-dasharray="4 3" marker-end="url(#in-arrow-red)" />
          <line x1={X.server + BW / 2} y1={BY + BH + 2} x2={X.server + BW / 2} y2="324" stroke={RED} stroke-width="1.8" stroke-dasharray="4 3" />
          {@render badge(330, 324, 4)}
          <text x="360" y="348" text-anchor="middle" class="tag strong" style:fill={RED}>keep what was heard: the server reports what went out, the device what played</text>
        </g>
        <text x={W / 2} y={H - 26} text-anchor="middle" class="footnote">asr and the three model servers are left out · green: the cascade's nodes · red: what stopping a reply adds</text>
        <text x={W / 2} y={H - 10} text-anchor="middle" class="footnote">4 also uses a node not drawn here, the aligner (step {at('aligner')})</text>

      {:else if cur.scene === 'trigger'}
        {@const PANELS = [{ t: 'WAITING FOR THE TRANSCRIPT', y0: 66, stop: TEXT4_AT }, { t: 'AT speech.started', y0: 176, stop: SPOKE }]}
        {#each PANELS as p, pi}
          {@const ys = p.y0 + 26}
          {@const yh = p.y0 + 58}
          <!-- 1: waiting for the transcript; 3: stopping at the first sound -->
          <g style:opacity={vis(pi === 0 ? 1 : 3)} style="transition: opacity 300ms">
            <text x="16" y={p.y0} class="boxtitle">{p.t}</text>
            <text x="16" y={ys + 4} class="rowlabel">the listener speaks</text>
            <text x="16" y={yh + 4} class="rowlabel">the listener hears</text>
            <rect x={ex(Q.fromMs)} y={ys - 8} width={ex(Q.toMs) - ex(Q.fromMs)} height="16" rx="3" fill={LIS} />
            <rect x={ex(SPOKE)} y={ys - 8} width={ex(SPOKE_END) - ex(SPOKE)} height="16" rx="3" fill={LIS} />
            <rect x={ex(SPOKE_END)} y={ys - 8} width={ex(STOP_AT) - ex(SPOKE_END)} height="16" rx="3" fill="var(--panel)" stroke="var(--line)" />
            <text x={(ex(SPOKE_END) + ex(STOP_AT)) / 2} y={ys + 4} text-anchor="middle" class="tag">{VAD_SILENCE_MS} ms</text>
            <rect x={ex(STOP_AT)} y={ys - 8} width={ex(TEXT4_AT) - ex(STOP_AT)} height="16" rx="2" fill="var(--fg)" opacity="0.7" />
            <text x={ex(TEXT4_AT) + 5} y={ys + 4} class="tag">its text</text>
            {@render segs(PLAYED.map((sg) => ({ from: Math.min(sg.from, p.stop), to: Math.min(sg.to, p.stop) })).filter((sg) => sg.to > sg.from), ex, yh, 16)}
            <rect x={ex(p.stop) + 2} y={yh - 8} width={ex(PLAY_END) - ex(p.stop) - 2} height="16" rx="3" fill="none" stroke="var(--faint)" stroke-dasharray="3 2" />
            <line x1={ex(p.stop)} y1={yh - 13} x2={ex(p.stop)} y2={yh + 13} stroke={RED} stroke-width="2.5" />
            {#if pi === 1}<text x={ex(p.stop) + 7} y={yh + 4} class="tag strong" style:fill={RED}>stopped at the first sound</text>{/if}
          </g>
        {/each}
        <!-- 2: how long it would play over them -->
        <g style:opacity={vis(2)} style="transition: opacity 300ms">
          <rect x={ex(SPOKE)} y={66 + 58 - 11} width={ex(TEXT4_AT) - ex(SPOKE)} height="22" rx="4" fill="none" stroke={RED} stroke-width="2" />
          <text x={(ex(SPOKE) + ex(TEXT4_AT)) / 2} y={66 + 58 + 26} text-anchor="middle" class="tag strong" style:fill={RED}>plays over the listener: {fmtS(INT.lenMs)} + {fmtS(VAD_SILENCE_MS)} + {fmtS(ASR_MS)} = {fmtS(TEXT4_AT - SPOKE)}</text>
        </g>
        <g style:opacity={vis(1)} style="transition: opacity 300ms">{@render axis(ex, TICKS, 270)}</g>
        <!-- 4: why dialog can stop at once -->
        <g style:opacity={vis(4)} style="transition: opacity 300ms">
          <text x="16" y="316" class="legend">vad sends speech.started to dialog as well as to asr (Ch. {CH_CASCADE} Step 5), so dialog stops the reply at once</text>
        </g>
        <text x={W / 2} y={H - 26} text-anchor="middle" class="footnote">grey: vad's {VAD_SILENCE_MS} ms of silence, its default · dark: the ASR request · other times are examples</text>
        <text x={W / 2} y={H - 10} text-anchor="middle" class="footnote">the listener's words are still transcribed, and become the next turn (step {at('next')})</text>

      {:else if cur.scene === 'control'}
        <!-- 1: tts reads its inbox in order -->
        <g style:opacity={vis(1)} style="transition: opacity 300ms">
          {@render node(16, 200, 96, 36, 'llm', '', true)}
          <line x1="114" y1="218" x2="196" y2="218" stroke="var(--fg)" stroke-width="1.4" marker-end="url(#in-arrow-fg)" />
          <text x="155" y="210" text-anchor="middle" class="tag">joins the back</text>
          <text x="296" y="198" text-anchor="middle" class="tag">tts's inbox, read in order</text>
          {#each [0, 1, 2, 3] as j}
            <rect x={200 + j * 50} y="206" width="42" height="24" rx="3" fill="#fbfaf7" stroke="var(--fg)" />
            <text x={221 + j * 50} y="222" text-anchor="middle" class="tag">text</text>
          {/each}
          <line x1="396" y1="218" x2="416" y2="218" stroke="var(--fg)" stroke-width="1.4" marker-end="url(#in-arrow-fg)" />
          {@render node(420, 196, 96, 44, 'tts', '', true)}
        </g>
        <!-- 2: the interrupt goes straight in -->
        <g style:opacity={vis(2)} style="transition: opacity 300ms">
          {@render node(16, 70, 96, 36, 'dialog', '', true)}
          <path d="M 114 88 H 468 V 192" fill="none" stroke={RED} stroke-width="2" marker-end="url(#in-arrow-red)" />
          <text x="290" y="81" text-anchor="middle" class="tag strong" style:fill={RED}>interrupt, turn {T3}</text>
          <text x="476" y="150" class="tag strong" style:fill={RED}>skips the inbox</text>
        </g>
        <!-- 3: what tts does with it -->
        <g style:opacity={vis(3)} style="transition: opacity 300ms">
          <text x="528" y="214" class="tag strong">cancels its TTS request</text>
          <text x="528" y="228" class="tag strong">and drops turn {T3}'s text</text>
        </g>
        <!-- 4: the same for llm -->
        <g style:opacity={vis(4)} style="transition: opacity 300ms">
          <line x1="64" y1="108" x2="64" y2="196" stroke={RED} stroke-width="2" marker-end="url(#in-arrow-red)" />
          <text x="72" y="156" class="tag strong" style:fill={RED}>interrupt</text>
          <text x="16" y="256" class="tag strong">cancels its chat request</text>
        </g>
        <!-- 5: in this turn -->
        <g style:opacity={vis(5)} style="transition: opacity 300ms">
          <text x="16" y="310" class="legend">in this turn llm and tts had already finished (step {at('where')}), so neither had a request to cancel</text>
        </g>
        <text x={W / 2} y={H - 26} text-anchor="middle" class="footnote">red: the interrupt · the profile lists {'{kind: control, source: dialog, event: interrupt}'} in llm's and tts's inputs</text>
        <text x={W / 2} y={H - 10} text-anchor="middle" class="footnote">a node takes the event through the control hook of Ch. {CH_DUPLEX} Step 6</text>

      {:else if cur.scene === 'drop'}
        {@const PIECES = [{ n: `sound ${(SENT / 1000).toFixed(1)}–${fmtS(SENT + HELD / 2)}`, c: MOD }, { n: `sound ${((SENT + HELD / 2) / 1000).toFixed(1)}–${fmtS(REPLY_MS)}`, c: MOD }, { n: 'turn.done', c: 'var(--fg)' }]}
        <!-- 1: what the server holds, each piece with its turn -->
        <g style:opacity={vis(1)} style="transition: opacity 300ms">
          {@render node(16, 110, 80, 36, 'tts', '', true)}
          <line x1="98" y1="128" x2="116" y2="128" stroke="var(--fg)" stroke-width="1.4" marker-end="url(#in-arrow-fg)" />
          <rect x="120" y="66" width="466" height="148" rx="10" fill="#fbfaf7" stroke="var(--line)" />
          <text x="132" y="86" class="boxtitle">THE SERVER HOLDS</text>
          {#each PIECES as h, j}
            <rect x={136 + j * 148} y="110" width="136" height="36" rx="5" fill="white" stroke={h.c} />
            <text x={204 + j * 148} y="125" text-anchor="middle" class="tag strong" style:fill={h.c}>{h.n}</text>
            <text x={204 + j * 148} y="139" text-anchor="middle" class="tag">turn {T3}</text>
          {/each}
          <line x1="588" y1="128" x2="604" y2="128" stroke="var(--fg)" stroke-width="1.4" marker-end="url(#in-arrow-fg)" />
          <rect x="608" y="110" width="96" height="36" rx="6" fill={MOD} />
          <text x="656" y="132" text-anchor="middle" class="steplabel">the device</text>
        </g>
        <!-- 2: the interrupt puts turn 3 on the server's list, which every chunk is checked against -->
        <g style:opacity={vis(2)} style="transition: opacity 300ms">
          <rect x="410" y="246" width="294" height="92" rx="8" fill="#fbfaf7" stroke={RED} stroke-width="1.4" />
          <text x="422" y="264" class="boxtitle" style:fill={RED}>INTERRUPTED TURNS</text>
          <text x="422" y="279" class="tag">the server's list: a chunk whose turn is here is dropped</text>
          <rect x="422" y="288" width="72" height="20" rx="4" fill="var(--eos-soft)" stroke={RED} />
          <text x="458" y="302" text-anchor="middle" class="tag strong" style:fill={RED}>turn {T3}</text>
          <text x="502" y="302" class="tag">added by the interrupt</text>
          <rect x="422" y="313" width="72" height="20" rx="4" fill="none" stroke="var(--faint)" stroke-dasharray="3 2" />
          <text x="458" y="327" text-anchor="middle" class="tag">…</text>
          <text x="502" y="327" class="tag">the next turn interrupted</text>
          <line x1="560" y1="244" x2="560" y2="216" stroke={RED} stroke-width="1.4" stroke-dasharray="3 2" />
          <text x="566" y="235" class="tag" style:fill={RED}>checks each chunk's turn</text>
        </g>
        <!-- 3: every turn 3 piece is dropped -->
        <g style:opacity={vis(3)} style="transition: opacity 300ms">
          {#each PIECES as _, j}
            <rect x={136 + j * 148} y="110" width="136" height="36" rx="5" fill="white" opacity="0.5" />
            <rect x={133 + j * 148} y="107" width="142" height="42" rx="7" fill="none" stroke={RED} stroke-width="1.8" stroke-dasharray="4 3" />
            <text x={204 + j * 148} y="162" text-anchor="middle" class="tag strong" style:fill={RED}>dropped</text>
          {/each}
        </g>
        <!-- 4: dialog is told how much went out -->
        <g style:opacity={vis(4)} style="transition: opacity 300ms">
          {@render node(16, 250, 96, 36, 'dialog', '', true)}
          <path d="M 300 216 V 268 H 115" fill="none" stroke="var(--fg)" stroke-width="1.4" marker-end="url(#in-arrow-fg)" />
          <rect x="138" y="258" width="150" height="20" rx="4" fill="white" stroke="var(--fg)" />
          <text x="213" y="272" text-anchor="middle" class="tag strong">{fmtS(SENT)} went out</text>
          <text x="310" y="250" class="tag">reply.delivered</text>
        </g>
        <!-- 5: turn 4 passes -->
        <g style:opacity={vis(5)} style="transition: opacity 300ms">
          <rect x="136" y="176" width="136" height="26" rx="5" fill="white" stroke={MOD} />
          <text x="204" y="193" text-anchor="middle" class="tag strong" style:fill={MOD}>sound · turn {T4}</text>
          <path d="M 274 189 H 656 V 150" fill="none" stroke={MOD} stroke-width="1.4" marker-end="url(#in-arrow-mod)" />
          <text x="290" y="184" class="tag strong" style:fill={MOD}>passes: turn {T4} is not on the list</text>
        </g>
        <text x={W / 2} y={H - 26} text-anchor="middle" class="footnote">also dropped: turn {T3}'s chunks waiting in a node's inbox · red: dropped · the pieces' sizes are examples</text>
        <text x={W / 2} y={H - 10} text-anchor="middle" class="footnote">SGLang-Omni: interrupted_turns in pipeline/session_graph.py; a turn stays on the list until the session closes</text>

      {:else if cur.scene === 'aligner'}
        <!-- 1: the aligner, a node beside llm and tts -->
        <g style:opacity={vis(1)} style="transition: opacity 300ms">
          {@render node(40, 70, 110, 40, 'dialog', 'the conversation', true)}
          {@render node(230, 70, 110, 40, 'llm', 'writes the text', true)}
          {@render node(420, 70, 110, 40, 'tts', 'makes the sound', true)}
          {#each [150, 340] as x0}
            <line x1={x0 + 2} y1="90" x2={x0 + 77} y2="90" stroke="var(--fg)" stroke-width="1.4" marker-end="url(#in-arrow-fg)" />
          {/each}
          <line x1="532" y1="90" x2="572" y2="90" stroke="var(--fg)" stroke-width="1.4" marker-end="url(#in-arrow-fg)" />
          <text x="580" y="94" class="tag">the server, the device</text>
          {@render node(325, 170, 110, 40, 'aligner', 'a node of its own', true)}
        </g>
        <!-- 2: what it reads -->
        <g style:opacity={vis(2)} style="transition: opacity 300ms">
          <path d="M 285 112 V 140 H 355 V 167" fill="none" stroke="var(--fg)" stroke-width="1.4" marker-end="url(#in-arrow-fg)" />
          <path d="M 475 112 V 140 H 405 V 167" fill="none" stroke="var(--fg)" stroke-width="1.4" marker-end="url(#in-arrow-fg)" />
          <text x="279" y="134" text-anchor="end" class="tag">the reply's text</text>
          <text x="481" y="134" class="tag">its sound, and each sentence's end</text>
        </g>
        <!-- 3: what it sends dialog: when each sentence's sound ends -->
        <g style:opacity={vis(3)} style="transition: opacity 300ms">
          <path d="M 323 190 H 95 V 113" fill="none" stroke="var(--fg)" stroke-width="1.4" marker-end="url(#in-arrow-fg)" />
          <text x="110" y="183" class="tag strong">reply.progress</text>
          <text x="40" y="240" class="boxtitle">WHAT IT SENDS DIALOG</text>
          {#each SENTENCES as sn, k}
            <rect x="40" y={252 + k * 26} width="220" height="20" rx="3" fill="#fbfaf7" stroke="var(--fg)" />
            <text x="150" y={266 + k * 26} text-anchor="middle" class="tag strong">{sn}</text>
            <text x="270" y={266 + k * 26} class="tag">its sound ends at {fmtS(SENT_END[k])}</text>
          {/each}
        </g>
        <!-- 4: what dialog does with it -->
        <g style:opacity={vis(4)} style="transition: opacity 300ms">
          <text x="430" y="262" class="pt">·</text>
          <text x="440" y="262" class="tag">a report says a time: the device played {fmtS(HEARD)}</text>
          <text x="430" y="284" class="pt">·</text>
          <text x="440" y="284" class="tag">with these ends, dialog turns it into text:</text>
          <text x="440" y="298" class="tag">the sentences whose sound ended by then</text>
          <text x="440" y="316" class="tag strong">by {fmtS(HEARD)}: “{SENTENCES[0]}”</text>
        </g>
        <text x={W / 2} y={H - 26} text-anchor="middle" class="footnote">with its default setting the aligner passes on the sentence ends tts reports · step {at('words')} has the setting that adds word ends</text>
        <text x={W / 2} y={H - 10} text-anchor="middle" class="footnote">SGLang-Omni: the profile's aligner node, models/streaming_cascade/alignment.py · Ch. {CH_CASCADE} Step 4 left it out</text>

      {:else if cur.scene === 'cut' || cur.scene === 'words'}
        {@const words = cur.scene === 'words'}
        {@const ROWS = words
          ? [{ t: `method: sentence · the default, step ${at('cut')}`, end: SENT_END[keptBy(HEARD) - 1], keeps: `“${SENTENCES.slice(0, keptBy(HEARD)).join(' ')}”`, part: 3 },
             { t: 'method: forced · this profile', end: WORDS2[lastWord - 1].end, keeps: `“${WORD_CUT}”`, part: 4 }]
          : [{ t: 'BEFORE ANY REPORT', end: 0, keeps: 'nothing', part: 2 },
             { t: "AFTER THE SERVER'S REPORT", end: SENT_END[keptBy(SENT) - 1], keeps: `sentences 1 and 2: sound to ${fmtS(SENT)} went out`, part: 3 },
             { t: "AFTER THE DEVICE'S REPORT TOO", end: SENT_END[keptBy(HEARD) - 1], keeps: `sentence 1: the smaller report is ${fmtS(HEARD)} played`, part: 4 }]}
        <!-- 1: the reply's text over its sound -->
        <g style:opacity={vis(1)} style="transition: opacity 300ms">
          <text x="16" y="89" class="rowlabel">the reply's text</text>
          <text x="16" y="117" class="rowlabel">its sound</text>
          {#each SENTENCES as sn, k}
            <rect x={rx(SENT_START[k]) + 1} y="74" width={rx(SENT_END[k]) - rx(SENT_START[k]) - 2} height="22" rx="3" fill="#fbfaf7" stroke="var(--fg)" />
            <text x={(rx(SENT_START[k]) + rx(SENT_END[k])) / 2} y="89" text-anchor="middle" class="tag strong">{sn}</text>
          {/each}
          {@render segs(SENT_END.map((e, k) => ({ from: SENT_START[k], to: e })), rx, 112, 20)}
          {#if !words}
            <text x="150" y="141" class="tag">the cut falls at a sentence end, as the aligner reports with its default setting (step {at('words')} has the other)</text>
          {/if}
          {#if words}
            {@render mark(rx(HEARD), LIS, '')}
            <text x={rx(HEARD) - 5} y="62" text-anchor="end" class="tag strong" style:fill={LIS}>the device played {fmtS(HEARD)}</text>
          {/if}
        </g>
        {#if words}
          <!-- 2: where each word of sentence 2 ended -->
          <g style:opacity={vis(2)} style="transition: opacity 300ms">
            {#each WORDS2 as w, i}
              <line x1={rx(w.end)} y1="102" x2={rx(w.end)} y2="122" stroke="white" stroke-width="1.5" />
              <text x={(rx(i ? WORDS2[i - 1].end : SENT_END[0]) + rx(w.end)) / 2} y={i % 2 ? 151 : 138} text-anchor="middle" class="tag">{w.w}</text>
            {/each}
          </g>
        {:else}
          <!-- 3: the server's report; 4: the device's -->
          <g style:opacity={vis(3)} style="transition: opacity 300ms">
            {@render mark(rx(SENT), 'var(--fg)', '3 2')}
            <text x={rx(SENT) + 5} y="62" class="tag strong">the server sent {fmtS(SENT)}</text>
          </g>
          <g style:opacity={vis(4)} style="transition: opacity 300ms">
            {@render mark(rx(HEARD), LIS, '')}
            <text x={rx(HEARD) - 5} y="62" text-anchor="end" class="tag strong" style:fill={LIS}>the device played {fmtS(HEARD)}</text>
          </g>
        {/if}
        {#each ROWS as o, i}
          {@const y = (words ? 170 : 168) + i * (words ? 74 : 64)}
          <g style:opacity={vis(o.part)} style="transition: opacity 300ms">
            <text x="16" y={y} class="boxtitle">{o.t}</text>
            {#if o.end > 0}<rect x="150" y={y + 8} width={rx(o.end) - 150} height="20" rx="3" fill="var(--fg)" opacity="0.72" />{/if}
            <rect x={rx(o.end) + 1} y={y + 9} width={rx(REPLY_MS) - rx(o.end) - 2} height="18" rx="3" fill="white" stroke={RED} stroke-dasharray="3 2" />
            <text x="150" y={y + 44} class="tag strong">keeps {o.keeps}</text>
          </g>
        {/each}
        {#if words}
          <text x={W / 2} y={H - 26} text-anchor="middle" class="footnote">white lines: where each word ended, from Qwen3-ForcedAligner-0.6B on port {ALIGNER_PORT} · word times are examples</text>
          <text x={W / 2} y={H - 10} text-anchor="middle" class="footnote">a sentence whose sound was cut before its end gets no word ends; this profile then transcribes what was played</text>
        {:else}
          <text x={W / 2} y={H - 26} text-anchor="middle" class="footnote">dark: kept in the history · red dashed: dropped · the device's report is the client's conversation.item.truncate</text>
          <text x={W / 2} y={H - 10} text-anchor="middle" class="footnote">the server's report is reply.delivered · where each sentence's sound ends: the aligner's reply.progress (step {at('aligner')})</text>
        {/if}

      {:else if cur.scene === 'prompt'}
        {@const MSGS = [
          { r: 'user', s: Q.text, turn: T3, part: 2 },
          { r: 'assistant', s: WORD_CUT, turn: T3, part: 3, cut: true },
          { r: 'user', s: INT.text, turn: T4, part: 5 },
        ]}
        <!-- 1: the system message; 4: the note added to it -->
        <g style:opacity={vis(1)} style="transition: opacity 300ms">
          <rect x="16" y="100" width="688" height="48" rx="4" fill="#fbfaf7" stroke="var(--line)" />
          <text x="26" y="117" class="mono">system</text>
          <text x="110" y="117" class="tag strong">You are a helpful voice assistant. …</text>
        </g>
        <g style:opacity={vis(4)} style="transition: opacity 300ms">
          <rect x="106" y="124" width="590" height="17" rx="3" fill="var(--gen-soft)" />
          <text x="110" y="137" class="tag strong">+ A reply of yours that ends with … was cut off when the user interrupted it; answer the latest message in full.</text>
        </g>
        <!-- 2, 3, 5: the turns, the cut reply ending in … -->
        {#each MSGS as m, i}
          {@const y = 172 + i * 36}
          <g style:opacity={vis(m.part)} style="transition: opacity 300ms">
            <rect x="16" y={y} width="688" height="26" rx="4" fill="#fbfaf7" stroke="var(--line)" />
            <text x="26" y={y + 17} class="mono">{m.r}</text>
            <text x="110" y={y + 17} class="tag strong">{m.s}{#if m.cut}<tspan style:fill="var(--gen)" font-weight="800">…</tspan>{/if}</text>
            <text x="694" y={y + 17} text-anchor="end" class="tag">turn {m.turn}</text>
          </g>
        {/each}
        <text x={W / 2} y={H - 26} text-anchor="middle" class="footnote">amber: what dialog adds · turns 1 and 2 left out · if none of the reply was heard, the two questions join into one message</text>
        <text x={W / 2} y={H - 10} text-anchor="middle" class="footnote">SGLang-Omni: CUT_REPLY_NOTE in models/streaming_cascade/dialog.py, which cites issue #3063 for the fragments</text>

      {:else if cur.scene === 'next'}
        {@const NROWS = ['the listener speaks', 'vad', 'dialog', 'llm', 'the listener hears']}
        {@const ny = (i: number) => 76 + i * 40}
        <!-- 1: turn 3 stopped, and the listener's words -->
        <g style:opacity={vis(1)} style="transition: opacity 300ms">
          {#each NROWS as r, i}<text x="16" y={ny(i) + 4} class="rowlabel">{r}</text>{/each}
          {@render axis(ex10, TICKS10, 290)}
          <rect x={ex10(SPOKE)} y={ny(0) - 8} width={ex10(SPOKE_END) - ex10(SPOKE)} height="16" rx="3" fill={LIS} />
          <text x={ex10(SPOKE_END) + 8} y={ny(0) + 4} class="tag">“{INT.text}”</text>
          {@render segs(PLAYED.map((sg) => ({ from: sg.from, to: Math.min(sg.to, SPOKE) })).filter((sg) => sg.to > sg.from), ex10, ny(4), 16)}
          <line x1={ex10(SPOKE)} y1={ny(4) - 13} x2={ex10(SPOKE)} y2={ny(4) + 13} stroke={RED} stroke-width="2.5" />
          <text x={ex10(SPOKE) + 7} y={ny(4) + 4} class="tag strong" style:fill={RED}>turn {T3} stopped</text>
        </g>
        <!-- 2: vad's two signals -->
        <g style:opacity={vis(2)} style="transition: opacity 300ms">
          {#each [{ t: SPOKE, label: 'speech started' }, { t: STOP_AT, label: 'speech stopped' }] as m}
            <line x1={ex10(m.t)} y1={ny(1) - 8} x2={ex10(m.t)} y2={ny(1) + 8} stroke={ADD} stroke-width="2.5" />
            <text x={ex10(m.t) + 6} y={ny(1) + 4} class="tag">{m.label}</text>
          {/each}
        </g>
        <!-- 3: dialog stops turn 3 and cuts it, then sends turn 4 -->
        <g style:opacity={vis(3)} style="transition: opacity 300ms">
          <circle cx={ex10(SPOKE)} cy={ny(2)} r="4" fill={ADD} />
          <text x={ex10(SPOKE) + 8} y={ny(2) + 4} class="tag">stops turn {T3}, cuts it</text>
          <circle cx={ex10(TEXT4_AT)} cy={ny(2)} r="4" fill={ADD} />
          <text x={ex10(TEXT4_AT) + 8} y={ny(2) + 4} class="tag">sends turn {T4} with the cut history</text>
        </g>
        <!-- 4: llm answers it as a new request -->
        <g style:opacity={vis(4)} style="transition: opacity 300ms">
          <rect x={ex10(TEXT4_AT)} y={ny(3) - 7} width={ex10(WRITTEN4_AT) - ex10(TEXT4_AT)} height="14" rx="3" fill="var(--accent-soft)" stroke={MOD} />
          <text x={ex10(WRITTEN4_AT) + 6} y={ny(3) + 4} class="tag">writes turn {T4}'s reply, a new request</text>
          <text x="16" y="336" class="legend">dialog sends the whole conversation every turn (Ch. {CH_CASCADE} Step 6), so the chat server has nothing of turn {T3} to undo</text>
        </g>
        <!-- 5: turn 4's reply -->
        <g style:opacity={vis(5)} style="transition: opacity 300ms">
          <rect x={ex10(REPLY4_AT)} y={ny(4) - 8} width={ex10(REPLY4_AT + REPLY4_MS) - ex10(REPLY4_AT)} height="16" rx="3" fill={MOD} />
          <text x={(ex10(REPLY4_AT) + ex10(REPLY4_AT + REPLY4_MS)) / 2} y={ny(4) + 4} text-anchor="middle" class="tag" style="fill: white">turn {T4}'s reply</text>
          <line x1={ex10(SPOKE_END)} y1={ny(4) - 16} x2={ex10(REPLY4_AT)} y2={ny(4) - 16} stroke="var(--fg)" stroke-width="1.2" />
          {#each [SPOKE_END, REPLY4_AT] as m}
            <line x1={ex10(m)} y1={ny(4) - 20} x2={ex10(m)} y2={ny(4) - 12} stroke="var(--fg)" stroke-width="1.2" />
          {/each}
          <text x={(ex10(SPOKE_END) + ex10(REPLY4_AT)) / 2} y={ny(4) - 22} text-anchor="middle" class="tag strong">{fmtS(FIRST_SOUND)}</text>
        </g>
        <text x={W / 2} y={H - 26} text-anchor="middle" class="footnote">times and turn {T4}'s reply length are examples, not measurements · green: dialog's and vad's events</text>
        <text x={W / 2} y={H - 10} text-anchor="middle" class="footnote">if the listener is still speaking when a reply opens, dialog stops that reply at once</text>
      {/if}
      </g>
      {/key}
    </svg>
  </div>

  <StepControls {step} total={steps.length} caption={cur.caption} {prev} {next} onchange={(n) => (step = n)} />
</figure>
