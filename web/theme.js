/* autocell — the one design system. Single source of truth for tokens + primitives.
   Both the console (studies / study / setup) and the society room import from here, so
   the two halves read as one product. Warm paper, serif display, disciplined orange,
   role-coded specialists. Alive, not timid. */

export const C = {
  // surfaces
  paper:"#F4EFE6", surface:"#EFE8DA", card:"#FBF7EF", raise:"#F7F2E8", sink:"#2B2320",
  // ink + neutrals
  ink:"#211C14", body:"#4A4437", mut:"#8A7E6B", faint:"#A69C89", ghost:"#CFC4AE",
  line:"#E1D8C6", line2:"#DED4C1", selection:"#F6DCC5",
  // the one orange (gain · your action · the society itself)
  orange:"#C85D26", orangeHi:"#E07C38", gold:"#C9A15E",
  // outcomes
  keep:"#7A9B6B", revert:"#B7AC97", flag:"#C85D26",
};

// role palette — each specialist owns a surface of the model, and a hue
export const ROLE = {
  Architecture:{ c:"#5E7488", focus:"model structure" },
  Features:    { c:"#7A9B6B", focus:"inputs & encoders" },
  Loss:        { c:"#B08A4A", focus:"objective & calibration" },
  Optimization:{ c:"#8A7CA8", focus:"training dynamics" },
  Data:        { c:"#4E9AA0", focus:"sampling & splits" },
  Reviewer:    { c:"#C85D26", focus:"audits suspicious wins" },
  You:         { c:"#211C14", focus:"the PI — steers, decides what's real" },
};
export const roleColor = (r)=> (ROLE[r] && ROLE[r].c) || C.mut;

export const F = {
  serif:"'Newsreader',Georgia,'Times New Roman',serif",   // display
  sans:"'Hanken Grotesk',system-ui,-apple-system,sans-serif", // body / ui
  mono:"'IBM Plex Mono',ui-monospace,'SF Mono',monospace",    // numbers / labels / code
};

// the engines a specialist can be assigned — real Qwen Cloud models (DashScope, OpenAI-compatible).
// a model per agent: heavy reasoning where the edit is structural, fast/cheap where it's high-volume.
export const MODELS = ["qwen3.7-max","qwen3.7-plus","qwen3.6-flash","qwen3-coder","qwen-flash","qwen-turbo"];
export const MODEL_META = {
  "qwen3.7-max":   {tag:"flagship", note:"reasoning-native · 1M context · hard structural diffs"},
  "qwen3.7-plus":  {tag:"balanced", note:"the specialist default — strong + affordable"},
  "qwen3.6-flash": {tag:"fast",     note:"high-volume proposing & triage"},
  "qwen3-coder":   {tag:"code",     note:"code-specialised diff writer"},
  "qwen-flash":    {tag:"lite",     note:"latency-optimised, low cost"},
  "qwen-turbo":    {tag:"lite",     note:"cheapest & fastest"},
};
export const MODEL_TAG_COLOR = {flagship:"#C85D26", balanced:"#5E7488", fast:"#7A9B6B", code:"#8A7CA8", lite:"#B08A4A"};
export const REALTIME_MODEL = "qwen3-omni-flash-realtime";   // the live-voice model in the room
export const EMBED_MODEL = "text-embedding-v4";              // novelty / de-dup (internal)

export const R = { xs:5, sm:7, md:9, lg:12, xl:16 };          // radius scale
export const num = { fontFamily:F.mono, fontVariantNumeric:"tabular-nums" };

// small style helpers so components don't re-declare the same objects
export const card = { background:C.card, border:`1px solid ${C.line}`, borderRadius:R.lg };
export const eyebrow = { font:`600 10px ${F.mono}`, letterSpacing:".12em", textTransform:"uppercase", color:C.faint };
export const btn = (primary)=>({ display:"inline-flex", gap:6, alignItems:"center", cursor:"pointer",
  font:`600 13px ${F.sans}`, padding:"7px 13px", borderRadius:R.md,
  border:`1px solid ${primary?C.orange:C.line}`, background:primary?C.orange:C.card, color:primary?"#FDFBF7":C.ink,
  boxShadow:primary?"0 1px 2px rgba(150,75,30,.28)":"none" });
export const chip = (on)=>({ font:`500 11px ${F.sans}`, padding:"4px 9px", borderRadius:R.sm, cursor:"pointer",
  display:"inline-flex", gap:4, alignItems:"center", border:`1px solid ${on?C.orange:C.line}`,
  background:on?"#FBEEE6":"transparent", color:on?C.orange:C.mut });

// motion — used across both halves
export const CSS = `
@keyframes acPulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.35;transform:scale(.6)}}
@keyframes acFade{0%{opacity:0;transform:translateY(6px)}100%{opacity:1;transform:translateY(0)}}
@keyframes acIn{0%{opacity:0}100%{opacity:1}}
@keyframes acPing{0%{transform:scale(1);opacity:.7}80%,100%{transform:scale(2.6);opacity:0}}
@keyframes acFloat{0%{transform:translateY(0);opacity:0}25%{opacity:1}100%{transform:translateY(-16px);opacity:0}}
@keyframes acWave{0%,100%{height:30%}50%{height:100%}}`;

export const money = (v)=> "$" + (v==null?0:v).toFixed(0);
export const fmtScore = (v,dir)=> v==null? "—" : v.toFixed(2);
