import React, { useState, useEffect, useRef } from "react";
import { Radio, Check, RotateCcw, CornerUpLeft, Hand, Send, Sparkles, Mic, ChevronDown, Users, Eye, X } from "lucide-react";
import { C, F, R, ROLE, roleColor, btn, chip, num } from "./theme.js";
import Avatar3D from "./avatar.jsx";
import { hasBackend, streamMeeting, adaptMeetingTurn } from "./api.js";
import { startLiveVoice } from "./realtime.js";

/* The society room — the dialogue surface. You sit at the table with the specialists as they
   argue a contested trial: the proposer defends, the Reviewer challenges with the robust score,
   the others react, the lead rules — and you can inject a turn with an intent, or take the verdict.
   Reads a study + a flagged trial's thread; the review evidence is the room's spine. */

const GLB = { Architecture:"architecture", Features:"features", Loss:"loss", Optimization:"optimization", Reviewer:"critic", You:"you" };
const SEATS = { Reviewer:{x:50,y:9}, Architecture:{x:20,y:26}, Optimization:{x:80,y:26}, Features:{x:15,y:58}, Loss:{x:85,y:58}, You:{x:50,y:83} };
const VIBES = { supportive:{e:"👍",l:"supportive"}, curious:{e:"🤔",l:"curious"}, skeptical:{e:"🤨",l:"skeptical"}, concerned:{e:"⚠️",l:"concerned"}, impressed:{e:"✨",l:"impressed"} };
const INTENTS = {
  probe:   {label:"PROBE",    desc:"press a claim — force a robustness re-check"},
  redirect:{label:"REDIRECT", desc:"send the society to a different surface"},
  extend:  {label:"EXTEND",   desc:"add a cross-surface angle to the idea"},
  pin:     {label:"PIN",      desc:"make this direction a priority to sample"},
};
const MODES = {
  "human-control":{l:"Human control", d:"every keep or redirect waits for your call"},
  "reactive":     {l:"Reactive",      d:"the society runs; you can step in — big keeps pause for you"},
  "autonomous":   {l:"Autonomous",    d:"the society runs free; you watch and read back"},
};
const ACK = {
  probe:   {role:"turn", agent:"Reviewer", text:"On it — re-running the robust split under a fresh atlas now."},
  redirect:{role:"turn", agent:"Loss", text:"Shifting focus — queuing a DEG-weighted objective on the current best."},
  extend:  {role:"turn", agent:"Features", text:"Adding the angle — motif features alongside the graph attention."},
  pin:     {role:"turn", agent:"Loss", text:"Pinned — this direction is now a priority parent for sampling."},
};

// normalize the thread into a stream: turns, system beats (hand-raise / approve / impromptu phase),
// and standalone backchannels folded into the preceding turn
function normalize(thread){
  const out=[];
  (thread||[]).forEach(t=>{
    if(t.sys){ out.push({ kind:"sys", sys:t.sys, agent:t.agent, intent:t.intent, text:t.text }); }
    else if(t.role){ out.push({ kind:"turn", role:t.role, agent:t.agent, text:t.text, verdict:t.verdict, phase:t.phase, intent:t.intent, bc:t.backchannels||[] }); }
    else if(t.backchannels && out.length){ const p=out[out.length-1]; p.bc=[...(p.bc||[]), ...t.backchannels]; }
  });
  return out;
}

const eyebrow = { font:`600 10px ${F.mono}`, letterSpacing:".12em", textTransform:"uppercase", color:C.faint };

function BackChannels({bc}){
  if(!bc||!bc.length) return null;
  return(<div style={{display:"flex",gap:5,marginTop:7,flexWrap:"wrap"}}>
    {bc.map((b,i)=>{const c=roleColor(b.agent);const v=VIBES[b.vibe]||VIBES.curious;return(
      <span key={i} title={`${b.agent} · ${v.l}`} style={{display:"inline-flex",gap:4,alignItems:"center",padding:"2px 7px 2px 5px",
        borderRadius:20,background:C.card,border:`1px solid ${c}44`,font:`500 10.5px ${F.sans}`,color:C.mut,animation:"acFade .3s ease-out"}}>
        <span style={{fontSize:11}}>{v.e}</span><span style={{color:c,fontWeight:600}}>{b.agent}</span><span style={{color:C.ghost}}>{v.l}</span></span>);})}
  </div>);
}

function Seat({p,role,on,sel,status,bc,hand,onClick,speakText}){
  const c=roleColor(role);const [ready,setReady]=useState(false);const S=76;
  return(<div onClick={onClick} style={{position:"absolute",left:`${p.x}%`,top:`${p.y}%`,transform:on?"translate(-50%,-50%) scale(1.05)":"translate(-50%,-50%)",
    display:"flex",flexDirection:"column",alignItems:"center",gap:3,cursor:"pointer",zIndex:on?3:1,transition:"transform .2s"}}>
    {bc&&<span style={{position:"absolute",top:-14,fontSize:16,zIndex:4,animation:"acFloat 1.4s ease-out"}}>{(VIBES[bc.vibe]||VIBES.curious).e}</span>}
    {hand&&<span style={{position:"absolute",top:-8,right:2,fontSize:15,zIndex:4,animation:"acPulse 1s infinite"}}>✋</span>}
    <div style={{width:S,height:S,borderRadius:S,overflow:"hidden",position:"relative",background:c+"12",
      border:`1.5px solid ${on?c:sel?c+"aa":c+"44"}`,boxShadow:on?`0 0 0 4px ${c}22`:sel?`0 0 0 3px ${c}18`:"none",transition:"box-shadow .2s"}}>
      {!ready&&<div style={{position:"absolute",inset:0,display:"grid",placeItems:"center",font:`600 24px ${F.mono}`,color:c}}>{role[0]}</div>}
      <Avatar3D surface={GLB[role]||"you"} speaking={on} speakText={on?speakText:null} onReady={()=>setReady(true)}/>
    </div>
    <div style={{font:`600 11px ${F.sans}`,color:C.ink,whiteSpace:"nowrap"}}>{role==="You"?"You · PI":role}</div>
    {on?<div style={{display:"flex",gap:2,alignItems:"flex-end",height:9}}>{[0,1,2].map(i=><span key={i} style={{width:2.5,background:c,borderRadius:2,height:"100%",animation:`acWave .7s ${i*0.13}s ease-in-out infinite`}}/>)}</div>
      :<div style={{font:`400 9.5px ${F.mono}`,color:C.ghost,whiteSpace:"nowrap"}}>{status}</div>}
  </div>);
}

function Stage({agents,speaking,speakingText,activeBC,raised,onSelect,sel}){
  const roles = [...(agents||[]).map(a=>a.role)];
  return(<div style={{position:"relative",height:286,background:`radial-gradient(120% 90% at 50% 42%, ${C.card}, ${C.surface})`,borderBottom:`1px solid ${C.line}`,overflow:"hidden"}}>
    <div style={{position:"absolute",left:"50%",top:"47%",width:"50%",height:"38%",transform:"translate(-50%,-50%)",borderRadius:"50%",border:`1px solid ${C.line}`,background:`${C.orange}07`}}/>
    <div style={{position:"absolute",left:14,top:11,...eyebrow,color:C.ghost}}>the room · live</div>
    {roles.map(role=>{const p=SEATS[role];if(!p)return null;const a=agents.find(x=>x.role===role);const on=speaking===role;
      const bcHere=(activeBC||[]).find(b=>b.agent===role);const hand=raised===role;
      return(<Seat key={role} p={p} role={role} on={on} sel={sel?.type==="agent"&&sel.role===role} speakText={speakingText}
        status={a&&a.live?(a.action||"live"):"idle"} bc={bcHere} hand={hand} onClick={()=>onSelect({type:"agent",role})}/>);})}
    <Seat p={SEATS.You} role="You" on={speaking==="You"} sel={sel?.type==="you"} speakText={speakingText} status="the director" onClick={()=>onSelect({type:"you"})}/>
  </div>);
}

function Entry({e,onSelect,sel}){
  if(e.kind==="sys"){
    const isPhase=e.sys==="phase-start"||e.sys==="phase-end";const intent=e.intent&&INTENTS[e.intent];
    if(isPhase) return(<div style={{display:"flex",alignItems:"center",gap:10,margin:"13px 4px 7px"}}>
      <span style={{flex:1,borderTop:`1.5px dashed ${C.orange}66`}}/><span style={{...eyebrow,color:C.orange}}>{e.sys==="phase-start"?`◇ impromptu · ${intent?intent.label:"phase"}`:"◇ phase closed"}</span><span style={{flex:1,borderTop:`1.5px dashed ${C.orange}66`}}/></div>);
    const Ic=e.sys==="handraise"?Hand:Check;
    return(<div style={{display:"flex",gap:8,alignItems:"center",justifyContent:"center",padding:"5px 0"}}><Ic size={13} color={e.sys==="handraise"?"#B5762A":C.keep}/>
      <span style={{font:`400 11.5px ${F.sans}`,color:C.mut}}><b style={{color:roleColor(e.agent),fontWeight:600}}>{e.agent}</b> {e.text}</span></div>);
  }
  if(e.kind==="sendback") return(<div style={{display:"flex",gap:8,alignItems:"center",justifyContent:"center",padding:"8px 0"}}><CornerUpLeft size={13} color={C.orange}/><span style={{font:`400 11.5px ${F.sans}`,color:C.mut}}>{e.text}</span></div>);
  const human=e.human, verdict=e.role==="lead"||e.verdict; const c=human?C.ink:roleColor(e.agent); const intent=e.intent&&INTENTS[e.intent];
  const isSel=sel?.type==="turn"&&sel.e===e;
  return(<div onClick={()=>onSelect&&onSelect({type:"turn",e})} style={{display:"flex",gap:11,padding:"10px 6px",flexDirection:human?"row-reverse":"row",animation:"acFade .32s ease-out",cursor:"pointer",borderRadius:8,background:isSel?"#F3EADF":"transparent"}}>
    <div style={{width:28,height:28,borderRadius:28,flexShrink:0,display:"grid",placeItems:"center",background:c+"1a",border:`1px solid ${c}55`,font:`600 11px ${F.mono}`,color:c,boxShadow:verdict?`0 0 0 3px ${c}22`:"none"}}>{human?"Y":e.agent[0]}</div>
    <div style={{maxWidth:"84%"}}>
      <div style={{display:"flex",gap:7,alignItems:"center",marginBottom:3,flexDirection:human?"row-reverse":"row"}}>
        <span style={{font:`600 12px ${F.sans}`,color:c}}>{human?"You":e.agent}</span>
        {human&&<span style={{font:`600 9px ${F.mono}`,letterSpacing:".08em",color:"#FDFBF7",background:C.ink,padding:"2px 5px",borderRadius:4}}>PI</span>}
        {e.proactive&&<span style={{font:`600 9px ${F.mono}`,color:"#B5762A",border:`1px solid #B5762A55`,padding:"1px 5px",borderRadius:4}}>SPOKE UP</span>}
        {intent&&<span style={{font:`600 9px ${F.mono}`,color:C.orange,border:`1px dashed ${C.orange}`,padding:"1px 5px",borderRadius:4}}>{intent.label}</span>}
      </div>
      <div style={{font:`400 14px/1.55 ${F.serif}`,color:C.ink,background:human?"#F3EADF":e.phase?"#FBEEE6":"transparent",
        border:e.phase?`1px solid ${C.orange}33`:human?`1px solid ${C.line}`:"none",
        borderLeft:verdict?`3px solid ${C.orange}`:e.phase?`3px solid ${C.orange}`:human?`1px solid ${C.line}`:"none",
        borderRadius:human||e.phase?10:0,padding:human||verdict||e.phase?"9px 12px":"0",textAlign:human?"right":"left"}}>
        {verdict&&e.verdict&&<b style={{color:C.orange,fontFamily:F.mono,fontSize:12,letterSpacing:".05em"}}>{String(e.verdict).toUpperCase().replace("-"," ")} </b>}
        {e.text.replace(/^SEND-BACK — /,"")}</div>
      {!human&&<BackChannels bc={e.bc}/>}
    </div></div>);
}

function ApprovalCard({trial,onConsider,onDismiss}){
  const [intent,setIntent]=useState("probe");
  return(<div style={{position:"fixed",left:24,bottom:24,width:344,zIndex:40,background:C.card,border:`1px solid ${C.orange}66`,borderRadius:R.lg,boxShadow:"0 16px 40px rgba(43,35,32,.18)",animation:"acFade .3s ease-out"}}>
    <div style={{padding:"12px 14px 10px"}}>
      <div style={{display:"flex",gap:7,alignItems:"center",marginBottom:8}}><Sparkles size={14} color={C.orange}/><span style={{font:`600 12px ${F.sans}`,color:C.ink,flex:1}}>Promote #{trial.id} to the archive?</span><span style={{font:`600 9px ${F.mono}`,color:C.orange}}>NEEDS YOU</span></div>
      <div style={{font:`400 12.5px ${F.mono}`,color:C.body,marginBottom:8}}>primary <b style={{color:C.orange}}>{trial.score.toFixed(2)}</b> · robust <b style={{color:"#a03a3a"}}>{trial.robust!=null?trial.robust.toFixed(2):"—"}</b>{trial.robust!=null?` — ${(trial.score-trial.robust).toFixed(2)} gap`:""}</div>
      <div style={{display:"flex",gap:6,alignItems:"center"}}><span style={{font:`400 10.5px ${F.sans}`,color:C.mut}}>send back as</span>
        <select value={intent} onChange={e=>setIntent(e.target.value)} style={{font:`500 11px ${F.sans}`,padding:"3px 6px",borderRadius:6,border:`1px solid ${C.line}`,background:C.paper,color:C.ink}}>
          {Object.entries(INTENTS).map(([k,v])=><option key={k} value={k}>{v.label}</option>)}</select></div>
    </div>
    <div style={{display:"flex",gap:7,padding:"9px 14px",borderTop:`1px solid ${C.line}`,justifyContent:"flex-end"}}>
      <button onClick={()=>onDismiss(intent)} style={{...btn(false),padding:"5px 11px"}}><CornerUpLeft size={13}/> Send back</button>
      <button onClick={onConsider} style={{...btn(true),padding:"5px 11px"}}><Check size={13}/> Promote</button>
    </div></div>);
}

function Composer({onSend,disabled}){
  const [text,setText]=useState("");const [intent,setIntent]=useState("probe");const [open,setOpen]=useState(false);const iv=INTENTS[intent];
  const send=()=>{if(text.trim()){onSend(text.trim(),intent);setText("");}};
  return(<div style={{borderTop:`1px solid ${C.line}`,padding:"11px 16px",background:C.card}}>
    <div style={{display:"flex",gap:9,alignItems:"flex-start"}}>
      <div style={{width:28,height:28,borderRadius:28,flexShrink:0,display:"grid",placeItems:"center",background:C.ink+"1a",border:`1px solid ${C.ink}55`,font:`600 11px ${F.mono}`,color:C.ink}}>Y</div>
      <div style={{flex:1}}>
        <div style={{position:"relative",marginBottom:7}}>
          <button onClick={()=>setOpen(!open)} style={{display:"inline-flex",gap:6,alignItems:"center",font:`600 11px ${F.mono}`,color:C.orange,border:`1px dashed ${C.orange}`,background:"#FBEEE6",borderRadius:6,padding:"4px 9px",cursor:"pointer"}}>
            {iv.label} <span style={{color:C.mut,fontWeight:400,fontFamily:F.sans}}>· {iv.desc}</span><ChevronDown size={12}/></button>
          {open&&<div style={{position:"absolute",bottom:"calc(100% + 6px)",left:0,width:330,background:C.card,border:`1px solid ${C.line}`,borderRadius:R.lg,boxShadow:"0 12px 30px rgba(43,35,32,.12)",zIndex:5,overflow:"hidden"}}>
            {Object.entries(INTENTS).map(([k,v])=>(<div key={k} onClick={()=>{setIntent(k);setOpen(false);}} style={{padding:"9px 12px",cursor:"pointer",borderBottom:`1px solid ${C.line}`,background:k===intent?"#F3EADF":"transparent"}}>
              <span style={{font:`600 11px ${F.mono}`,color:C.orange}}>{v.label}</span><span style={{font:`400 12px ${F.sans}`,color:C.mut,marginLeft:8}}>{v.desc}</span></div>))}</div>}
        </div>
        <div style={{display:"flex",gap:8}}>
          <input value={text} onChange={e=>setText(e.target.value)} disabled={disabled} onKeyDown={e=>e.key==="Enter"&&send()}
            placeholder={disabled?"take the verdict first…":`${iv.label.toLowerCase()} — e.g. "is 0.91 an artifact of the graph?"`}
            style={{flex:1,padding:"9px 12px",border:`1px solid ${C.line}`,borderRadius:R.md,font:`13px ${F.sans}`,background:disabled?"#F3EADF":C.paper,color:C.ink}}/>
          <button onClick={send} disabled={disabled} style={{...btn(true),opacity:disabled?.5:1}}><Send size={14}/> Inject</button>
        </div>
      </div>
    </div></div>);
}

function Inspector({sel,study,trial,onReply,mode}){
  let body;
  const box={width:322,borderLeft:`1px solid ${C.line}`,background:C.card,padding:16,overflowY:"auto"};
  if(sel?.type==="agent"){
    const a=study.agents.find(x=>x.role===sel.role)||{};const c=roleColor(sel.role);const meta=ROLE[sel.role]||{};
    body=(<>
      <div style={{display:"flex",gap:10,alignItems:"center",marginBottom:12}}><div style={{width:34,height:34,borderRadius:34,display:"grid",placeItems:"center",background:c+"1a",border:`1px solid ${c}66`,font:`600 15px ${F.mono}`,color:c}}>{sel.role[0]}</div>
        <div><div style={{font:`600 14px ${F.sans}`,color:c}}>{sel.role}</div><div style={{font:`400 11px ${F.sans}`,color:C.mut}}>owns {meta.focus}</div></div></div>
      <Row k="engine" v={a.model}/><Row k="status" v={a.live?(a.action||"live"):"idle"}/><Row k="contribution" v={`+${(a.contrib||0).toFixed(2)} to ${study.metric}`}/>
      <div style={{...eyebrow,margin:"14px 0 7px"}}>steer</div>
      <div style={{display:"flex",gap:7}}><button style={{...btn(false),flex:1,justifyContent:"center"}}>Pin as parent</button><button style={{...btn(false),flex:1,justifyContent:"center"}}>Mute a cycle</button></div>
    </>);
  } else if(sel?.type==="you"){
    body=(<><div style={{font:`600 14px ${F.sans}`,marginBottom:8}}>You · the PI</div>
      <div style={{font:`400 13px/1.6 ${F.serif}`,color:C.ink}}>You're a real seat at the table. Say something with an intent — probe a claim, redirect the society, extend an idea, or pin a direction — and the specialists pick it up live. The verdict on this trial is yours.</div></>);
  } else if(sel?.type==="turn"){
    const e=sel.e;
    body=(<><div style={{display:"flex",gap:10,alignItems:"center",marginBottom:10}}><div style={{width:30,height:30,borderRadius:30,display:"grid",placeItems:"center",background:roleColor(e.human?"You":e.agent)+"1a",border:`1px solid ${roleColor(e.human?"You":e.agent)}55`,font:`600 12px ${F.mono}`,color:roleColor(e.human?"You":e.agent)}}>{e.human?"Y":e.agent[0]}</div>
      <div><div style={{font:`600 13px ${F.sans}`}}>{e.human?"You":e.agent}</div><div style={{font:`400 11px ${F.sans}`,color:C.mut}}>{e.role==="lead"?"lead verdict":e.role==="critic"?"the challenge":e.role==="proposer"?"the proposal":"a turn"}</div></div></div>
      <div style={{font:`400 14px/1.6 ${F.serif}`,color:C.ink,marginBottom:12}}>{e.text}</div>
      {e.bc&&e.bc.length>0&&<><div style={eyebrow}>the room reacted</div><BackChannels bc={e.bc}/></>}
      <button onClick={()=>onReply&&onReply(e.human?"You":e.agent)} style={{...btn(false),width:"100%",justifyContent:"center",marginTop:14}}><CornerUpLeft size={13}/> Reply in the composer</button></>);
  } else {
    body=(<><div style={{...eyebrow,marginBottom:8}}>on the table</div>
      <div style={{font:`600 14px ${F.sans}`,marginBottom:6}}>trial #{trial.id}</div><div style={{font:`400 13px ${F.serif}`,color:C.ink,marginBottom:10}}>{trial.hyp}</div>
      <div style={{display:"flex",gap:16,marginBottom:12}}><div><div style={eyebrow}>primary</div><span style={{font:`600 26px ${F.mono}`,color:C.orange}}>{trial.score.toFixed(2)}</span></div><div><div style={eyebrow}>robust</div><span style={{font:`600 26px ${F.mono}`,color:"#a03a3a"}}>{trial.robust!=null?trial.robust.toFixed(2):"—"}</span></div></div>
      {trial.robust!=null&&<div style={{display:"inline-flex",gap:6,alignItems:"center",font:`500 11px ${F.sans}`,color:"#B5762A",background:"#F3EADF",borderRadius:20,padding:"5px 11px",marginBottom:10}}><Sparkles size={12}/> {(trial.score-trial.robust).toFixed(2)} primary–robust gap — the overfit tell</div>}
      <div style={eyebrow}>the diff</div>
      <pre style={{background:C.sink,color:"#F3EADF",borderRadius:R.md,padding:11,font:`11.5px ${F.mono}`,whiteSpace:"pre-wrap",margin:"6px 0 0"}}>{trial.diff}</pre></>);
  }
  return(<div style={box}><div style={{...eyebrow,marginBottom:14,display:"flex",gap:6,alignItems:"center"}}><Eye size={12}/> inspector</div>{body}</div>);
}
const Row=({k,v})=>(<div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"7px 0",borderBottom:`1px solid ${C.line}`}}><span style={{font:`400 11.5px ${F.sans}`,color:C.mut}}>{k}</span><span style={{font:`500 12px ${F.sans}`,color:C.ink}}>{v}</span></div>);

export default function Room({study,trial,onClose,onResolve,liveSid}){
  const turns = React.useMemo(()=>normalize(trial.thread),[trial]);
  const [mode,setMode]=useState("reactive");
  const [live,setLive]=useState(false);
  const [voiceStatus,setVoiceStatus]=useState("");
  const [voiceTranscript,setVoiceTranscript]=useState("");
  const [feed,setFeed]=useState([]);
  const [idx,setIdx]=useState(0);
  const [pending,setPending]=useState(false);
  const [sel,setSel]=useState(null);
  const [liveMeeting,setLiveMeeting]=useState(false);
  const scrollRef=useRef(null);
  const voiceRef=useRef(null);

  // live-voice toggle → Qwen omni-realtime (secondary path; text meeting stays primary)
  useEffect(()=>{
    let closed=false;
    (async()=>{
      if(!live){ voiceRef.current?.close(); voiceRef.current=null; setVoiceStatus(""); return; }
      if(!hasBackend()||!liveSid){ setVoiceStatus("needs VITE_API"); return; }
      try{
        voiceRef.current = await startLiveVoice({
          trial:{...trial, baseline:study.baseline}, studyId:liveSid,
          onStatus:s=>!closed&&setVoiceStatus(s),
          onTranscript:d=>!closed&&setVoiceTranscript(t=>(t+d).slice(-400)),
          onTool:({name})=>!closed&&setFeed(f=>[...f,{kind:"sys",sys:"tool",agent:"Reviewer",text:`tool · ${name}`}]),
        });
      }catch(e){ if(!closed) setVoiceStatus(`failed: ${e.message||e}`); }
    })();
    return ()=>{ closed=true; voiceRef.current?.close(); voiceRef.current=null; };
  },[live]);

  // real backend: stream /meeting/<program_id> SSE into the feed
  useEffect(()=>{
    if(!hasBackend()||!liveSid||!trial?.id) return;
    setLiveMeeting(true);
    setFeed(f=>[...f,{kind:"sys",sys:"phase-start",text:"live meeting · Qwen"}]);
    const stop = streamMeeting(liveSid, trial.id, (raw)=>{
      const t = adaptMeetingTurn(raw);
      setFeed(f=>[...f,{kind:"turn",agent:t.agent,role:t.role,text:t.text,verdict:t.verdict,proactive:t.role==="critic"}]);
      if(t.role==="lead" && mode!=="autonomous") setPending(true);
    });
    return ()=>stop();
  },[liveSid, trial?.id]);

  useEffect(()=>{
    if(liveMeeting) return;                       // backend stream owns the feed
    if(pending) return; if(idx>=turns.length) return;
    const turn=turns[idx];
    const t=setTimeout(()=>{
      if(turn.kind==="sys"){ setFeed(f=>[...f,turn]); }
      else {
        setFeed(f=>[...f,{kind:"turn",agent:turn.agent,role:turn.role,text:turn.text,verdict:turn.verdict,phase:turn.phase,intent:turn.intent,proactive:turn.role==="critic",bc:turn.bc}]);
        if(turn.role==="lead" && mode!=="autonomous") setPending(true);   // the lead's verdict is the decision gate
      }
      setIdx(i=>i+1);
    }, turn.kind==="sys"?950:1500);
    return ()=>clearTimeout(t);
  },[idx,pending,mode,turns,liveMeeting]);
  useEffect(()=>{ if(scrollRef.current) scrollRef.current.scrollTop=scrollRef.current.scrollHeight; },[feed,pending]);

  const inject=(text,intent)=>{ setFeed(f=>[...f,{kind:"turn",human:true,intent,text}]); const a=ACK[intent]; if(a) setTimeout(()=>setFeed(f=>[...f,{kind:"turn",agent:a.agent,role:"turn",text:a.text}]),1300); };
  const promote=()=>{ onResolve&&onResolve("promote"); };
  const sendBack=(intent)=>{ setFeed(f=>[...f,{kind:"sendback",text:`You sent #${trial.id} back${intent?" as "+INTENTS[intent].label:""} — it can't move the frontier until it survives.`}]); setPending(false); onResolve&&onResolve("reject"); };

  const last=feed.length?feed[feed.length-1]:null;
  const speaking=last&&last.kind==="turn"?(last.human?"You":last.agent):null;
  const speakingText=last&&last.kind==="turn"?last.text:null;
  const activeBC=last&&last.kind==="turn"?last.bc:null;
  const raised=last&&last.kind==="sys"&&last.sys==="handraise"?last.agent:null;

  return(<div style={{position:"fixed",inset:0,background:"rgba(43,35,32,.28)",zIndex:60,display:"flex",justifyContent:"center",alignItems:"flex-start",padding:"3vh 3vw"}} onClick={onClose}>
    <div onClick={e=>e.stopPropagation()} style={{width:"100%",maxWidth:1120,height:"94vh",background:C.card,border:`1px solid ${C.line}`,borderRadius:R.xl,overflow:"hidden",display:"flex",boxShadow:"0 30px 80px rgba(43,35,32,.3)"}}>
      <div style={{flex:1,display:"flex",flexDirection:"column",minWidth:0}}>
        <div style={{padding:"11px 16px",borderBottom:`1px solid ${C.line}`,display:"flex",gap:12,alignItems:"center"}}>
          <div style={{flex:1,minWidth:0}}><div style={{font:`500 13px ${F.sans}`,color:C.ink}}>The society is contesting #{trial.id} · {trial.hyp}</div><div style={{font:`400 11.5px ${F.sans}`,color:C.mut,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{MODES[mode].d}</div></div>
          <div style={{display:"flex",background:"#F3EADF",borderRadius:R.md,padding:2}}>
            {Object.entries(MODES).map(([k,v])=>(<button key={k} onClick={()=>{setMode(k);if(k==="autonomous")setPending(false);}} style={{font:`500 11px ${F.sans}`,padding:"5px 10px",borderRadius:6,cursor:"pointer",border:"none",background:mode===k?C.card:"transparent",color:mode===k?C.ink:C.mut,boxShadow:mode===k?"0 1px 3px rgba(43,35,32,.08)":"none"}}>{v.l}</button>))}
          </div>
          <button onClick={()=>setLive(!live)} style={chip(live)}><Radio size={12}/> live voice</button>
          <button onClick={onClose} style={{...chip(false),padding:"5px 7px"}}><X size={14}/></button>
        </div>
        <Stage agents={study.agents} speaking={speaking} speakingText={speakingText} activeBC={activeBC} raised={raised} onSelect={setSel} sel={sel}/>
        <div onClick={()=>setSel(null)} style={{padding:"8px 16px",background:sel?"#F3EADF":"#F3EADF",borderBottom:`1px solid ${C.line}`,display:"flex",gap:16,alignItems:"center",font:`500 12px ${F.mono}`,cursor:"pointer",flexWrap:"wrap"}}>
          <span style={{color:C.mut,fontFamily:F.sans,fontWeight:600}}>on the table</span>
          <span>primary <b style={{color:C.orange}}>{trial.score.toFixed(2)}</b></span><span>robust <b style={{color:"#a03a3a"}}>{trial.robust!=null?trial.robust.toFixed(2):"—"}</b></span><span style={{color:C.mut}}>baseline {study.baseline.toFixed(2)}</span>
          {trial.robust!=null&&<span style={{color:"#B5762A",display:"flex",gap:4,alignItems:"center"}}><Sparkles size={12}/> {(trial.score-trial.robust).toFixed(2)} gap</span>}
        </div>
        {live&&<div style={{padding:"13px",textAlign:"center",borderBottom:`1px solid ${C.line}`,background:C.card}}>
          <div style={{width:54,height:54,borderRadius:60,margin:"0 auto 6px",background:"radial-gradient(circle at 40% 35%,#f0d9c9,#a03a3a)",boxShadow:`0 0 0 5px ${C.orange}1f`,animation:"acPulse 1.8s ease-in-out infinite"}}/>
          <div style={{font:`500 12px ${F.sans}`,color:C.ink}}>Reviewer · voice</div>
          <div style={{font:`400 11px ${F.sans}`,color:C.mut,display:"inline-flex",gap:5,alignItems:"center",marginTop:2}}><Mic size={11}/> {voiceStatus||"starting…"} · qwen3-omni-realtime</div>
          {voiceTranscript&&<div style={{font:`400 12px ${F.serif}`,color:C.ink,marginTop:8,maxWidth:420,marginLeft:"auto",marginRight:"auto"}}>{voiceTranscript}</div>}
        </div>}
        <div ref={scrollRef} style={{flex:1,overflowY:"auto",padding:"6px 14px",minHeight:80}}>
          {feed.map((e,i)=><Entry key={i} e={e} onSelect={setSel} sel={sel}/>)}
          {idx<turns.length && !pending && <div style={{display:"flex",gap:6,alignItems:"center",padding:"8px 4px",color:C.ghost}}><span style={{width:5,height:5,borderRadius:5,background:C.orange,animation:"acPulse 1s infinite"}}/><span style={{font:`400 11px ${F.sans}`}}>the society is arguing…</span></div>}
          {pending && <div style={{textAlign:"center",padding:"8px",font:`500 11.5px ${F.sans}`,color:C.orange}}>the verdict is yours — promote, or send it back</div>}
        </div>
        <Composer onSend={inject} disabled={false}/>
      </div>
      <Inspector sel={sel} study={study} trial={trial} mode={mode} onReply={()=>{}}/>
    </div>
    {pending && mode!=="autonomous" && <ApprovalCard trial={trial} onConsider={promote} onDismiss={sendBack}/>}
  </div>);
}
