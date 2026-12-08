<script lang="ts">
  import { untrack } from 'svelte';
  import { Tween } from 'svelte/motion';
  import { cubicInOut } from 'svelte/easing';
  import { fade } from 'svelte/transition';
  import StepControls from '../StepControls.svelte';
  import { chapterNumber as chNum, type NavLink } from '../../chapters';
  import { CASCADE, CASCADE_QUESTION as Q, CASCADE_REPLY, VAD_SILENCE_MS, VAD_PREFIX_MS, ASR_LOOKBACK_MS, MAX_HISTORY_CHARS, CASCADE_TURN, SENTENCE_PAUSE_MS, MAX_SENTENCE_WORDS, CASCADE_REPLY_SENTENCE_END_MS, CASCADE_FIRST_SOUND_MS, CASCADE_REPLY_AT_MS, CASCADE_TEXT_AT_MS, CASCADE_SENTENCE1_AT_MS, CASCADE_WRITTEN_AT_MS, CASCADE_MADE, CASCADE_SENT, OUTPUT_LEAD_MS, OUTPUT_SLICE_MS } from '../../numbers';
  let { prev, next }: { prev?: NavLink; next?: NavLink } = $props();

  const CH_OMNI = chNum('16-omni-models'), CH_DUPLEX = chNum('21-full-duplex'), CH_STOP = chNum('23-interruption');
  const nb = (s: string) => `<span style="white-space:nowrap">${s}</span>`;   // keeps a hyphenated name on one caption line

  type Scene = 'question' | 'three' | 'missing' | 'pipeline' | 'vad' | 'dialog' | 'tts' | 'turn';
  const steps: { scene: Scene; caption: string }[] = [
    { scene: 'question', caption: `Without a full-duplex model (Ch. ${CH_DUPLEX} Step 1), how can a server hold a spoken conversation? Here the only model is ${nb('Qwen3.8-27B')}, which reads and writes only text. What fills the two gaps?` },
    { scene: 'three', caption: `A speech recognition (ASR) model fills the first gap and a speech synthesis (TTS) model the second. The three models run as separate servers, joined only by text. This setup is called a cascade.` },
    { scene: 'missing', caption: `The microphone never stops sending, the text model answers each request on its own, and TTS takes only finished text. So three more pieces, in green, sit between the servers.` },
    { scene: 'pipeline', caption: `Each job is a node, and <code>asr</code>, <code>llm</code> and <code>tts</code> each call one model server. <code>vad</code> tells <code>asr</code> only where speech starts and stops. <code>dialog</code> gets the reply back, and <code>turn.done</code> once its sound has played.` },
    { scene: 'vad', caption: `<code>vad</code> says when speech starts, dated ${VAD_PREFIX_MS} ms early to keep a soft first sound, and when it stops, after ${VAD_SILENCE_MS} ms of silence. <code>asr</code> cuts that stretch out of the audio it holds and sends it whole.` },
    { scene: 'dialog', caption: `The text model answers each request on its own, so <code>dialog</code> keeps the conversation as a list and sends all of it every turn. The reply streams back in and stays once <code>turn.done</code> arrives.` },
    { scene: 'tts', caption: `The text model writes a few tokens at a time, but TTS takes only finished text. So <code>tts</code> sends each sentence once it ends, one request at a time, and passes the sound on as it comes back.` },
    { scene: 'turn', caption: '' },
  ];

  let step = $state(0);
  $effect(() => {
    const q = Number(new URLSearchParams(window.location.search).get('step'));
    if (q >= 1 && q <= steps.length) step = q - 1;
  });
  const cur = $derived(steps[step]);
  const answered = $derived(cur.scene !== 'question');

  // Opened fresh, a step's parts appear one by one. Between steps 1 and 2 only the two gaps change, crossfading.
  // The layout moves on a tween, pos: 0 is steps 1–2, 1 is step 3 (the servers slide apart), 2 is step 4 (they drop
  // to a row of their own). After a move forward the new parts appear one by one; before a move back they fade first.
  const LEVEL: Record<Scene, number> = { question: 0, three: 0, missing: 1, pipeline: 2, vad: 2, dialog: 2, tts: 2, turn: 2 };
  const PARTS = 7, PART_MS = 1000, ADD_MS = 1000, DETAILS = 4, DETAIL_MS = 1000, MOVE_MS = 650;
  let shown = $state(0);       // steps 1–2: the parts shown so far; 0 until hydrated, so a fresh load does not flash
  let added = $state(0);       // step 3: the added pieces shown so far
  let detail = $state(0);      // step 4: the edges shown so far, in the order a turn uses them
  let own = $state({ scene: '' as Scene | '', n: 0 });   // steps 5 on: a picture of its own, its parts shown so far
  // kept with its scene: the effect runs after the new step is drawn, so a bare count would flash the old step's parts
  const ownN = $derived(own.scene === cur.scene ? own.n : 0);
  const OWN_PARTS: Partial<Record<Scene, number>> = { vad: 5, dialog: 5, tts: 5, turn: 8 }, OWN_MS = 1000;
  const ownStep = $derived(OWN_PARTS[cur.scene] !== undefined);
  const pos = new Tween(0, { duration: (a, b) => MOVE_MS * Math.abs(b - a), easing: cubicInOut });
  let last: Scene | undefined;
  $effect(() => {
    const sc = cur.scene;
    const from = last;
    last = sc;
    const target = LEVEL[sc];
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, f: () => void) => timers.push(setTimeout(f, ms));
    const oneByOne = (n: number, start: number, gap: number, set: (k: number) => void) => {
      for (let k = 1; k <= n; k++) at(start + (k - 1) * gap, () => set(k));
    };
    const move = (opts?: { duration?: number; delay?: number }) => untrack(() => pos.set(target, opts));
    shown = PARTS;
    added = target >= 2 ? 3 : 0;
    detail = 0;
    own = { scene: sc, n: 0 };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      move({ duration: 0 });
      added = target >= 1 ? 3 : 0;
      detail = target >= 2 ? DETAILS : 0;
      own = { scene: sc, n: OWN_PARTS[sc] ?? 0 };
    } else if (OWN_PARTS[sc] !== undefined) {
      // a picture of its own: steps 1–4's fade out (their layout parked at step 4's) as its parts come in
      move({ duration: 0 });
      detail = DETAILS;
      oneByOne(OWN_PARTS[sc]!, 150, OWN_MS, (k) => (own = { scene: sc, n: k }));
    } else if (from === undefined) {
      move({ duration: 0 });
      if (target === 0) { shown = 0; oneByOne(PARTS, 150, PART_MS, (k) => (shown = k)); }
      else if (target === 1) oneByOne(3, 150, ADD_MS, (k) => (added = k));
      else oneByOne(DETAILS, 150, DETAIL_MS, (k) => (detail = k));
    } else if (target > LEVEL[from]) {
      move();
      const settled = MOVE_MS * (target - LEVEL[from]) + 50;
      if (target === 1) oneByOne(3, settled, ADD_MS, (k) => (added = k));
      else oneByOne(DETAILS, settled, DETAIL_MS, (k) => (detail = k));
    } else if (target < LEVEL[from]) {
      move({ delay: 300 });
      if (target === 1) added = 3;
    } else if (sc === 'pipeline') {
      detail = DETAILS;   // back from step 5, which keeps step 4's layout
    }
    return () => timers.forEach(clearTimeout);
  });

  const W = 720, H = 400;
  const LIS = 'var(--gen)', MOD = 'var(--accent)', ADD = '#16a34a', ADD_SOFT = '#dcfce7';

  // the three models, left to right in the order a turn passes through them; step 1 shows only the middle one
  const SERVICES = [
    { role: 'speech recognition (ASR)', does: 'writes down what was said', short: 'ASR', lines: ['writes down', 'what was said'], ...CASCADE.asr },
    { role: 'a text model', does: 'answers in text', short: 'text model', lines: ['answers', 'in text'], ...CASCADE.chat },
    { role: 'speech synthesis (TTS)', does: 'reads the answer aloud', short: 'TTS', lines: ['reads the', 'answer aloud'], ...CASCADE.tts },
  ];
  // step 3's added pieces, which step 4 shows as nodes (node: its place in step 4's row)
  const ADDED = [
    { slot: 0, node: 0, name: 'VAD', lines: ['finds where the', 'question ends'], as: 'vad', asLines: ['finds where speech', 'starts and stops'] },
    { slot: 2, node: 2, name: 'dialog', lines: ['keeps the', 'conversation'], as: 'dialog', asLines: ['keeps the', 'conversation'] },
    { slot: 4, node: 4, name: 'sentence splitter', lines: ['passes on each', 'finished sentence'], as: 'tts', asLines: ['splits the reply', 'into sentences'] },
  ];
  // step 4's two nodes that only call a server
  const CALLERS = [
    { node: 1, name: 'asr', lines: ['cuts out the', "question's audio"] },
    { node: 3, name: 'llm', lines: ['asks the', 'text model'] },
  ];

  // steps 1–2: three boxes, sound in above the first and out above the last, text along the row with what it says below
  const BX0 = 50, BW = 160, BGAP = 70, BY = 174, BH = 70;
  const bx = (i: number) => BX0 + i * (BW + BGAP);
  const MID = BY + BH / 2;
  // step 3: six boxes in one row, the added pieces in slots 0, 2 and 4, the servers in 1, 3 and 5
  const SW = 100, SGAP = 19, SX0 = (W - 6 * SW - 5 * SGAP) / 2;
  const sx = (j: number) => SX0 + j * (SW + SGAP);
  const ARROW_PIECE = [1, 2, 2, 3, 3];   // which added piece brings each step-3 arrow
  // step 4: five nodes in the row, each server in a row below the node that calls it
  const NX0 = 12, NGAP = 45;
  const nx = (p: number) => NX0 + p * (SW + NGAP);
  const ncx = (p: number) => nx(p) + SW / 2;
  const CALLED_BY = [1, 3, 4];   // the node above each server
  // each server spans the two arrows of its node's call; the TTS model's long name needs the widest box
  const SVX = [ncx(1) - 64, ncx(3) - 77, W - 12 - 150], SVW = [128, 128, 150], SVY = 290, SVH = 46;
  const CALLS = [
    { down: "the question's audio", up: 'its text' },
    { down: 'the conversation', up: 'the reply' },
    { down: 'a sentence', up: 'its sound' },
  ];
  const PILL = BW - 20;
  const WAVES = [
    { c: LIS, label: 'the listener speaks', into: true, part: 0, x2: bx(0) + 10, x3: sx(0), a2: bx(0) + BW / 2, a3: sx(0) + SW / 2, a4: sx(0) + SW / 2 },
    { c: MOD, label: 'the listener hears the answer', into: false, part: 6, x2: bx(2) + 10, x3: sx(5) + SW - PILL, a2: bx(2) + BW / 2, a3: sx(5) + SW / 2, a4: nx(4) + SW - 22 },
  ];
  const SAYS = [Q.text, CASCADE_REPLY.slice(0, CASCADE_REPLY.indexOf('.') + 1)];   // the text on each arrow
  const BARS = Array.from({ length: 26 }, (_, k) => 0.25 + 0.75 * Math.abs(Math.sin(k * 1.7) * Math.cos(k * 0.6)));   // a waveform's bar heights

  const p = $derived(pos.current);
  const s = $derived(Math.min(1, Math.max(0, p)));        // steps 2 → 3
  const d = $derived(Math.min(1, Math.max(0, p - 1)));    // steps 3 → 4
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const boxX = (i: number) => lerp(lerp(bx(i), sx(2 * i + 1), s), SVX[i], d);
  const boxW = (i: number) => lerp(lerp(BW, SW, s), SVW[i], d);
  const boxY = $derived(lerp(BY, SVY, d));
  const boxH = $derived(lerp(BH, SVH, d));
  const pillY = $derived(lerp(106, 78, d));
  const before = $derived(Math.max(0, 1 - 3 * s));                            // steps 1–2's text, gone early in the first move
  const during = $derived(Math.max(0, 3 * s - 2) * Math.max(0, 1 - 3 * d));   // step 3's text
  const after = $derived(Math.max(0, 3 * d - 2));                             // step 4's text, in late in the second move
  const centred = (text: string, px: number) => W / 2 - (18 + text.length * px) / 2;
  const LEGEND3 = "added by SGLang-Omni's cascade server, which calls the three model servers";
  const LEGEND4 = "a node: one job inside SGLang-Omni's cascade server";

  // step 5: the listener's question on a time axis, with vad's two signals and the stretch asr cuts out
  const T0 = 3000, T1 = 8000, TX0 = 150, TX1 = 690;
  const tx = (ms: number) => TX0 + ((ms - T0) / (T1 - T0)) * (TX1 - TX0);
  const TICKS = [3, 4, 5, 6, 7, 8];
  const STARTED_AT = Q.fromMs - VAD_PREFIX_MS;     // the start's date
  const STOPPED_AT = Q.toMs + VAD_SILENCE_MS;      // when the stop is sent
  const HELD_FROM = Q.fromMs - ASR_LOOKBACK_MS;    // what asr holds when the start arrives
  const fmtS = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
  const SPEECH_BARS = Array.from({ length: Math.floor((tx(Q.toMs) - tx(Q.fromMs)) / 4.4) }, (_, k) => 0.25 + 0.75 * Math.abs(Math.sin(k * 1.7) * Math.cos(k * 0.6)));
  // step 6: dialog's list, sent whole to llm, the reply streaming back in
  const SYSTEM_SHORT = 'You are a helpful voice assistant. Answer in the language…';
  const FIRST_TWO = CASCADE_REPLY.split('. ').slice(0, 2).join('. ');
  const LIST = [
    { who: 'system', text: SYSTEM_SHORT },
    { who: 'turn 1 · user', text: 'Hi, I just landed in Pittsburgh.' },
    { who: 'turn 1 · assistant', text: 'Welcome to Pittsburgh! How can I help?' },
    { who: 'turn 2 · user', text: 'How far is downtown from the airport?' },
    { who: 'turn 2 · assistant', text: 'About a 25-minute drive.' },
    { who: `turn ${CASCADE_TURN} · user`, text: Q.text, part: 2, c: LIS, soft: 'var(--gen-soft)' },
    { who: `turn ${CASCADE_TURN} · assistant`, text: `${FIRST_TWO}. …`, part: 4, c: MOD, soft: 'var(--accent-soft)' },
  ];
  const LX = 24, LW = 404, LY0 = 90, LH = 24, LGAP = 6, WHO_W = 104;
  const ly = (k: number) => LY0 + k * (LH + LGAP);
  const SENT_TOP = ly(0), SENT_BOT = ly(5) + LH, SENT_MID = (SENT_TOP + SENT_BOT) / 2;
  const LLM = { x: 500, y: SENT_MID - 25, w: 96, h: 50 }, CHAT = { x: 616, y: SENT_MID - 25, w: 94, h: 50 };
  const REPLY_Y = ly(6) + LH / 2;
  const PANEL_R = LX + LW + 8, BRACKET_X = PANEL_R + 8;   // the bracket stands clear of the panel's border

  // step 7: the reply in its three sentences, each one request to the TTS server, its sound back out in order
  const SENTENCES = CASCADE_REPLY.split(/(?<=\.) /);
  const WORDS = SENTENCES.map((s) => s.split(' ').length);
  const SX = (() => {
    const xs: { x: number; w: number }[] = [];
    let x = 150;
    for (const s of SENTENCES) { const w = s.length * 5.3 + 18; xs.push({ x, w }); x += w + 26; }
    return xs;
  })();
  const scx = (k: number) => SX[k].x + SX[k].w / 2;
  const RY = 74, PY = 138, PH = 34, PW = 146, TY = 200, TH = 32, OY = 254, OH = 22;

  // step 8: one turn on one time axis, a row per node; times are examples except the measured first sound
  const PLAY_AT = CASCADE_REPLY_AT_MS;   // the reply's first sound plays
  const TEXT_AT = CASCADE_TEXT_AT_MS, S1_AT = CASCADE_SENTENCE1_AT_MS, WRITTEN_AT = CASCADE_WRITTEN_AT_MS;   // asr's text; llm's sentence 1, then all 3
  const REPLY_MS = CASCADE_REPLY_SENTENCE_END_MS[CASCADE_REPLY_SENTENCE_END_MS.length - 1];
  const MAKE = CASCADE_MADE, MADE_AT = MAKE[MAKE.length - 1].to;   // each sentence in tts, from its request to its last sound
  const SENT = CASCADE_SENT;   // each piece leaves the server once made, but at most OUTPUT_LEAD_MS before it plays
  const PLAYED = CASCADE_REPLY_SENTENCE_END_MS.map((e, k) => ({ from: PLAY_AT + (k ? CASCADE_REPLY_SENTENCE_END_MS[k - 1] : 0), to: PLAY_AT + e }));
  const PLAY_END = PLAY_AT + REPLY_MS;
  const E0 = 4500, E1 = 13200, EX0 = 140, EX1 = 700;
  const ex = (ms: number) => EX0 + ((ms - E0) / (E1 - E0)) * (EX1 - EX0);
  const ETICKS = [5, 6, 7, 8, 9, 10, 11, 12, 13];
  const ROWS = ['the listener asks', 'vad', 'asr', 'dialog', 'llm', 'tts', 'the server sends', 'the listener hears'];
  const ry = (i: number) => 72 + i * 30;
  const BAR = 14, AXIS_Y = 300;
  steps[steps.length - 1].caption = `The first sound comes ${fmtS(PLAY_AT - Q.toMs)} after the last word. The reply is made in about ${Math.round((MADE_AT - TEXT_AT) / 1000)} s but plays for ${fmtS(REPLY_MS)}, and the server sends it only ${OUTPUT_LEAD_MS / 1000} s ahead. What if the listener speaks over it?`;

  const AY = 72, LY = 114, VY = 178, HY = 210, CY = 236, SVR = { x: tx(STOPPED_AT) - 70, y: 290, w: 140, h: 38 };
</script>

<figure class="viz">
  <div class="canvas">
    <svg viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="The streaming cascade, step {step + 1}">
      <defs>
        {#each [['sc-arrow-fg', 'var(--fg)'], ['sc-arrow-gen', 'var(--gen)'], ['sc-arrow-mod', 'var(--accent)']] as [id, c]}
          <marker {id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill={c} />
          </marker>
        {/each}
      </defs>

      {#snippet vadStep()}
        <g transition:fade={{ duration: 250 }}>
          <!-- 1: the time axis and the question, then silence -->
          <g style:opacity={ownN >= 1 ? 1 : 0} style="transition: opacity 300ms">
            <line x1={TX0} y1={AY} x2={TX1} y2={AY} stroke="var(--faint)" />
            {#each TICKS as sec}
              <line x1={tx(sec * 1000)} y1={AY} x2={tx(sec * 1000)} y2={AY + 4} stroke="var(--faint)" />
              <text x={tx(sec * 1000)} y={AY - 5} text-anchor="middle" class="tag">{sec} s</text>
            {/each}
            <text x="16" y={LY + 4} class="rowlabel">the listener</text>
            <line x1={TX0} y1={LY} x2={TX1} y2={LY} stroke="var(--line)" />
            {#each SPEECH_BARS as b, k}
              <rect x={tx(Q.fromMs) + 2 + k * 4.4} y={LY - b * 12} width="2.4" height={b * 24} rx="1.2" fill={LIS} />
            {/each}
            <text x={(tx(Q.fromMs) + tx(Q.toMs)) / 2} y={LY - 22} text-anchor="middle" class="tag strong">“{Q.text}”</text>
          </g>
          <!-- 2: asr holds the last 2 s while no question is open -->
          <g style:opacity={ownN >= 2 ? 1 : 0} style="transition: opacity 300ms">
            <text x="16" y={(HY + CY + 20) / 2 + 4} class="rowlabel">asr</text>
            <rect x={tx(HELD_FROM)} y={HY} width={tx(Q.fromMs) - tx(HELD_FROM)} height="16" rx="3" fill="var(--panel)" stroke="var(--faint)" />
            <text x={(tx(HELD_FROM) + tx(Q.fromMs)) / 2} y={HY + 11.5} text-anchor="middle" class="tag">holds the last {ASR_LOOKBACK_MS / 1000} s of audio</text>
          </g>
          <!-- 3: vad's start, sent as speech begins, dated earlier -->
          <g style:opacity={ownN >= 3 ? 1 : 0} style="transition: opacity 300ms">
            <text x="16" y={VY + 4} class="rowlabel">vad</text>
            <circle cx={tx(Q.fromMs)} cy={VY} r="4" fill="var(--fg)" />
            <text x={tx(Q.fromMs) + 9} y={VY - 10} class="tag strong">speech started,</text>
            <text x={tx(Q.fromMs) + 9} y={VY + 2} class="tag">sent at {fmtS(Q.fromMs)}</text>
            <line x1={tx(Q.fromMs) - 4} y1={VY + 13} x2={tx(STARTED_AT) + 1} y2={VY + 13} stroke="var(--fg)" stroke-width="1.2" marker-end="url(#sc-arrow-fg)" />
            <text x={tx(STARTED_AT) - 6} y={VY + 17} text-anchor="end" class="tag">dated {VAD_PREFIX_MS} ms earlier, {fmtS(STARTED_AT)}</text>
            <line x1={tx(STARTED_AT)} y1={VY + 19} x2={tx(STARTED_AT)} y2={CY} stroke="var(--faint)" stroke-dasharray="2 3" />
          </g>
          <!-- 4: 800 ms of silence, vad's stop, and the stretch asr cuts out -->
          <g style:opacity={ownN >= 4 ? 1 : 0} style="transition: opacity 300ms">
            <path d="M {tx(Q.toMs)} {LY + 16} v 4 H {tx(STOPPED_AT)} v -4" fill="none" stroke="var(--fg)" stroke-width="1" />
            <text x={(tx(Q.toMs) + tx(STOPPED_AT)) / 2} y={LY + 32} text-anchor="middle" class="tag">{VAD_SILENCE_MS} ms of silence</text>
            <circle cx={tx(STOPPED_AT)} cy={VY} r="4" fill="var(--fg)" />
            <text x={tx(STOPPED_AT) + 9} y={VY - 10} class="tag strong">speech stopped,</text>
            <text x={tx(STOPPED_AT) + 9} y={VY + 2} class="tag">sent at {fmtS(STOPPED_AT)}</text>
            <line x1={tx(STOPPED_AT)} y1={VY + 6} x2={tx(STOPPED_AT)} y2={CY} stroke="var(--faint)" stroke-dasharray="2 3" />
            <rect x={tx(STARTED_AT)} y={CY} width={tx(STOPPED_AT) - tx(STARTED_AT)} height="20" rx="3" fill="var(--gen-soft)" stroke={LIS} />
            <text x={(tx(STARTED_AT) + tx(STOPPED_AT)) / 2} y={CY + 14} text-anchor="middle" class="tag strong">the question, {fmtS(STARTED_AT)} to {fmtS(STOPPED_AT)}</text>
          </g>
          <!-- 5: sent whole, one request, and the text back -->
          <g style:opacity={ownN >= 5 ? 1 : 0} style="transition: opacity 300ms">
            <line x1={tx(STOPPED_AT)} y1={CY + 22} x2={tx(STOPPED_AT)} y2={SVR.y - 3} stroke={LIS} stroke-width="1.5" marker-end="url(#sc-arrow-gen)" />
            <text x={tx(STOPPED_AT) - 8} y={CY + 42} text-anchor="end" class="tag">at {fmtS(STOPPED_AT)}, the whole stretch in one request</text>
            <rect x={SVR.x} y={SVR.y} width={SVR.w} height={SVR.h} rx="8" fill="white" stroke="var(--fg)" stroke-width="1.4" />
            <text x={SVR.x + SVR.w / 2} y={SVR.y + 16} text-anchor="middle" class="tag strong">ASR</text>
            <text x={SVR.x + SVR.w / 2} y={SVR.y + 30} text-anchor="middle" class="tag">{CASCADE.asr.model}</text>
            <line x1={SVR.x - 2} y1={SVR.y + SVR.h / 2} x2={SVR.x - 30} y2={SVR.y + SVR.h / 2} stroke="var(--fg)" stroke-width="1.4" marker-end="url(#sc-arrow-fg)" />
            <rect x={SVR.x - 34 - 170} y={SVR.y + SVR.h / 2 - 12} width="170" height="24" rx="5" fill="white" stroke="var(--line)" />
            <text x={SVR.x - 34 - 85} y={SVR.y + SVR.h / 2 + 4} text-anchor="middle" class="tag strong">“{Q.text}”</text>
            <text x={SVR.x - 34 - 85} y={SVR.y + SVR.h / 2 + 26} text-anchor="middle" class="tag">its text, which asr sends on to dialog</text>
          </g>
        </g>
      {/snippet}

      {#snippet ttsStep()}
        <g transition:fade={{ duration: 250 }}>
          <!-- 1: the reply as the text model writes it -->
          <g style:opacity={ownN >= 1 ? 1 : 0} style="transition: opacity 300ms">
            <text x="16" y={RY + 12} class="rowlabel">llm</text>
            <text x="16" y={RY + 25} class="tag">writes the reply</text>
            {#each SENTENCES as sen, k}
              <rect x={SX[k].x} y={RY} width={SX[k].w} height="26" rx="5" fill="var(--accent-soft)" stroke={MOD} />
              <text x={scx(k)} y={RY + 17} text-anchor="middle" class="tag strong">{sen}</text>
            {/each}
            <text x="16" y={PY + 15} class="rowlabel">tts</text>
            <text x="16" y={OY + 15} class="rowlabel">the listener</text>
          </g>
          <!-- 2–4: one sentence each: once it ends (or once the sound before it is in), one request, its sound back -->
          {#each SENTENCES as sen, k}
            {@const cx = scx(k)}
            <g style:opacity={ownN >= k + 2 ? 1 : 0} style="transition: opacity 300ms">
              <line x1={cx} y1={RY + 28} x2={cx} y2={PY - 3} stroke="var(--fg)" stroke-width="1.4" marker-end="url(#sc-arrow-fg)" />
              <rect x={cx - PW / 2} y={PY} width={PW} height={PH} rx="8" fill={ADD_SOFT} stroke={ADD} stroke-width="1.4" />
              <text x={cx} y={PY + 14} text-anchor="middle" class="tag strong">request {k + 1}</text>
              <text x={cx} y={PY + 27} text-anchor="middle" class="tag">{k === 0 ? 'once sentence 1 ends' : `once tts has all of sound ${k}`}</text>
              <line x1={cx - 8} y1={PY + PH + 2} x2={cx - 8} y2={TY - 3} stroke="var(--fg)" stroke-width="1.4" marker-end="url(#sc-arrow-fg)" />
              <line x1={cx + 8} y1={TY + TH + 2} x2={cx + 8} y2={OY - 3} stroke={MOD} stroke-width="1.4" marker-end="url(#sc-arrow-mod)" />
              <rect x={SX[k].x} y={OY} width={SX[k].w} height={OH} rx="4" fill={MOD} opacity="0.14" />
              {#each Array.from({ length: Math.floor((SX[k].w - 12) / 4.4) }) as _, b}
                {@const h = 0.25 + 0.75 * Math.abs(Math.sin((b + 7 * k) * 1.7) * Math.cos((b + 7 * k) * 0.6))}
                <rect x={SX[k].x + 6 + b * 4.4} y={OY + OH / 2 - h * 8} width="2.4" height={h * 16} rx="1.2" fill={MOD} />
              {/each}
              <text x={cx} y={OY + OH + 14} text-anchor="middle" class="tag">sound {k + 1}</text>
              {#if k > 0}
                <line x1={SX[k - 1].x + SX[k - 1].w + 3} y1={OY + OH / 2} x2={SX[k].x - 3} y2={OY + OH / 2} stroke="var(--faint)" stroke-dasharray="2 2" />
                <text x={SX[k].x - 13} y={OY - 6} text-anchor="middle" class="tag">{SENTENCE_PAUSE_MS} ms pause</text>
              {/if}
            </g>
          {/each}
          <g style:opacity={ownN >= 2 ? 1 : 0} style="transition: opacity 300ms">
            <rect x={SX[0].x} y={TY} width={SX[SX.length - 1].x + SX[SX.length - 1].w - SX[0].x} height={TH} rx="8" fill="white" stroke="var(--fg)" stroke-width="1.4" />
            <text x={(SX[0].x + SX[SX.length - 1].x + SX[SX.length - 1].w) / 2} y={TY + 20} text-anchor="middle" class="tag"><tspan class="strong">TTS server</tspan> · {CASCADE.tts.model} · sends sound back as it makes it</text>
            <text x="18" y={OY + OH + 46} class="pt">·</text>
            <text x="28" y={OY + OH + 46} class="legend">request 1 goes out once sentence 1 ends, after {WORDS[0]} of the reply's {WORDS.reduce((a, b) => a + b, 0)} words</text>
          </g>
          <!-- 5: turn.done once the last sound is out -->
          <g style:opacity={ownN >= 5 ? 1 : 0} style="transition: opacity 300ms">
            <text x="18" y={OY + OH + 62} class="pt">·</text>
            <text x="28" y={OY + OH + 62} class="legend">after sound {SENTENCES.length}, tts sends <tspan class="strong">turn.done</tspan>, which reaches dialog once the reply has played</text>
          </g>
        </g>
      {/snippet}

      {#snippet segs(list: { from: number; to: number }[], y: number)}
        {#each list as sg, k}
          <rect x={ex(sg.from) + (k ? 1 : 0)} y={y - BAR / 2} width={ex(sg.to) - ex(sg.from) - (k ? 1 : 0)} height={BAR} rx="3" fill={MOD} />
          <text x={(ex(sg.from) + ex(sg.to)) / 2} y={y + 4} text-anchor="middle" class="tag" style="fill: white">{k + 1}</text>
        {/each}
      {/snippet}

      {#snippet turnStep()}
        <g transition:fade={{ duration: 250 }}>
          <!-- 1: a row per node on one time axis, and the question -->
          <g style:opacity={ownN >= 1 ? 1 : 0} style="transition: opacity 300ms">
            {#each ROWS as r, i}
              <text x="16" y={ry(i) + 4} class="rowlabel">{r}</text>
            {/each}
            <line x1={EX0} y1={AXIS_Y} x2={EX1} y2={AXIS_Y} stroke="var(--line)" />
            {#each ETICKS as t}
              <line x1={ex(t * 1000)} y1={AXIS_Y} x2={ex(t * 1000)} y2={AXIS_Y + 4} stroke="var(--muted)" />
              <text x={ex(t * 1000)} y={AXIS_Y + 16} text-anchor="middle" class="tag">{t} s</text>
            {/each}
            <rect x={ex(Q.fromMs)} y={ry(0) - BAR / 2} width={ex(Q.toMs) - ex(Q.fromMs)} height={BAR} rx="3" fill={LIS} />
            <text x={ex(Q.toMs) + 8} y={ry(0) + 4} class="tag">“{Q.text}”</text>
          </g>
          <!-- 2: vad's two signals -->
          <g style:opacity={ownN >= 2 ? 1 : 0} style="transition: opacity 300ms">
            {#each [{ t: Q.fromMs, label: 'speech started' }, { t: STOPPED_AT, label: `speech stopped, after ${VAD_SILENCE_MS} ms of silence` }] as m}
              <line x1={ex(m.t)} y1={ry(1) - 8} x2={ex(m.t)} y2={ry(1) + 8} stroke={ADD} stroke-width="2.5" />
              <text x={ex(m.t) + 6} y={ry(1) + 4} class="tag">{m.label}</text>
            {/each}
          </g>
          <!-- 3: asr's text, and dialog sending the list -->
          <g style:opacity={ownN >= 3 ? 1 : 0} style="transition: opacity 300ms">
            <rect x={ex(STOPPED_AT)} y={ry(2) - BAR / 2} width={ex(TEXT_AT) - ex(STOPPED_AT)} height={BAR} rx="2" fill={ADD} />
            <text x={ex(TEXT_AT) + 6} y={ry(2) + 4} class="tag">the question's text</text>
            <circle cx={ex(TEXT_AT)} cy={ry(3)} r="4" fill={ADD} />
            <text x={ex(TEXT_AT) + 8} y={ry(3) + 4} class="tag">adds it to the list and sends the list</text>
          </g>
          <!-- 4: the text model writes the reply -->
          <g style:opacity={ownN >= 4 ? 1 : 0} style="transition: opacity 300ms">
            <rect x={ex(TEXT_AT)} y={ry(4) - BAR / 2} width={ex(WRITTEN_AT) - ex(TEXT_AT)} height={BAR} rx="3" fill="var(--accent-soft)" stroke={MOD} />
            <text x={ex(WRITTEN_AT) + 6} y={ry(4) + 4} class="tag">writes the reply, {SENTENCES.length} sentences</text>
          </g>
          <!-- 5: tts makes each sentence's sound -->
          <g style:opacity={ownN >= 5 ? 1 : 0} style="transition: opacity 300ms">
            {@render segs(MAKE, ry(5))}
          </g>
          <!-- 6: the server sends it, the listener hears it -->
          <g style:opacity={ownN >= 6 ? 1 : 0} style="transition: opacity 300ms">
            {#each SENT as sg, k}
              {#each Array.from({ length: Math.floor((sg.to - sg.from) / OUTPUT_SLICE_MS) }) as _, j}
                {#if !(k && j === 0)}<!-- a sentence's first slice left out, so the sentences stand apart -->
                  <rect x={ex(sg.from + j * OUTPUT_SLICE_MS)} y={ry(6) - BAR / 2} width={ex(OUTPUT_SLICE_MS) - ex(0) - 1} height={BAR} fill={MOD} />
                {/if}
              {/each}
              <rect x={(ex(sg.from) + ex(sg.to)) / 2 - 7} y={ry(6) - 6} width="14" height="12" rx="2" fill={MOD} />
              <text x={(ex(sg.from) + ex(sg.to)) / 2} y={ry(6) + 4} text-anchor="middle" class="tag" style="fill: white">{k + 1}</text>
            {/each}
            {@render segs(PLAYED, ry(7))}
            <line x1={ex(Q.toMs)} y1={ry(0) + BAR / 2 + 2} x2={ex(Q.toMs)} y2={ry(7) + BAR / 2} stroke="var(--faint)" stroke-dasharray="2 3" />
            <line x1={ex(Q.toMs) + 2} y1={ry(7)} x2={ex(PLAY_AT) - 3} y2={ry(7)} stroke="var(--fg)" stroke-width="1.2" />
            <line x1={ex(PLAY_AT) - 3} y1={ry(7) - 4} x2={ex(PLAY_AT) - 3} y2={ry(7) + 4} stroke="var(--fg)" stroke-width="1.2" />
            <text x={(ex(Q.toMs) + ex(PLAY_AT)) / 2} y={ry(7) - 5} text-anchor="middle" class="tag strong">{fmtS(PLAY_AT - Q.toMs)}</text>
          </g>
          <!-- 7: the server's lead -->
          <g style:opacity={ownN >= 7 ? 1 : 0} style="transition: opacity 300ms">
            <line x1={ex(PLAY_END - OUTPUT_LEAD_MS) + 3} y1={ry(6)} x2={ex(PLAY_END)} y2={ry(6)} stroke="var(--fg)" stroke-width="1.2" stroke-dasharray="3 2" />
            <line x1={ex(PLAY_END)} y1={ry(6) - 4} x2={ex(PLAY_END)} y2={ry(6) + 4} stroke="var(--fg)" stroke-width="1.2" />
            <text x={ex(PLAY_END - OUTPUT_LEAD_MS / 2)} y={ry(6) - 6} text-anchor="middle" class="tag strong">{OUTPUT_LEAD_MS / 1000} s ahead</text>
            <text x="16" y="340" class="legend">the server sends {OUTPUT_SLICE_MS} ms at a time, so the listener's device never holds more than {OUTPUT_LEAD_MS / 1000} s it has not played</text>
          </g>
          <!-- 8: turn.done, held until the reply has played -->
          <g style:opacity={ownN >= 8 ? 1 : 0} style="transition: opacity 300ms">
            <rect x={ex(MADE_AT) + 4} y={ry(5) - 8} width="54" height="16" rx="8" fill={ADD_SOFT} stroke={ADD} />
            <text x={ex(MADE_AT) + 31} y={ry(5) + 4} text-anchor="middle" class="tag">turn.done</text>
            <path d="M {ex(MADE_AT) + 59} {ry(5)} H {ex(PLAY_END)} V {ry(3) + 6}" fill="none" stroke="var(--fg)" stroke-width="1.2" stroke-dasharray="3 2" marker-end="url(#sc-arrow-fg)" />
            <text x={(ex(MADE_AT) + 59 + ex(PLAY_END)) / 2} y={ry(5) - 5} text-anchor="middle" class="tag">held until the reply has played</text>
            <text x={ex(PLAY_END) - 8} y={ry(3) + 4} text-anchor="end" class="tag strong">turn.done arrives</text>
          </g>
        </g>
      {/snippet}

      {#snippet dialogStep()}
        <g transition:fade={{ duration: 250 }}>
          <!-- 1: the list as it stands before turn 3 -->
          <g style:opacity={ownN >= 1 ? 1 : 0} style="transition: opacity 300ms">
            <rect x="12" y="56" width={PANEL_R - 12} height={ly(6) + LH + 12 - 56} rx="10" fill={ADD_SOFT} stroke={ADD} stroke-width="1.4" />
            <text x={LX} y="76" class="mono strong">dialog</text>
            <text x={LX + 50} y="76" class="tag">the conversation so far, as a list</text>
          </g>
          {#each LIST as m, k}
            <g style:opacity={ownN >= (m.part ?? 1) ? 1 : 0} style="transition: opacity 300ms">
              <rect x={LX} y={ly(k)} width={LW} height={LH} rx="5" fill={m.soft ?? 'white'} stroke={m.c ?? 'var(--line)'} stroke-dasharray={m.part === 4 && ownN < 5 ? '4 3' : undefined} />
              <text x={LX + 8} y={ly(k) + 16} class="tag">{m.who}</text>
              <text x={LX + WHO_W} y={ly(k) + 16} class="tag strong">{m.part === undefined ? m.text : `“${m.text}”`}</text>
            </g>
          {/each}
          <g style:opacity={ownN >= 2 ? 1 : 0} style="transition: opacity 300ms">
            <text x={BRACKET_X + 12} y={ly(5) + 16} class="tag strong" style:fill={LIS}>from asr</text>
          </g>
          <!-- 3: all of it, every turn, through llm to the text model -->
          <g style:opacity={ownN >= 3 ? 1 : 0} style="transition: opacity 300ms">
            <path d="M {BRACKET_X} {SENT_TOP} h 6 V {SENT_BOT} h -6" fill="none" stroke="var(--fg)" stroke-width="1.2" />
            <line x1={BRACKET_X + 6} y1={SENT_MID} x2={LLM.x - 3} y2={SENT_MID} stroke="var(--fg)" stroke-width="1.4" marker-end="url(#sc-arrow-fg)" />
            <text x={BRACKET_X + 12} y={SENT_TOP + 10} class="tag">all of it, every turn</text>
            <rect x={LLM.x} y={LLM.y} width={LLM.w} height={LLM.h} rx="10" fill={ADD_SOFT} stroke={ADD} stroke-width="1.4" />
            <text x={LLM.x + LLM.w / 2} y={LLM.y + 21} text-anchor="middle" class="mono strong">llm</text>
            <text x={LLM.x + LLM.w / 2} y={LLM.y + 37} text-anchor="middle" class="tag">streams the reply</text>
            <line x1={LLM.x + LLM.w + 2} y1={SENT_MID - 7} x2={CHAT.x - 3} y2={SENT_MID - 7} stroke="var(--fg)" stroke-width="1.4" marker-end="url(#sc-arrow-fg)" />
            <line x1={CHAT.x - 2} y1={SENT_MID + 7} x2={LLM.x + LLM.w + 3} y2={SENT_MID + 7} stroke="var(--fg)" stroke-width="1.4" marker-end="url(#sc-arrow-fg)" />
            <rect x={CHAT.x} y={CHAT.y} width={CHAT.w} height={CHAT.h} rx="10" fill="white" stroke="var(--fg)" stroke-width="1.4" />
            <text x={CHAT.x + CHAT.w / 2} y={CHAT.y + 21} text-anchor="middle" class="tag strong">text model</text>
            <text x={CHAT.x + CHAT.w / 2} y={CHAT.y + 37} text-anchor="middle" class="tag">{CASCADE.chat.model}</text>
            <text x={CHAT.x + CHAT.w} y={CHAT.y + CHAT.h + 18} text-anchor="end" class="tag">its prefix cache already holds</text>
            <text x={CHAT.x + CHAT.w} y={CHAT.y + CHAT.h + 30} text-anchor="end" class="tag">all but the question (Ch. 8 Step 6)</text>
          </g>
          <!-- 4: the reply streams back into the list -->
          <g style:opacity={ownN >= 4 ? 1 : 0} style="transition: opacity 300ms">
            <path d="M {LLM.x + 20} {LLM.y + LLM.h + 2} V {REPLY_Y} H {LX + LW + 3}" fill="none" stroke={MOD} stroke-width="1.4" marker-end="url(#sc-arrow-mod)" />
            <text x={LLM.x + 26} y={REPLY_Y - 6} class="tag">the reply, as it streams in</text>
          </g>
          <!-- 5: turn.done keeps it -->
          <g style:opacity={ownN >= 5 ? 1 : 0} style="transition: opacity 300ms">
            <text x="18" y={ly(6) + LH + 34} class="pt">·</text>
            <text x="28" y={ly(6) + LH + 34} class="legend"><tspan class="strong">turn.done</tspan> arrives from tts, so the reply stays in the list</text>
            <text x="18" y={ly(6) + LH + 50} class="pt">·</text>
            <text x="28" y={ly(6) + LH + 50} class="legend">turn {CASCADE_TURN + 1} will send all {LIST.length} rows again, plus its question</text>
          </g>
        </g>
      {/snippet}

      {#key cur.scene}
      <text x="16" y="42" class="rowlabel" transition:fade={{ duration: 250 }}>{({ question: 'the question · a spoken conversation without a full-duplex model', three: 'a cascade · three separate servers, joined by text', missing: 'what is missing · three pieces between the three servers', pipeline: "the pipeline · the profile's nodes and the model servers they call", vad: 'what the cascade adds · 1 of 3 · vad, where the question ends', dialog: 'what the cascade adds · 2 of 3 · dialog, the conversation', tts: 'what the cascade adds · 3 of 3 · tts, a sentence at a time', turn: 'one turn, end to end · from the question to turn.done' })[cur.scene]}</text>
      {/key}
      {#if !ownStep}
      <g transition:fade={{ duration: 250 }}>
      <!-- the sound: the listener's question in (part 0), the answer out (part 6) -->
      {#each WAVES as w}
        {@const px = lerp(w.x2, w.x3, s)}
        {@const ax = lerp(lerp(w.a2, w.a3, s), w.a4, d)}
        <g style:opacity={shown > w.part ? 1 : 0} style="transition: opacity 300ms">
          <text x={px + PILL / 2} y={pillY - 8} text-anchor="middle" class="tag strong" style:fill={w.c}>{w.label}</text>
          <rect x={px} y={pillY} width={PILL} height="30" rx="15" fill={w.c} opacity="0.12" />
          {#each BARS as b, k}
            <rect x={px + 14 + k * 4.4} y={pillY + 15 - b * 11} width="2.4" height={b * 22} rx="1.2" fill={w.c} />
          {/each}
          {#if w.into}
            <line x1={ax} y1={pillY + 32} x2={ax} y2={BY - 3} stroke={w.c} stroke-width="1.5" marker-end="url(#sc-arrow-gen)" opacity={Math.max(0, 1 - 3 * d)} />
          {:else}
            <line x1={ax} y1={BY - 2} x2={ax} y2={pillY + 34} stroke={w.c} stroke-width="1.5" marker-end="url(#sc-arrow-mod)" />
          {/if}
        </g>
      {/each}
      <!-- the three servers (parts 1, 3, 5); the outer two are gaps in step 1 and models after, drawn both ways and crossfaded -->
      {#each SERVICES as sv, i}
        {@const x0 = boxX(i)}
        {@const w0 = boxW(i)}
        {@const cx = x0 + w0 / 2}
        <g style:opacity={shown > 2 * i + 1 ? 1 : 0} style="transition: opacity 300ms">
          {#if i !== 1}
            <g style:opacity={answered ? 0 : 1} style="transition: opacity 450ms">
              <rect x={x0} y={boxY} width={w0} height={boxH} rx="10" fill="#fbfaf7" stroke="var(--fg)" stroke-width="1.2" stroke-dasharray="5 4" />
              <text x={cx} y={BY + 40} text-anchor="middle" style="font-size: 30px; font-weight: 700; fill: var(--fg)">?</text>
              <text x={cx} y={BY + 59} text-anchor="middle" class="tag">{i === 0 ? 'sound in, text out' : 'text in, sound out'}</text>
            </g>
          {/if}
          <g style:opacity={answered || i === 1 ? 1 : 0} style="transition: opacity 450ms">
            <rect x={x0} y={boxY} width={w0} height={boxH} rx="10" fill="white" stroke="var(--fg)" stroke-width="1.4" />
            <g opacity={before}>
              <text x={cx} y={BY + 24} text-anchor="middle" class="tag strong">{sv.role}</text>
              <text x={cx} y={BY + 40} text-anchor="middle" class="tag">{sv.model}</text>
              <text x={cx} y={BY + 58} text-anchor="middle" class="tag strong">{i === 1 && !answered ? 'text in, text out' : sv.does}</text>
            </g>
            <g opacity={during}>
              <text x={cx} y={BY + 26} text-anchor="middle" class="tag strong">{sv.short}</text>
              <text x={cx} y={BY + 44} text-anchor="middle" class="tag">{sv.lines[0]}</text>
              <text x={cx} y={BY + 57} text-anchor="middle" class="tag">{sv.lines[1]}</text>
            </g>
            <g opacity={after}>
              <text x={cx} y={SVY + 19} text-anchor="middle" class="tag strong">{sv.short}</text>
              <text x={cx} y={SVY + 35} text-anchor="middle" class="tag">{sv.model}</text>
            </g>
          </g>
        </g>
      {/each}
      <!-- steps 1–2: the text between the servers, and what it says (parts 2 and 4) -->
      {#each [0, 1] as k}
        {@const x1 = boxX(k) + boxW(k) + 2}
        {@const x2 = boxX(k + 1) - 3}
        {@const cx = (x1 + x2) / 2}
        <g style:opacity={shown > 2 * k + 2 ? 1 : 0} style="transition: opacity 300ms">
          <g opacity={before}>
            <line {x1} y1={MID} {x2} y2={MID} stroke="var(--fg)" stroke-width="1.4" marker-end="url(#sc-arrow-fg)" />
            <text x={cx} y={MID - 7} text-anchor="middle" class="tag">text</text>
            <line x1={cx} y1={MID + 4} x2={cx} y2={BY + BH + 28} stroke="var(--faint)" stroke-dasharray="2 3" />
            <rect x={cx - 92} y={BY + BH + 30} width="184" height="24" rx="5" fill="white" stroke="var(--line)" />
            <text x={cx} y={BY + BH + 46} text-anchor="middle" class="tag strong">“{SAYS[k]}”</text>
          </g>
        </g>
      {/each}
      <!-- step 3: the added pieces, one by one, each with the arrows into and out of it; in step 4 they are nodes -->
      {#each ADDED as a, k}
        {@const x0 = lerp(sx(a.slot), nx(a.node), d)}
        <g style:opacity={added > k ? 1 : 0} style="transition: opacity 300ms">
          <rect x={x0} y={BY} width={SW} height={BH} rx="10" fill={ADD_SOFT} stroke={ADD} stroke-width="1.4" />
          <g opacity={1 - after}>
            <text x={x0 + SW / 2} y={BY + 26} text-anchor="middle" class="tag strong">{a.name}</text>
            <text x={x0 + SW / 2} y={BY + 44} text-anchor="middle" class="tag">{a.lines[0]}</text>
            <text x={x0 + SW / 2} y={BY + 57} text-anchor="middle" class="tag">{a.lines[1]}</text>
          </g>
          <g opacity={after}>
            <text x={x0 + SW / 2} y={BY + 26} text-anchor="middle" class="mono strong">{a.as}</text>
            <text x={x0 + SW / 2} y={BY + 44} text-anchor="middle" class="tag">{a.asLines[0]}</text>
            <text x={x0 + SW / 2} y={BY + 57} text-anchor="middle" class="tag">{a.asLines[1]}</text>
          </g>
        </g>
      {/each}
      {#each ARROW_PIECE as piece, j}
        <g style:opacity={added >= piece ? 1 : 0} style="transition: opacity 300ms">
          <line x1={sx(j) + SW + 2} y1={MID} x2={sx(j + 1) - 3} y2={MID} stroke={j === 0 ? LIS : 'var(--fg)'} stroke-width="1.4" marker-end="url(#{j === 0 ? 'sc-arrow-gen' : 'sc-arrow-fg'})" opacity={Math.max(0, 1 - 3 * d)} />
        </g>
      {/each}
      <g style:opacity={added > 0 ? 1 : 0} style="transition: opacity 300ms">
        <g opacity={Math.max(0, 1 - 3 * d)}>
          <rect x={centred(LEGEND3, 5.6)} y={BY + BH + 44} width="12" height="12" rx="3" fill={ADD_SOFT} stroke={ADD} />
          <text x={centred(LEGEND3, 5.6) + 18} y={BY + BH + 54} class="legend">{LEGEND3}</text>
        </g>
      </g>

      <!-- step 4: the nodes that call a server, the server row, and the edges a turn uses, in its order -->
      <g opacity={after}>
        {#each CALLERS as c}
          <rect x={nx(c.node)} y={BY} width={SW} height={BH} rx="10" fill={ADD_SOFT} stroke={ADD} stroke-width="1.4" />
          <text x={ncx(c.node)} y={BY + 26} text-anchor="middle" class="mono strong">{c.name}</text>
          <text x={ncx(c.node)} y={BY + 44} text-anchor="middle" class="tag">{c.lines[0]}</text>
          <text x={ncx(c.node)} y={BY + 57} text-anchor="middle" class="tag">{c.lines[1]}</text>
        {/each}
        <text x="16" y={SVY + 27} class="rowlabel">model servers</text>
        <rect x={centred(LEGEND4, 5.6)} y={SVY + SVH + 9} width="12" height="12" rx="3" fill={ADD_SOFT} stroke={ADD} />
        <text x={centred(LEGEND4, 5.6) + 18} y={SVY + SVH + 19} class="legend">{LEGEND4}</text>
      </g>
      <!-- 1: the audio goes to vad and asr both; vad sends asr two signals -->
      <g style:opacity={detail >= 1 ? 1 : 0} style="transition: opacity 300ms">
        <path d="M {sx(0) + PILL / 2} {pillY + 32} V {BY - 24} H {ncx(0)} V {BY - 3} M {sx(0) + PILL / 2} {BY - 24} H {ncx(1)} V {BY - 3}" fill="none" stroke={LIS} stroke-width="1.5" />
        <line x1={ncx(0)} y1={BY - 10} x2={ncx(0)} y2={BY - 3} stroke={LIS} stroke-width="1.5" marker-end="url(#sc-arrow-gen)" />
        <line x1={ncx(1)} y1={BY - 10} x2={ncx(1)} y2={BY - 3} stroke={LIS} stroke-width="1.5" marker-end="url(#sc-arrow-gen)" />
        <line x1={nx(0) + SW + 2} y1={MID} x2={nx(1) - 3} y2={MID} stroke="var(--fg)" stroke-width="1.4" marker-end="url(#sc-arrow-fg)" />
        <text x={nx(0) + SW + NGAP / 2} y={MID + 15} text-anchor="middle" class="tag">start,</text>
        <text x={nx(0) + SW + NGAP / 2} y={MID + 28} text-anchor="middle" class="tag">stop</text>
      </g>
      <!-- 2–4: each caller's request down to its server and the answer back up, then the edge on to the next node -->
      {#each CALLS as c, i}
        {@const cx = ncx(CALLED_BY[i])}
        <g style:opacity={detail >= i + 2 ? 1 : 0} style="transition: opacity 300ms">
          <line x1={cx - 10} y1={BY + BH + 2} x2={cx - 10} y2={SVY - 3} stroke={i === 0 ? LIS : 'var(--fg)'} stroke-width="1.4" marker-end="url(#{i === 0 ? 'sc-arrow-gen' : 'sc-arrow-fg'})" />
          <line x1={cx + 10} y1={SVY - 2} x2={cx + 10} y2={BY + BH + 3} stroke={i === 2 ? MOD : 'var(--fg)'} stroke-width="1.4" marker-end="url(#{i === 2 ? 'sc-arrow-mod' : 'sc-arrow-fg'})" />
          <text x={cx - 16} y={BY + BH + 26} text-anchor="end" class="tag">{c.down}</text>
          <text x={cx + 16} y={BY + BH + 26} class="tag">{c.up}</text>
          {#if i < 2}
            <line x1={nx(CALLED_BY[i]) + SW + 2} y1={MID} x2={nx(CALLED_BY[i] + 1) - 3} y2={MID} stroke="var(--fg)" stroke-width="1.4" marker-end="url(#sc-arrow-fg)" />
          {/if}
        </g>
      {/each}
      <!-- dialog → llm comes with the llm call; llm → dialog (the reply) with it, tts → dialog (turn.done) with the tts call -->
      <g style:opacity={detail >= 3 ? 1 : 0} style="transition: opacity 300ms">
        <line x1={nx(2) + SW + 2} y1={MID} x2={nx(3) - 3} y2={MID} stroke="var(--fg)" stroke-width="1.4" marker-end="url(#sc-arrow-fg)" />
        <path d="M {nx(3) + 23} {BY - 2} V {BY - 24} H {ncx(2) + 14} V {BY - 3}" fill="none" stroke="var(--fg)" stroke-width="1.4" marker-end="url(#sc-arrow-fg)" />
        <text x={(nx(3) + 23 + ncx(2) + 14) / 2} y={BY - 29} text-anchor="middle" class="tag">the reply</text>
      </g>
      <g style:opacity={detail >= 4 ? 1 : 0} style="transition: opacity 300ms">
        <path d="M {nx(4) + 18} {BY - 2} V {BY - 46} H {ncx(2) - 12} V {BY - 3}" fill="none" stroke="var(--fg)" stroke-width="1.4" marker-end="url(#sc-arrow-fg)" />
        <text x={(nx(4) + 18 + ncx(2) - 12) / 2} y={BY - 51} text-anchor="middle" class="tag">turn.done, once its sound has played</text>
      </g>

      </g>
      {:else if cur.scene === 'vad'}
        {@render vadStep()}
      {:else if cur.scene === 'dialog'}
        {@render dialogStep()}
      {:else if cur.scene === 'tts'}
        {@render ttsStep()}
      {:else}
        {@render turnStep()}
      {/if}

      {#if cur.scene === 'pipeline'}
        <text x={W / 2} y={H - 26} text-anchor="middle" class="footnote">left out: the aligner node, the client's own events, and the VAD's signals to dialog, all used to stop a reply (chapter {CH_STOP})</text>
      {:else if cur.scene === 'tts'}
        <text x={W / 2} y={H - 26} text-anchor="middle" class="footnote">a sentence over {MAX_SENTENCE_WORDS} words is cut in two, at a comma where it can be</text>
      {:else if cur.scene === 'dialog'}
        <text x={W / 2} y={H - 26} text-anchor="middle" class="footnote">turns 1 and 2 are examples; the profile's system prompt is longer</text>
      {:else if cur.scene === 'turn'}
        <text x={W / 2} y={H - 26} text-anchor="middle" class="footnote">times are examples, except the first sound: SGLang-Omni measured a median {(CASCADE_FIRST_SOUND_MS / 1000).toFixed(2)} s (Qwen3.8-27B, two H200s)</text>
      {:else if cur.scene === 'vad'}
        <text x={W / 2} y={H - 26} text-anchor="middle" class="footnote">{VAD_SILENCE_MS} ms, not 500: at 500 ms a pause after a comma often split one question into two turns</text>
      {:else}
        <text x={W / 2} y={H - 26} text-anchor="middle" class="footnote">amber: the listener's speech · blue: the model's{cur.scene === 'missing' ? '' : ' · the conversation is an example'}</text>
      {/if}
      {#if cur.scene === 'dialog'}
        <text x={W / 2} y={H - 10} text-anchor="middle" class="footnote">dialog never shortens the list; once the next turn might not fit in {MAX_HISTORY_CHARS.toLocaleString('en-US')} characters, the session ends</text>
      {:else if cur.scene === 'turn'}
        <text x={W / 2} y={H - 10} text-anchor="middle" class="footnote">SGLang-Omni: max_output_lead_ms, {OUTPUT_LEAD_MS.toLocaleString('en-US')} by default, sets how far ahead the server sends</text>
      {:else if answered}
        <text x={W / 2} y={H - 10} text-anchor="middle" class="footnote">SGLang-Omni: the qwen3-asr-qwen3-tts-vivian profile (examples/streaming_cascade/profiles)</text>
      {:else}
        <text x={W / 2} y={H - 10} text-anchor="middle" class="footnote">Qwen3.8-27B is served by SGLang as in chapters 1–15; chapters {CH_OMNI}–{CH_DUPLEX} served models that hear and speak themselves</text>
      {/if}
    </svg>
  </div>

  <StepControls {step} total={steps.length} caption={cur.caption} {prev} {next} onchange={(n) => (step = n)} />
</figure>
