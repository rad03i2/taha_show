// تسجيل صوتي إلى ملف WAV (16kHz أحادي) بلا اعتماديات، يعمل في WebView أندرويد ويُشغَّل في واتساب مباشرة.
let st = null;
export const recording = () => !!st;

export async function startRec(onLevel) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx; try { ctx = new AC({ sampleRate: 16000 }); } catch (e) { ctx = new AC(); }
  if (ctx.state === 'suspended') await ctx.resume();
  const src = ctx.createMediaStreamSource(stream);
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  const chunks = [];
  proc.onaudioprocess = (e) => {
    const d = e.inputBuffer.getChannelData(0); chunks.push(new Float32Array(d));
    if (onLevel) { let s = 0; for (let i = 0; i < d.length; i += 8) s += d[i] * d[i]; onLevel(Math.sqrt(s / (d.length / 8))); }
  };
  src.connect(proc); proc.connect(ctx.destination);
  st = { stream, ctx, src, proc, chunks, rate: ctx.sampleRate, t0: Date.now() };
}

const resample = (data, from, to) => {
  if (from === to) return data;
  const n = Math.floor(data.length * to / from); const out = new Float32Array(n); const k = from / to;
  for (let i = 0; i < n; i++) { const p = i * k; const i0 = Math.floor(p); const f = p - i0; out[i] = (data[i0] || 0) * (1 - f) + (data[i0 + 1] || 0) * f; }
  return out;
};
function wav(samples, rate) {
  const buf = new ArrayBuffer(44 + samples.length * 2); const v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) { const s = Math.max(-1, Math.min(1, samples[i])); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  return new Uint8Array(buf);
}
export async function stopRec() {
  if (!st) return null;
  const s = st; st = null;
  s.proc.disconnect(); s.src.disconnect(); s.stream.getTracks().forEach((t) => t.stop()); try { await s.ctx.close(); } catch (e) { /* لا شيء */ }
  let n = 0; s.chunks.forEach((c) => { n += c.length; });
  const all = new Float32Array(n); let o = 0; s.chunks.forEach((c) => { all.set(c, o); o += c.length; });
  const bytes = wav(resample(all, s.rate, 16000), 16000);
  let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return { blob: new Blob([bytes], { type: 'audio/wav' }), base64: btoa(bin), seconds: Math.round((Date.now() - s.t0) / 1000), size: bytes.length };
}
export function cancelRec() { if (!st) return; const s = st; st = null; try { s.proc.disconnect(); s.src.disconnect(); s.stream.getTracks().forEach((t) => t.stop()); s.ctx.close(); } catch (e) { /* لا شيء */ } }
