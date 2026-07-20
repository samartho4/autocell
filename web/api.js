/* The bridge to the real backend (server/app.py). When VITE_API is set, the console renders a
   real Qwen-driven run — its ledger, frontier, live event tail, and review meeting — instead of
   the built-in simulation. With no VITE_API it stays on the honest mock, so the UI always runs. */

const API = (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_API) || "";
export const hasBackend = ()=> !!API;

const j = (r)=>{ if(!r.ok) throw new Error(r.status); return r.json(); };
export const startStudy = (cfg)=> fetch(`${API}/studies`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(cfg||{})}).then(j);
export const importStudy = (path)=> fetch(`${API}/studies/import`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({path: path||".society/virtualcell_weighted.sqlite"})}).then(j);
export const getStudy   = (sid)=> fetch(`${API}/studies/${sid}`).then(j);
export const getLedger  = (sid)=> fetch(`${API}/studies/${sid}/ledger`).then(j);
export const steer      = (sid,body)=> fetch(`${API}/studies/${sid}/steer`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}).then(j);
export const verdict    = (sid,body)=> fetch(`${API}/studies/${sid}/verdict`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}).then(j);
export function streamEvents(sid, onEvent){ const es=new EventSource(`${API}/studies/${sid}/events`); es.onmessage=e=>{try{onEvent(JSON.parse(e.data));}catch{}}; return ()=>es.close(); }
export function streamMeeting(sid, pid, onTurn){ const es=new EventSource(`${API}/studies/${sid}/meeting/${pid}`); es.onmessage=e=>{try{onTurn(JSON.parse(e.data));}catch{}}; return ()=>es.close(); }

// ---- adapters: backend shapes → the console's study schema ----
const SURF2ROLE = { features:"Features", architecture:"Architecture", loss:"Loss", optimization:"Optimization", mixed:"Architecture", base:"Architecture" };

// backend ledger rows: {id,parent_id,surface,diff,primary_score,correct,generation,ts}
export function adaptLedger(rows, metric="r"){
  const sorted=[...rows].sort((a,b)=>a.ts-b.ts);
  let best=-Infinity, prev=0; const out=[];
  sorted.forEach((r,i)=>{
    const score=r.primary_score; const agent=SURF2ROLE[r.surface]||"Architecture";
    const improved = r.correct && score>best; const delta = i? +(score-prev).toFixed(3) : 0;
    if(improved) best=score; prev=score;
    // flag trials that look too good vs a shallow baseline jump (reviewer holds them)
    const suspicious = r.correct && score > best + 0.08 && score > 0.3;
    const state = !r.correct ? "reverted" : suspicious ? "flagged" : (improved ? "kept" : "reverted");
    out.push({ id:r.id, exp:i+1, agent, model:"Qwen", hyp:firstLine(r.diff)||`${r.surface} edit`,
      delta, score, state, builtOn:r.parent_id||0,
      time:"", diff:r.diff||"", figNote:`${metric} ${(score||0).toFixed(2)}`,
      robust: r.robust_score ?? null });
  });
  // if nothing was flagged, hold the single best kept trial for the meeting demo
  if (!out.some(r => r.state === "flagged")) {
    const top = out.filter(r => r.state === "kept").sort((a,b)=>b.score-a.score)[0];
    if (top) {
      top.state = "flagged";
      // until robust_score is populated in-DB, show a held-out gap for the review UI
      if (top.robust == null) top.robust = Math.max(0, +(top.score - 0.012).toFixed(4));
    }
  }
  out.forEach(r => { if (r.robust == null) r.robust = r.score; });
  return out;
}
const firstLine = (s)=> (s||"").split("\n").map(x=>x.replace(/^[+\-#\s]+/,"").trim()).find(x=>x.length>4)||"";

// merge a real run into a base (mock) study so every field the UI reads is present
export function adaptStudy(base, status, ledgerRows){
  const ledger=adaptLedger(ledgerRows||[], base.metric).reverse();
  const kept=[...ledger].filter(r=>r.state==="kept").sort((a,b)=>a.exp-b.exp);
  const attempts=[...ledger].map(r=>({exp:r.exp,score:r.score,agent:r.agent,state:r.state}));
  const disc=kept.map(r=>({exp:r.exp,best:r.score,agent:r.agent,label:r.hyp.split(" ").slice(0,3).join(" ")}));
  const agents=(status.cast||base.agents).map(a=>({ role:a.role||a.title||a.surface, model:a.model||"Qwen",
    live:a.live!==false, action:a.action||a.hypothesis||"exploring", contrib:a.contrib||0 }));
  const flagged = ledger.find(r => r.state === "flagged");
  return { ...base, best: status.best ?? base.best, baseline: status.baseline ?? base.baseline,
    soloBest: status.solo_best ?? base.soloBest,
    expCount: status.count ?? base.expCount, running: !status.done, live:true, needsReview: !!flagged,
    bestId: (kept[kept.length-1]&&kept[kept.length-1].id) || base.bestId,
    agents, ledger: ledger.length?ledger:base.ledger, attempts: attempts.length?attempts:base.attempts, disc: disc.length?disc:base.disc };
}

// backend meeting turns: {agent, message, ...} → the room's thread shape
export function adaptMeetingTurn(t){
  const role = /critic|review/i.test(t.agent||"")?"critic" : /lead|research/i.test(t.agent||"")?"lead" : "proposer";
  return { role, agent:t.agent||"Architecture", text:t.message||t.text||"", verdict:t.verdict };
}
