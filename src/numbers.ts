// The book's running example, shared by every chapter so a number means the same thing everywhere:
// Llama-3-8B in bf16 on one H100 SXM. Derive from these rather than typing results, so a change propagates.

// the GPU
export const HBM_GB = 80;            // memory
export const BW = 3.35;              // HBM bandwidth, TB/s
export const TFLOPS = 989;           // dense bf16 math, TFLOP/s
export const SMS = 132;              // streaming multiprocessors

// the model
export const W_GB = 16;              // weights
export const GFLOP_PER_TOKEN = 16;   // ≈ 2 × 8B parameters
export const LAYERS = 32;
export const HEADS = 32;             // query heads
export const KV_HEADS = 8;           // grouped-query attention: 4 query heads per K/V head
export const HEAD_DIM = 128;
export const D_MODEL = 4096;
export const D_FF = 14336;
export const VOCAB = 128256;         // tokens in the vocabulary
export const BYTES = 2;              // bf16

// k and v for one token, across the model: 128 KB (chapter 3)
export const KB_PER_TOKEN = (LAYERS * KV_HEADS * HEAD_DIM * 2 * BYTES) / 1024;

// the Omni running example (chapters 16–21): Qwen3-Omni as SGLang-Omni serves it
export const SPEECH_IN_HZ = 16000;     // audio samples a second the model reads
export const SPEECH_OUT_HZ = 24000;    // audio samples a second the model writes
export const VISION_PATCH = 16;        // pixels a side per patch
export const VISION_MERGE = 2;         // patches merged 2 × 2 into one prompt position
export const AUDIO_FRAMES_PER_SEC = 100;   // feature frames the audio encoder reads a second
export const AUDIO_POS_PER_100 = 13;       // prompt positions per 100 feature frames
export const CODES_PER_FRAME = 16;         // speech out: codes that describe one frame of sound
export const CODE_VALUES = 2048;           // each code is one of 2,048 values
export const SAMPLES_PER_FRAME = 1920;     // sound samples the codec writes per frame (8 · 5 · 4 · 3 · 2 · 2)
export const OMNI_HIDDEN = 2048;           // the thinker's width: numbers in one token's vector (and in one encoder embedding)
// Qwen3-Omni's parameters, in billions, counted from its checkpoint; × BYTES for its bf16 weights in GB.
// The talker's count includes its code predictor.
export const OMNI_PARAMS_B = { thinker: 30.5, talker: 3.3, audio: 0.65, vision: 0.54, code2wav: 0.22 };
// the thinker's attention: k and v for one token, across its layers, is 96 KB
export const OMNI_LAYERS = 48;
export const OMNI_KV_HEADS = 4;
export const OMNI_KB_PER_TOKEN = (OMNI_LAYERS * OMNI_KV_HEADS * HEAD_DIM * 2 * BYTES) / 1024;

// the streaming cascade (chapters 22–23), as SGLang-Omni's qwen3-asr-qwen3-tts-vivian profile runs it
export const VAD_SILENCE_MS = 800;        // silence that ends an utterance (the vad stage's default)
export const VAD_PREFIX_MS = 300;         // audio before the first speech frame that belongs to the utterance
export const ASR_LOOKBACK_MS = 2000;      // audio the recognizer holds while no utterance is open
export const OUTPUT_LEAD_MS = 1000;       // reply audio leaves at most this far ahead of real time
export const OUTPUT_SLICE_MS = 40;        // the pieces it leaves in once paced (the pacer's MIN_SLICE_MS)
export const SENTENCE_PAUSE_MS = 200;     // silence the profile adds before each sentence after the first
export const MAX_SENTENCE_WORDS = 24;     // most words in one speech request
export const CHAT_MAX_TOKENS = 512;       // the llm node's max_tokens
export const MAX_HISTORY_CHARS = 65536;   // the dialog's bound on the history
// the three services: model, port, GPU, and --mem-fraction-static
export const CASCADE = {
  asr: { model: 'Qwen3-ASR-1.7B', port: 8002, gpu: 1, mem: 0.08 },
  chat: { model: 'Qwen3.8-27B', port: 8000, gpu: 0, mem: 0.85 },
  tts: { model: 'Qwen3-TTS-12Hz-1.7B-Base', port: 8005, gpu: 1, mem: 0.12 },
};
export const ALIGNER_PORT = 8010;
// the running example of chapters 22–23: turn 3 of a conversation; times illustrative
export const CASCADE_QUESTION = { text: "What's the weather like?", fromMs: 5000, toMs: 6400 };
export const CASCADE_REPLY = "It's sunny in Pittsburgh today. The high is 45 degrees. Bring a jacket tonight.";
export const CASCADE_REPLY_SENTENCE_END_MS = [1800, 3400, 5200];   // where each sentence's sound ends, from the reply's first sound
export const CASCADE_TURN = 3;
// SGLang-Omni's median from the end of speech to a reply's first sound, Qwen3.8-27B with the synthesizer reading its text, two H200s (full_duplex_guide.md)
export const CASCADE_FIRST_SOUND_MS = 1290;
export const CASCADE_REPLY_AT_MS = CASCADE_QUESTION.toMs + Math.round(CASCADE_FIRST_SOUND_MS / 100) * 100;   // the reply's first sound plays, on chapter 22's clock
// the rest of that turn on the same clock (Ch. 22 Step 8, picked up by chapter 23); illustrative
export const CASCADE_TEXT_AT_MS = CASCADE_QUESTION.toMs + VAD_SILENCE_MS + 100;   // asr's text reaches dialog
export const CASCADE_SENTENCE1_AT_MS = CASCADE_TEXT_AT_MS + 200;                 // llm has written sentence 1
export const CASCADE_WRITTEN_AT_MS = CASCADE_TEXT_AT_MS + 400;                   // and the whole reply
export const CASCADE_MAKE_SPEED = 3;                                              // tts makes sound this many times faster than it plays
const CASCADE_SOUND_START_MS = [0, ...CASCADE_REPLY_SENTENCE_END_MS.slice(0, -1)];
// each sentence in tts, from its request to its last sound
export const CASCADE_MADE = (() => {
  let t = CASCADE_SENTENCE1_AT_MS;
  return CASCADE_REPLY_SENTENCE_END_MS.map((e, k) => {
    const from = t;
    t = (k === 0 ? CASCADE_REPLY_AT_MS : t) + (e - CASCADE_SOUND_START_MS[k]) / CASCADE_MAKE_SPEED;
    return { from, to: t };
  });
})();
// each sentence's sound leaving the server: once made, and at most OUTPUT_LEAD_MS before it plays
export const CASCADE_SENT = CASCADE_REPLY_SENTENCE_END_MS.map((e, k) => ({
  from: k ? Math.max(CASCADE_MADE[k - 1].to, CASCADE_REPLY_AT_MS + CASCADE_SOUND_START_MS[k] - OUTPUT_LEAD_MS) : CASCADE_REPLY_AT_MS,
  to: Math.max(CASCADE_MADE[k].to, CASCADE_REPLY_AT_MS + e - OUTPUT_LEAD_MS),
}));
export const CASCADE_INTERRUPT = { text: 'Wait, and tomorrow?', atMs: 2400, lenMs: 1400 };   // from the reply's first sound
