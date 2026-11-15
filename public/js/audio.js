// Sons sintetizados com Web Audio (sem arquivos). Só é ativado após uma interação do usuário.
let ctx = null;
let enabled = true;

export function setSoundEnabled(v) { enabled = !!v; }

export function unlockAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  try {
    if (!ctx) ctx = new AC();
    if (ctx.state === 'suspended') ctx.resume();
  } catch { ctx = null; }
}

function noise(dur, freq, gain, when = 0) {
  const t = ctx.currentTime + when;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.9;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(t);
}

function tone(freq, dur, gain, when = 0, type = 'sine') {
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t); o.stop(t + dur + 0.02);
}

export function sfx(name) {
  if (!enabled || !ctx || ctx.state !== 'running') return;
  try {
    switch (name) {
      case 'deal': for (let i = 0; i < 6; i++) noise(0.05, 2400, 0.18, i * 0.05); break;
      case 'card': noise(0.07, 2000, 0.3); break;
      case 'play': noise(0.08, 1700, 0.35); noise(0.06, 2600, 0.2, 0.05); break;
      case 'pass': tone(330, 0.12, 0.06, 0, 'triangle'); break;
      case 'select': tone(1200, 0.04, 0.025); break;
      case 'turn': tone(880, 0.12, 0.05); tone(1320, 0.16, 0.04, 0.09); break;
      case 'clear': noise(0.18, 900, 0.15); break;
      case 'error': tone(180, 0.15, 0.06, 0, 'square'); break;
      case 'revolution': [220, 175, 147, 110].forEach((f, i) => tone(f, 0.25, 0.08, i * 0.1, 'sawtooth')); break;
      case 'win': [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.3, 0.07, i * 0.12, 'triangle')); break;
      case 'lose': [392, 330, 262].forEach((f, i) => tone(f, 0.3, 0.06, i * 0.14, 'triangle')); break;
      default: break;
    }
  } catch { /* ignore */ }
}
