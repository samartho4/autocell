/* Live-voice meeting client — secondary path behind the room's "live voice" toggle.
   GET /realtime/session → open our server proxy WebSocket (key stays server-side) →
   mic up / audio down, and dispatch tool calls. */

const API = (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_API) || "";

function b64FromInt16(int16) {
  const u8 = new Uint8Array(int16.buffer, int16.byteOffset, int16.byteLength);
  let s = "";
  for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return btoa(s);
}

function int16FromB64(b64) {
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Int16Array(u8.buffer);
}

async function fetchSession(surface = "critic") {
  const r = await fetch(`${API}/realtime/session?surface=${encodeURIComponent(surface)}`);
  if (!r.ok) throw new Error(`realtime/session ${r.status}`);
  return r.json();
}

/**
 * Open a live-voice session via the server proxy.
 * @returns {Promise<{ close: ()=>void }>}
 */
export async function startLiveVoice({ trial, studyId, onStatus, onTranscript, onTool } = {}) {
  const session = await fetchSession("critic");
  if (!session.available) throw new Error("Qwen key not available on server");
  onStatus?.("connecting");

  const proxyPath = session.proxy || "/realtime/proxy";
  const wsBase = API.replace(/^http/, "ws");
  const sock = await new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBase}${proxyPath}`);
    const t = setTimeout(() => { try { ws.close(); } catch {} reject(new Error("proxy connect timeout")); }, 10000);
    ws.onopen = () => { clearTimeout(t); resolve(ws); };
    ws.onerror = () => { clearTimeout(t); reject(new Error("proxy ws error")); };
  });

  sock.send(JSON.stringify({ type: "session.update", session: session.config }));
  sock.send(JSON.stringify({
    type: "conversation.item.create",
    item: {
      type: "message", role: "user",
      content: [{
        type: "input_text",
        text: `We are reviewing trial #${trial?.id}. primary=${trial?.score}, robust=${trial?.robust}. Diff:\n${(trial?.diff || "").slice(0, 1000)}\nGreet briefly and say you are ready. Use tools if you need the full diff or a robust re-run.`,
      }],
    },
  }));
  sock.send(JSON.stringify({ type: "response.create" }));
  onStatus?.("connected");

  const audioCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });
  let nextStart = 0;
  function playPcm16(int16) {
    const f32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) f32[i] = int16[i] / 32768;
    const buf = audioCtx.createBuffer(1, f32.length, 24000);
    buf.copyToChannel(f32, 0);
    const src = audioCtx.createBufferSource();
    src.buffer = buf;
    src.connect(audioCtx.destination);
    const t = Math.max(audioCtx.currentTime, nextStart);
    src.start(t);
    nextStart = t + buf.duration;
  }

  let mediaStream = null, processor = null, mediaSrc = null;
  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } });
    mediaSrc = audioCtx.createMediaStreamSource(mediaStream);
    processor = audioCtx.createScriptProcessor(4096, 1, 1);
    processor.onaudioprocess = (e) => {
      if (sock.readyState !== WebSocket.OPEN) return;
      const input = e.inputBuffer.getChannelData(0);
      const ratio = audioCtx.sampleRate / 16000;
      const outLen = Math.floor(input.length / ratio);
      const pcm = new Int16Array(outLen);
      for (let i = 0; i < outLen; i++) {
        const s = Math.max(-1, Math.min(1, input[Math.floor(i * ratio)]));
        pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      sock.send(JSON.stringify({ type: "input_audio_buffer.append", audio: b64FromInt16(pcm) }));
    };
    mediaSrc.connect(processor);
    processor.connect(audioCtx.destination);
    onStatus?.("listening");
  } catch (err) {
    onStatus?.("mic-denied");
    console.warn("live voice: mic unavailable — proving socket round-trip via text seed", err);
  }

  async function handleTool(name, args, callId) {
    onTool?.({ name, args });
    let result = { ok: false };
    try {
      if (name === "get_candidate_diff") {
        result = { program_id: trial?.id, diff: trial?.diff, primary: trial?.score, robust: trial?.robust };
      } else if (name === "rerun_robust_metric") {
        const r = await fetch(`${API}/studies/${studyId}/robust/${args.program_id || trial?.id}`, { method: "POST" });
        result = r.ok ? await r.json() : { error: r.status };
      } else if (name === "set_verdict") {
        const r = await fetch(`${API}/studies/${studyId}/verdict`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ program_id: args.program_id || trial?.id, verdict: args.verdict }),
        });
        result = r.ok ? await r.json() : { error: r.status };
      } else {
        result = { error: `unknown tool ${name}` };
      }
    } catch (e) {
      result = { error: String(e.message || e) };
    }
    sock.send(JSON.stringify({
      type: "conversation.item.create",
      item: { type: "function_call_output", call_id: callId, output: JSON.stringify(result) },
    }));
    sock.send(JSON.stringify({ type: "response.create" }));
  }

  sock.onmessage = (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    const t = msg.type || "";
    if (t === "session.created" || t === "session.updated") onStatus?.("live");
    if (t === "response.audio.delta" || t === "response.output_audio.delta") {
      const b64 = msg.delta || msg.audio;
      if (b64) playPcm16(int16FromB64(b64));
    } else if (t === "response.audio_transcript.delta" || t === "response.text.delta") {
      onTranscript?.(msg.delta || "");
    } else if (t === "response.function_call_arguments.done") {
      let args = {};
      try { args = JSON.parse(msg.arguments || "{}"); } catch {}
      if (msg.name && msg.call_id) handleTool(msg.name, args, msg.call_id);
    } else if (t === "response.output_item.done" && msg.item?.type === "function_call") {
      let args = {};
      try { args = JSON.parse(msg.item.arguments || "{}"); } catch {}
      handleTool(msg.item.name, args, msg.item.call_id);
    } else if (t === "error") {
      onStatus?.(`error: ${(msg.error && msg.error.message) || "unknown"}`);
    }
  };

  sock.onclose = () => onStatus?.("closed");

  return {
    close() {
      try { sock.close(); } catch {}
      try { processor && processor.disconnect(); } catch {}
      try { mediaSrc && mediaSrc.disconnect(); } catch {}
      try { mediaStream && mediaStream.getTracks().forEach(tr => tr.stop()); } catch {}
      try { audioCtx.close(); } catch {}
      onStatus?.("closed");
    },
  };
}
