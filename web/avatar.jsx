import React, { useEffect, useRef } from "react";

/* Avatar3D — DialogLab's actual TalkingHead 3D heads on the autocell stage.
   This ports the exact initialization from DialogLab's ExperienceMode.jsx
   (new TalkingHead → showAvatar → setView → playGesture/speakText), pointed at
   the GLB head models copied from DialogLab (public/assets/<surface>.glb).

   Rendering is gated on WebGL: with no WebGL (e.g. SSR / headless test) it renders
   nothing and the parent Seat keeps its initial-letter disc. Real lip-sync runs only
   when a TTS endpoint + key are configured; otherwise the head gestures + makes eye
   contact on its turn (still visibly "the one speaking"). */

const GLB = {
  architecture:"/assets/architecture.glb", features:"/assets/features.glb",
  optimization:"/assets/optimization.glb", loss:"/assets/loss.glb",
  critic:"/assets/critic.glb", you:"/assets/you.glb",
};
const BODY = { architecture:"M", features:"F", optimization:"M", loss:"F", critic:"M", you:"F" };
const VOICE = { M:"en-GB-Standard-B", F:"en-GB-Standard-A" };

// optional real lip-sync: set VITE_TTS_ENDPOINT (a Google-TTS-compatible proxy, e.g. on server/app.py)
const TTS_ENDPOINT = (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_TTS_ENDPOINT) || "/api/tts";
const ttsKey = () => (typeof localStorage !== "undefined" && localStorage.getItem("TTS_API_KEY")) || null;

function hasWebGL(){
  try {
    if (typeof document === "undefined") return false;
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl") || c.getContext("experimental-webgl")));
  } catch { return false; }
}

// load DialogLab's talkinghead.mjs once, lazily (keeps three out of the Home bundle path)
let THPromise = null;
function loadTalkingHead(){
  if (!THPromise) THPromise = import("./libs/talkinghead.mjs").then(m => m.TalkingHead);
  return THPromise;
}

export default function Avatar3D({ surface, speaking, speakText, onReady }){
  const holder = useRef(null);
  const avatarRef = useRef(null);

  useEffect(() => {
    let alive = true, avatar = null;
    if (!hasWebGL()) return;                       // no WebGL → parent keeps the disc
    (async () => {
      try {
        const TalkingHead = await loadTalkingHead();
        if (!alive || !holder.current) return;
        const el = holder.current;
        el.style.width = "100%"; el.style.height = "100%"; el.style.position = "relative"; el.style.overflow = "hidden";

        // ---- exact DialogLab construction ----
        avatar = new TalkingHead(el, {
          ttsEndpoint: TTS_ENDPOINT,
          ttsApikey: ttsKey(),
          lipsyncModules: ["en"],
          cameraView: "head",
          modelPixelRatio: (typeof window !== "undefined" && window.devicePixelRatio) || 1,
        });
        avatar._isStopped = false;
        const origStop = avatar.stop;
        avatar.stop = async function(){ const r = await origStop.apply(this, arguments); this._isStopped = true; return r; };

        const body = BODY[surface] || "F";
        await avatar.showAvatar({
          id: surface, name: surface,
          url: GLB[surface] || GLB.you,
          body,
          avatarMood: "neutral",
          ttsLang: "en-GB",
          ttsVoice: VOICE[body],
          lipsyncLang: "en",
          transparent: true,
        });
        try { await avatar.setView("head", { cameraDistance: 0.25, cameraRotateY: 0 }); } catch {}

        el.querySelectorAll("canvas").forEach(c => { c.style.width="100%"; c.style.height="100%"; c.style.display="block"; c.style.imageRendering="auto"; });
        avatarRef.current = avatar;
        onReady && onReady();
      } catch (err) {
        console.warn("TalkingHead unavailable, using disc fallback:", err && err.message || err);
      }
    })();
    return () => { alive = false; try { avatar && avatar.stop && avatar.stop(); } catch {} };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surface]);

  // react to whose turn it is — real speech if TTS configured, else a live gesture
  useEffect(() => {
    const a = avatarRef.current; if (!a) return;
    try {
      if (speaking) {
        a.setMood && a.setMood("happy");
        if (ttsKey() && speakText && a.speakText) {
          a.speakText(speakText);                                  // ← real audio + lip-sync (DialogLab path)
        } else if (a.playGesture) {
          const g = ["side","index","handup"][Math.floor(Math.random()*3)];
          a.playGesture(g, 2, Math.random() > 0.5, 500);
          a.lookAtCamera && a.lookAtCamera(700);
        }
      } else {
        a.setMood && a.setMood("neutral");
      }
    } catch {}
  }, [speaking, speakText]);

  return <div ref={holder} style={{ width:"100%", height:"100%" }} />;
}
