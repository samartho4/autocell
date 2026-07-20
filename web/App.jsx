import React, { useState, useEffect, useMemo, useRef } from "react";
import { Search, Plus, FlaskConical, Users, Archive as ArchiveIcon, Play, Pause, Flag,
         ArrowUpRight, ArrowDownRight, ChevronRight, Check, X, CornerUpLeft,
         Sparkles, GitBranch, LogOut, Upload, Columns2 } from "lucide-react";
import { C, F, R, ROLE, roleColor, MODELS, MODEL_META, MODEL_TAG_COLOR, btn, chip, card, eyebrow, CSS, money } from "./theme.js";
import { seed, frontierVals, soloVals, gain, tick, cycleModel, ENGINE_DEFAULT } from "./data.js";
import Room from "./Room.jsx";
import { hasBackend, startStudy, importStudy, getStudy, getLedger, adaptStudy, runRobust } from "./api.js";

/* autocell — the console. A society of agents evolving a scored model in parallel, made
   legible, steerable, trustable. The Study is the heart; when a trial is contested you sit
   in the room. Built on the shared design system + data model; a live sim keeps it alive. */

const Logo = ({size=20})=>(<svg width={size} height={size} viewBox="0 0 22 22"><rect x="2.5" y="2.5" width="7" height="7" rx="1.4" fill={C.ink}/><rect x="12.5" y="2.5" width="7" height="7" rx="1.4" fill={C.ghost}/><rect x="2.5" y="12.5" width="7" height="7" rx="1.4" fill={C.ghost}/><rect x="12.5" y="12.5" width="7" height="7" rx="1.4" fill={C.orange}/></svg>);
const dirArrow = (dir)=> dir==="maximize" ? "▲" : "▼";
const gd = (v)=> (v>0?"+":"")+v.toFixed(2);

// ---------------- the one figure ----------------
function StepChart({st, height=300, xmode="evals"}){
  const W=760, H=height, padL=42, padR=52, padT=18, padB=34;
  const TIME = xmode==="time"; const workers = st.workers||4;
  const disc = [...(st.disc||[])].sort((a,b)=>a.exp-b.exp);
  const attempts = st.attempts||[];
  const maxExp = Math.max(st.expCount, ...attempts.map(a=>a.exp), 1);
  const solo = soloVals(st, 12);
  const flag = attempts.find(a=>a.state==="flagged");
  const xSoc = e=> TIME ? e/workers : e;          // society reaches an experiment sooner in wall-clock
  const xMax = maxExp;                            // solo's timeline (min) / experiment count
  const ys = [...disc.map(d=>d.best), ...solo, ...attempts.map(a=>a.score), st.baseline, st.best];
  let yMin=Math.min(...ys), yMax=Math.max(...ys); const p=(yMax-yMin)*0.12||0.05; yMin-=p; yMax+=p;
  const X = xv=> padL + (xv/xMax)*(W-padL-padR);
  const Y = v=> padT + (1-(v-yMin)/(yMax-yMin))*(H-padT-padB);
  // society frontier step
  const fpts=[[xSoc(0),st.baseline]]; let prev=st.baseline;
  disc.forEach(d=>{ fpts.push([xSoc(d.exp),prev]); fpts.push([xSoc(d.exp),d.best]); prev=d.best; });
  fpts.push([xSoc(maxExp),st.best]); if(TIME) fpts.push([xMax,st.best]);   // holds its best while solo crawls on
  const frontier = fpts.map(pt=>X(pt[0]).toFixed(1)+","+Y(pt[1]).toFixed(1)).join(" ");
  const spts=solo.map((v,i)=>[(i/(solo.length-1))*xMax, v]);
  const soloLine = spts.map(pt=>X(pt[0]).toFixed(1)+","+Y(pt[1]).toFixed(1)).join(" ");
  const gapArea = fpts.map(pt=>X(pt[0]).toFixed(1)+","+Y(pt[1]).toFixed(1)).join(" ")+" "+[...spts].reverse().map(pt=>X(pt[0]).toFixed(1)+","+Y(pt[1]).toFixed(1)).join(" ");
  // cost line (gold, rises with each kept discovery)
  const cLow=H-padB-6, cHigh=padT+(H-padT-padB)*0.44;
  const costLine=[[X(xSoc(0)),cLow]].concat(disc.map((d,i)=>[X(xSoc(d.exp)), cLow-((i+1)/disc.length)*(cLow-cHigh)])).map(pt=>pt[0].toFixed(1)+","+pt[1].toFixed(1)).join(" ");
  const bestPt = disc.length? disc[disc.length-1] : {exp:maxExp,best:st.best};
  const li=Math.max(1,Math.floor(disc.length*0.62)); const lead=disc[li]||{exp:maxExp,best:st.best};
  const lx=X(xSoc(lead.exp)); const lyf=Y(lead.best); const lys=Y(solo[Math.min(solo.length-1,Math.floor(solo.length*0.62))]||st.soloBest);
  return(<svg viewBox={`0 0 ${W} ${H}`} style={{width:"100%",height:"auto",display:"block"}}>
    {[0,0.25,0.5,0.75,1].map((t,i)=>{const v=yMin+(yMax-yMin)*t;const y=Y(v);return(<g key={i}><line x1={padL} y1={y} x2={W-padR} y2={y} stroke={C.line} strokeWidth="1"/><text x={padL-6} y={y+3} textAnchor="end" fontFamily={F.mono} fontSize="9" fill={C.faint}>{v.toFixed(2)}</text></g>);})}
    <polygon points={gapArea} fill={C.orange} opacity="0.08"/>
    <g><line x1={lx} y1={lyf} x2={lx} y2={lys} stroke={C.orange} strokeWidth="1" strokeDasharray="2 2" opacity="0.55"/><text x={lx+6} y={(lyf+lys)/2+3} fontFamily={F.mono} fontSize="9.5" fill={C.orange}>{`society's lead ${dirArrow(st.dir)} ${gd(gain(st))}`}</text></g>
    {attempts.filter(a=>a.state!=="flagged").map((a,i)=>(<circle key={i} cx={X(xSoc(a.exp))} cy={Y(a.score)} r="3" fill={roleColor(a.agent)} opacity={a.state==="kept"?0.5:0.26}/>))}
    <polyline points={costLine} fill="none" stroke={C.gold} strokeWidth="1.5" strokeDasharray="4 3" opacity="0.85"/>
    <polyline points={soloLine} fill="none" stroke={C.revert} strokeWidth="2" strokeDasharray="5 4" strokeLinejoin="round"/>
    <polyline points={frontier} fill="none" stroke={C.orange} strokeWidth="2.6" strokeLinejoin="round"/>
    <circle cx={X(xSoc(bestPt.exp))} cy={Y(bestPt.best)} r="4.5" fill={C.orange}/>
    {flag&&<g><circle cx={X(xSoc(flag.exp))} cy={Y(flag.score)} r="5" fill="none" stroke={C.orange} strokeWidth="1.6"/><circle cx={X(xSoc(flag.exp))} cy={Y(flag.score)} r="2.5" fill={C.orange}/><text x={X(xSoc(flag.exp))+8} y={Y(flag.score)+3} fontFamily={F.mono} fontSize="9.5" fill={C.orange}>flagged</text></g>}
    {disc.filter((d,i)=>d.label&&(i===2||i===disc.length-1)).map((d,i)=>(<text key={i} x={X(xSoc(d.exp))} y={Y(d.best)-9} textAnchor="middle" fontFamily={F.mono} fontSize="9" fill={C.mut}>{d.label}</text>))}
    <text x={W-padR} y={H-5} textAnchor="end" fontFamily={F.mono} fontSize="9" fill={C.faint}>{TIME?"wall-clock (min) →":"experiments →"}</text>
    <g transform={`translate(${padL},${H-5})`} fontFamily={F.mono} fontSize="9.5" fill={C.mut}>
      <line x1="0" y1="-3" x2="18" y2="-3" stroke={C.orange} strokeWidth="2.6"/><text x="22" y="0">society</text>
      <line x1="76" y1="-3" x2="94" y2="-3" stroke={C.revert} strokeWidth="2" strokeDasharray="5 4"/><text x="98" y="0">lone agent</text>
      <line x1="166" y1="-3" x2="184" y2="-3" stroke={C.gold} strokeWidth="1.5" strokeDasharray="4 3"/><text x="188" y="0">cost</text>
    </g>
  </svg>);
}

// the lineage — how kept discoveries built on each other (05a · "the story")
function Lineage({st}){
  const kept=(st.ledger||[]).filter(r=>r.state==="kept").sort((a,b)=>a.id-b.id);
  const nodes=[{id:0,agent:"base",score:st.baseline,hyp:"baseline",builtOn:null},...kept.map(r=>({id:r.id,agent:r.agent,score:r.score,hyp:r.hyp,builtOn:r.builtOn}))];
  const byId=Object.fromEntries(nodes.map(n=>[n.id,n]));
  const depth=(n)=>{let d=0,c=n,g=0;while(c&&c.builtOn!=null&&byId[c.builtOn]&&g<20){d++;c=byId[c.builtOn];g++;}return d;};
  nodes.forEach(n=>n.gen=depth(n)); const maxGen=Math.max(1,...nodes.map(n=>n.gen));
  const byGen={}; nodes.forEach(n=>(byGen[n.gen]=byGen[n.gen]||[]).push(n));
  const W=760,H=250,padL=34,padR=120,padT=22,padB=18;
  const X=g=> padL + (g/maxGen)*(W-padL-padR);
  Object.values(byGen).forEach(list=>list.forEach((n,i)=>{ n._x=X(n.gen); n._y= padT + (list.length===1?0.5:i/(list.length-1))*(H-padT-padB); }));
  const rad=(s)=>{const isMax=st.dir==="maximize";const t=isMax?(s-st.baseline):(st.baseline-s);return 4+Math.max(0,Math.min(9,t*40));};
  const best=nodes.reduce((a,b)=>((st.dir==="maximize"? b.score>a.score:b.score<a.score)?b:a),nodes[0]);
  return(<svg viewBox={`0 0 ${W} ${H}`} style={{width:"100%",height:"auto",display:"block"}}>
    {nodes.filter(n=>n.builtOn!=null&&byId[n.builtOn]).map((n,i)=>{const p=byId[n.builtOn];return(<path key={i} d={`M ${p._x} ${p._y} C ${(p._x+n._x)/2} ${p._y}, ${(p._x+n._x)/2} ${n._y}, ${n._x} ${n._y}`} fill="none" stroke={C.line2} strokeWidth="1.4"/>);})}
    {nodes.map((n,i)=>(<g key={i}><circle cx={n._x} cy={n._y} r={rad(n.score)} fill={n.id===0?C.mut:roleColor(n.agent)} opacity={n.id===best.id?1:0.85} stroke={n.id===best.id?C.orange:"none"} strokeWidth={n.id===best.id?2:0}/>
      <text x={n._x} y={n._y-rad(n.score)-4} textAnchor="middle" fontFamily={F.mono} fontSize="8.5" fill={C.faint}>{n.id===0?"base":"#"+n.id}</text></g>))}
    {/* the winning lineage note */}
    <text x={best._x+rad(best.score)+8} y={best._y+3} fontFamily={F.mono} fontSize="10" fill={C.orange}>best · {st.metric} {best.score.toFixed(2)}</text>
    <text x={padL} y={H-4} fontFamily={F.mono} fontSize="9" fill={C.faint}>each node is a kept trial · edges show what it built on · branches are parallel exploration</text>
  </svg>);
}

function HeroFigure({st, small}){
  const pts=useMemo(()=>Array.from({length:small?60:110},()=>{const x=Math.random();return{x,y:x*0.84+(Math.random()-.5)*0.2};}),[small,st.id]);
  return(<svg viewBox="0 0 420 190" style={{width:"100%",height:"auto",display:"block"}}>
    <line x1="38" y1="162" x2="404" y2="162" stroke={C.line}/><line x1="38" y1="14" x2="38" y2="162" stroke={C.line}/>
    <line x1="38" y1="162" x2="404" y2="18" stroke={C.ghost} strokeDasharray="4 3"/>
    <text x="402" y="176" textAnchor="end" fontFamily={F.mono} fontSize="8.5" fill={C.faint}>measured →</text>
    <text x="20" y="24" fontFamily={F.mono} fontSize="8.5" fill={C.faint} transform="rotate(-90 20 24)">predicted</text>
    {pts.map((p,i)=>(<circle key={i} cx={38+p.x*360} cy={162-Math.max(0,Math.min(1,p.y))*146} r="2.6" fill={roleColor("Architecture")} opacity="0.62"/>))}
    <text x="398" y="150" textAnchor="end" fontFamily={F.mono} fontSize="11" fill={C.orange}>{st.metric} {st.best.toFixed(2)}</text>
  </svg>);
}

function Spark({st}){
  const fv=frontierVals(st), sv=soloVals(st, fv.length); const w=92,h=38;
  const isMax=st.dir==="maximize"; const all=[...fv,...sv]; let mn=Math.min(...all),mx=Math.max(...all); const pd=(mx-mn)*0.1||0.02;mn-=pd;mx+=pd;
  const pts=(arr)=>arr.map((v,i)=>`${(i/(arr.length-1)*w).toFixed(1)},${(h-(v-mn)/(mx-mn)*h).toFixed(1)}`).join(" ");
  return(<svg viewBox={`0 0 ${w} ${h}`} style={{width:w,height:h}}><polyline points={pts(sv)} fill="none" stroke={C.revert} strokeWidth="1.3" strokeDasharray="3 3"/><polyline points={pts(fv)} fill="none" stroke={C.orange} strokeWidth="1.8"/></svg>);
}

// ---------------- sidebar + shell ----------------
function Sidebar({S, up, counts}){
  const nav=[["home","Studies",FlaskConical,counts.review||null],["agents","Agents",Users,null],["archive","Archive",ArchiveIcon,null]];
  const recent=Object.values(S.studies).slice(0,3);
  return(<div style={{width:214,flex:"none",background:C.surface,borderRight:`1px solid ${C.line}`,display:"flex",flexDirection:"column",padding:"16px 13px 14px"}}>
    <div onClick={()=>up({view:"home"})} style={{display:"flex",alignItems:"center",gap:10,cursor:"pointer",padding:"2px 6px 14px"}}><Logo/><span style={{font:`500 18px ${F.serif}`,letterSpacing:"-.01em"}}>autocell</span></div>
    <div onClick={()=>up({view:"setup"})} style={{display:"flex",alignItems:"center",justifyContent:"center",gap:7,padding:10,borderRadius:R.md,cursor:"pointer",background:C.orange,color:"#FDFBF7",fontWeight:600,fontSize:13,boxShadow:"0 1px 2px rgba(150,75,30,.28)",marginBottom:10}}><Plus size={15}/> New study</div>
    {nav.map(([v,label,Ic,badge])=>{const on=S.view===v||(v==="home"&&S.view==="study");return(
      <div key={v} onClick={()=>up({view:v})} style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"8px 10px",borderRadius:R.sm,cursor:"pointer",background:on?"#E7DECB":"transparent",marginBottom:2}}>
        <div style={{display:"flex",alignItems:"center",gap:10}}><Ic size={15} color={on?C.ink:C.mut}/><span style={{font:`${on?600:500} 13.5px ${F.sans}`,color:on?C.ink:C.body}}>{label}</span></div>
        {badge?<span style={{font:`600 10px ${F.mono}`,color:"#FDFBF7",background:C.orange,borderRadius:20,padding:"1px 6px"}}>{badge}</span>:null}
      </div>);})}
    <div style={{...eyebrow,margin:"16px 6px 6px"}}>recent</div>
    {recent.map(s=>(<div key={s.id} onClick={()=>up({view:"study",activeId:s.id})} style={{display:"flex",alignItems:"center",gap:8,padding:"6px 8px",borderRadius:R.sm,cursor:"pointer"}}><span style={{width:7,height:7,borderRadius:7,background:s.running?C.orange:C.ghost}}/><span style={{font:`400 12.5px ${F.sans}`,color:C.body,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{s.short}</span></div>))}
    <div style={{flex:1}}/>
    <div style={{display:"flex",alignItems:"center",gap:9,padding:"9px 6px 0",borderTop:`1px solid ${C.line}`}}>
      <div style={{position:"relative",width:28,height:28,flex:"none"}}>
        <img src="/assets/samarth.png" alt="Samarth" style={{width:28,height:28,borderRadius:28,objectFit:"cover",border:`1px solid ${C.orange}55`}}/>
        <span title="online" style={{position:"absolute",right:-1,bottom:-1,width:8,height:8,borderRadius:8,background:"#7A9B6B",border:`1.5px solid ${C.surface}`}}/>
      </div>
      <div style={{flex:1,minWidth:0}}><div style={{font:`600 12px ${F.sans}`}}>Samarth</div><div style={{font:`400 10px ${F.mono}`,color:C.faint}}>@sxmarthx</div></div>
      <LogOut size={15} color={C.mut} title="Sign out" style={{cursor:"pointer",flex:"none"}} onClick={()=>up({view:"home"})}/>
    </div>
  </div>);
}

function TopBar({up}){
  return(<div style={{height:46,borderBottom:`1px solid ${C.line}`,display:"flex",alignItems:"center",padding:"0 18px",flex:"none",background:C.paper}}>
    <div style={{flex:1}}/>
    <div onClick={()=>up({cmdOpen:true,cmdQuery:""})} style={{display:"flex",alignItems:"center",gap:8,padding:"6px 11px",borderRadius:R.md,border:`1px solid ${C.line}`,background:C.card,cursor:"pointer",minWidth:230}}>
      <Search size={13} color={C.mut}/><span style={{font:`400 12.5px ${F.sans}`,color:C.mut,flex:1}}>Search or run</span><span style={{font:`500 11px ${F.mono}`,color:C.faint,border:`1px solid ${C.line}`,borderRadius:5,padding:"1px 5px"}}>⌘K</span></div>
  </div>);
}

function CmdK({S,up,runLlm}){
  if(!S.cmdOpen) return null;
  const chips=["why did #29 win?","architecture","score > 0.7","cost"];
  return(<div onClick={()=>up({cmdOpen:false})} style={{position:"fixed",inset:0,background:"rgba(43,35,32,.28)",zIndex:70,display:"flex",justifyContent:"center",alignItems:"flex-start",paddingTop:"12vh"}}>
    <div onClick={e=>e.stopPropagation()} style={{width:560,background:C.card,border:`1px solid ${C.line}`,borderRadius:R.lg,boxShadow:"0 24px 60px rgba(43,35,32,.28)",overflow:"hidden"}}>
      <div style={{display:"flex",alignItems:"center",gap:9,padding:"13px 15px",borderBottom:`1px solid ${C.line}`}}><Search size={15} color={C.mut}/>
        <input autoFocus value={S.cmdQuery} onChange={e=>up({cmdQuery:e.target.value})} onKeyDown={e=>e.key==="Enter"&&runLlm(S.cmdQuery)} placeholder="ask the society — why a trial won, filter by agent or score, cost…" style={{flex:1,border:"none",outline:"none",background:"transparent",font:`14px ${F.sans}`,color:C.ink}}/></div>
      {S.llmAnswer&&<div style={{padding:"13px 15px",font:`400 13.5px/1.6 ${F.serif}`,color:C.ink,borderBottom:`1px solid ${C.line}`}}>{S.llmAnswer}</div>}
      <div style={{display:"flex",gap:7,padding:"11px 15px",flexWrap:"wrap"}}>{chips.map(q=>(<button key={q} onClick={()=>runLlm(q)} style={{font:`500 12px ${F.sans}`,padding:"5px 10px",borderRadius:20,border:`1px solid ${C.line}`,background:C.paper,color:C.body,cursor:"pointer"}}>{q}</button>))}</div>
    </div></div>);
}

// ---------------- home / studies inbox ----------------
function StudyCard({st, up, big}){
  const g=gain(st);
  return(<div onClick={()=>up({view:"study",activeId:st.id})} style={{...card,padding:big?"18px 20px":"15px 17px",cursor:"pointer"}}>
    <div style={{display:"flex",alignItems:"flex-start",gap:14}}>
      <div style={{flex:1}}>
        <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:5}}><span style={{font:`600 10px ${F.mono}`,letterSpacing:".06em",color:C.orange,border:`1px solid ${C.orange}55`,borderRadius:4,padding:"2px 6px"}}>{st.dir.toUpperCase()}</span><span style={{font:`400 12px ${F.sans}`,color:C.mut}}>{st.domain}</span></div>
        <div style={{font:`${big?500:500} ${big?21:16}px ${F.serif}`,color:C.ink,marginBottom:big?7:5}}>{st.title}</div>
        {st.needsReview
          ? <div style={{display:"inline-flex",gap:6,alignItems:"center",font:`600 12px ${F.sans}`,color:"#FDFBF7",background:C.orange,borderRadius:R.sm,padding:"5px 10px"}}><Flag size={13}/> 1 trial needs review</div>
          : <div style={{display:"flex",gap:6,alignItems:"center",font:`400 12px ${F.sans}`,color:C.mut}}>{(st.agents||[]).filter(a=>a.live).length} agents · {st.running?<span style={{color:C.orange,display:"inline-flex",gap:4,alignItems:"center"}}><span style={{width:6,height:6,borderRadius:6,background:C.orange}}/>live</span>:"done"}</div>}
      </div>
      <div style={{textAlign:"right"}}>
        <div style={{font:`400 10px ${F.mono}`,letterSpacing:".06em",color:C.faint,marginBottom:2}}>BEST · {st.metric}</div>
        <div style={{font:`500 ${big?34:26}px ${F.mono}`,color:C.ink}}>{st.best.toFixed(2)}</div>
        <div style={{font:`500 12px ${F.mono}`,color:C.orange}}>{dirArrow(st.dir)} {gd(g)} over solo</div>
        <div style={{marginTop:6}}><Spark st={st}/></div>
      </div>
    </div>
  </div>);
}

function Activity({studies}){
  const items=[];
  Object.values(studies).forEach(s=>(s.ledger||[]).slice(0,6).forEach(r=>items.push({...r,study:s.short})));
  items.sort((a,b)=>(b.time||"").localeCompare(a.time||"")); const rows=items.slice(0,14);
  const verb=(st)=> st==="kept"?"kept":st==="reverted"?"reverted":"flagged";
  return(<div style={{width:326,flex:"none",borderLeft:`1px solid ${C.line}`,padding:"18px 16px",overflowY:"auto"}}>
    <div style={{display:"flex",alignItems:"center",gap:7,marginBottom:12}}><span style={{...eyebrow}}>activity</span><span style={{marginLeft:"auto",font:`500 11px ${F.mono}`,color:C.orange,display:"inline-flex",gap:4,alignItems:"center"}}><span style={{width:6,height:6,borderRadius:6,background:C.orange,animation:"acPulse 1.4s infinite"}}/>live</span></div>
    {rows.map((r,i)=>(<div key={i} style={{padding:"9px 0",borderBottom:`1px solid ${C.line}`,animation:i===0?"acFade .4s ease-out":"none"}}>
      <div style={{display:"flex",gap:8,alignItems:"baseline"}}><span style={{width:6,height:6,borderRadius:6,background:roleColor(r.agent),marginTop:5,flex:"none"}}/>
        <div style={{flex:1}}><div style={{font:`400 12.5px ${F.sans}`,color:C.body}}><b style={{color:roleColor(r.agent),fontWeight:600}}>{r.agent}</b> {verb(r.state)} a trial in {r.study}</div>
          <div style={{font:`400 11px ${F.sans}`,color:C.mut,marginTop:1}}>{r.hyp}</div></div>
        <span style={{font:`600 11px ${F.mono}`,color:r.state==="reverted"?C.mut:r.state==="flagged"?C.orange:C.keep,flex:"none"}}>{r.state==="flagged"?<Flag size={11}/>:gd(r.delta)}</span></div>
    </div>))}
  </div>);
}

function Home({S,up}){
  const studies=Object.values(S.studies);
  const review=studies.filter(s=>s.needsReview), running=studies.filter(s=>s.running&&!s.needsReview), done=studies.filter(s=>!s.running);
  const working=studies.reduce((n,s)=>n+(s.agents||[]).filter(a=>a.live).length,0);
  return(<div style={{flex:1,display:"flex",minHeight:0}}>
    <div style={{flex:1,overflowY:"auto",padding:"26px 30px"}}>
      <div style={{display:"flex",alignItems:"baseline",gap:12,marginBottom:22}}><div style={{...eyebrow}}>autoresearch</div><h1 style={{font:`500 30px ${F.serif}`,margin:0}}>Studies</h1><div style={{marginLeft:"auto",font:`400 12.5px ${F.mono}`,color:C.mut}}>{working} agents working · {studies.filter(s=>s.running).length} studies running</div></div>
      {review.length>0&&<><div style={{...eyebrow,color:C.orange,marginBottom:9,display:"flex",gap:7,alignItems:"center"}}><span style={{width:7,height:7,borderRadius:7,background:C.orange}}/>needs review</div>{review.map(s=><div key={s.id} style={{marginBottom:14}}><StudyCard st={s} up={up} big/></div>)}</>}
      {running.length>0&&<><div style={{...eyebrow,marginBottom:9,marginTop:8}}>running</div><div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:14}}>{running.map(s=><StudyCard key={s.id} st={s} up={up}/>)}</div></>}
      {done.length>0&&<><div style={{...eyebrow,marginBottom:9,marginTop:8}}>converged</div><div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>{done.map(s=><StudyCard key={s.id} st={s} up={up}/>)}</div></>}
    </div>
    <Activity studies={S.studies}/>
  </div>);
}

// ---------------- study (the heart) ----------------
function Cast({st, up}){
  const cyc=(role)=>up(s=>{const studies={...s.studies};const t={...studies[s.activeId]};t.agents=t.agents.map(a=>a.role===role?{...a,model:cycleModel(a.model)}:a);studies[s.activeId]=t;return{studies};});
  const maxC=Math.max(0.01,...st.agents.map(a=>a.contrib||0));
  return(<div style={{width:236,flex:"none"}}>
    <div style={{...eyebrow,marginBottom:10}}>the society</div>
    {st.agents.map(a=>{const c=roleColor(a.role);return(<div key={a.role} onClick={()=>up({selCast:a.role})} style={{...card,padding:"11px 12px",marginBottom:8,cursor:"pointer"}}>
      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6}}><span style={{width:8,height:8,borderRadius:8,background:a.live?c:C.ghost,boxShadow:a.live?`0 0 0 3px ${c}22`:"none"}}/><span style={{font:`600 13px ${F.sans}`,color:C.ink,flex:1}}>{a.role}</span>
        <span onClick={e=>{e.stopPropagation();cyc(a.role);}} title="cycle engine" style={{font:`500 10px ${F.mono}`,color:C.mut,border:`1px solid ${C.line}`,borderRadius:5,padding:"2px 6px",cursor:"pointer"}}>{a.model}</span></div>
      <div style={{font:`400 11.5px ${F.sans}`,fontStyle:"italic",color:C.mut,marginBottom:a.role==="Reviewer"?0:7}}>{a.live?a.action:"idle"}</div>
      {a.role!=="Reviewer"&&<div style={{display:"flex",alignItems:"center",gap:7}}><div style={{flex:1,height:5,background:C.surface,borderRadius:4,overflow:"hidden"}}><div style={{width:`${(a.contrib/maxC)*100}%`,height:"100%",background:c,opacity:.85}}/></div><span style={{font:`500 10px ${F.mono}`,color:C.mut}}>+{(a.contrib||0).toFixed(2)}</span></div>}
    </div>);})}
  </div>);
}

function LedgerRow({r, st, up, expanded, compareIds}){
  const c=roleColor(r.agent); const flagged=r.state==="flagged";
  const [steer,setSteer]=useState(""); const [queued,setQueued]=useState(false);
  const inCompare=(compareIds||[]).includes(r.id);
  const toggleCompare=()=>{
    const cur=compareIds||[];
    if(inCompare) up({compareIds:cur.filter(id=>id!==r.id)});
    else if(cur.length<2) up({compareIds:[...cur,r.id]});
    else up({compareIds:[cur[1],r.id]});
  };
  const icon=r.state==="kept"?<ArrowUpRight size={15} color={C.keep}/>:flagged?<Flag size={14} color={C.orange}/>:<ArrowDownRight size={14} color={C.ghost}/>;
  return(<div style={{borderRadius:R.sm,background:flagged?"#FBEEE6":expanded?"#F3EADF":"transparent",border:inCompare?`1px solid ${C.orange}`:(flagged?`1px solid ${C.orange}44`:"1px solid transparent"),marginBottom:2}}>
    <div onClick={()=>up({expanded:expanded?null:r.id})} style={{display:"grid",gridTemplateColumns:"20px 108px 1fr 66px 60px",gap:10,alignItems:"center",padding:"8px 10px",cursor:"pointer"}}>
      {icon}
      <span style={{font:`600 10px ${F.mono}`,letterSpacing:".06em",color:c,textTransform:"uppercase"}}>{r.agent}</span>
      <span style={{font:`400 12.5px ${F.sans}`,color:r.state==="reverted"?C.mut:C.ink,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{r.hyp}</span>
      <span style={{font:`500 12px ${F.mono}`,color:flagged?C.orange:r.state==="kept"?C.ink:C.mut,textAlign:"right"}}>{st.metric} {r.score.toFixed(2)}</span>
      <span style={{font:`500 11px ${F.mono}`,color:r.state==="reverted"?C.mut:C.keep,textAlign:"right"}}>{flagged?"—":gd(r.delta)}</span>
    </div>
    {expanded&&<div style={{padding:"2px 12px 12px 40px"}}>
      <div style={{display:"flex",gap:12}}>
        <svg viewBox="0 0 64 46" style={{width:64,height:46,flex:"none",background:C.raise,border:`1px solid ${C.line2}`,borderRadius:6}}><line x1="8" y1="40" x2="58" y2="8" stroke={C.ghost} strokeDasharray="3 2"/>{Array.from({length:9}).map((_,i)=><circle key={i} cx={10+Math.random()*46} cy={10+Math.random()*30} r="1.9" fill={roleColor("Architecture")} opacity="0.7"/>)}</svg>
        <div style={{flex:1}}><div style={{...eyebrow,marginBottom:4}}>code diff · built on #{r.builtOn} · {r.time}</div>
          <pre style={{margin:0,font:`10.5px ${F.mono}`,lineHeight:1.5,color:C.body,whiteSpace:"pre-wrap",background:C.raise,borderRadius:5,padding:"7px 8px"}}>{r.diff}</pre></div>
      </div>
      <div style={{display:"flex",gap:8,marginTop:10,flexWrap:"wrap"}}>
        {flagged&&<button onClick={()=>up({reviewTrial:r})} style={btn(true)}><Flag size={13}/> Review this trial</button>}
        <button onClick={toggleCompare} style={chip(inCompare)}><Columns2 size={12}/> {inCompare?"in compare":"compare"}</button>
      </div>
      <div style={{display:"flex",gap:7,marginTop:10}}>
        {queued
          ? <div style={{font:`500 12px ${F.sans}`,color:C.keep,display:"flex",gap:6,alignItems:"center"}}><Check size={13}/> queued — the {r.agent} agent reads this next cycle</div>
          : <><input value={steer} onChange={e=>setSteer(e.target.value)} onKeyDown={e=>e.key==="Enter"&&steer.trim()&&setQueued(true)} placeholder={`steer the ${r.agent} agent — e.g. “try this with a DEG-weighted loss”`} style={{flex:1,padding:"7px 10px",border:`1px solid ${C.line}`,borderRadius:R.sm,font:`12.5px ${F.sans}`,background:C.paper,color:C.ink}}/>
            <button onClick={()=>steer.trim()&&setQueued(true)} style={btn(false)}>Steer</button></>}
      </div>
    </div>}
  </div>);
}

function CompareOverlay({st, ids, up}){
  const rows=(ids||[]).map(id=>(st.ledger||[]).find(r=>r.id===id)).filter(Boolean);
  if(rows.length<2) return null;
  const [a,b]=rows;
  const dScore=b.score-a.score, dRob=(b.robust??b.score)-(a.robust??a.score);
  return(<div onClick={()=>up({compareOpen:false})} style={{position:"fixed",inset:0,background:"rgba(43,35,32,.28)",zIndex:60,display:"flex",alignItems:"center",justifyContent:"center",padding:24}}>
    <div onClick={e=>e.stopPropagation()} style={{width:760,maxWidth:"100%",background:C.card,border:`1px solid ${C.line}`,borderRadius:R.lg,padding:22,boxShadow:"0 24px 60px rgba(43,35,32,.22)"}}>
      <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:16}}>
        <Columns2 size={16} color={C.orange}/><div style={{font:`600 15px ${F.sans}`,flex:1}}>Compare trials</div>
        <button onClick={()=>up({compareOpen:false,compareIds:[]})} style={{...chip(false),padding:"5px 8px"}}><X size={14}/></button>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:14,marginBottom:14}}>
        {rows.map(r=>(<div key={r.id} style={{...card,padding:"12px 14px"}}>
          <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:8}}>
            <span style={{font:`600 10px ${F.mono}`,color:roleColor(r.agent),textTransform:"uppercase"}}>{r.agent}</span>
            <span style={{font:`500 12px ${F.mono}`,color:C.mut}}>#{r.id}</span>
          </div>
          <div style={{font:`500 14px ${F.serif}`,marginBottom:10}}>{r.hyp}</div>
          <div style={{display:"flex",gap:18,marginBottom:10}}>
            <div><div style={eyebrow}>primary</div><div style={{font:`600 24px ${F.mono}`,color:C.orange}}>{r.score.toFixed(2)}</div></div>
            <div><div style={eyebrow}>robust</div><div style={{font:`600 24px ${F.mono}`,color:"#a03a3a"}}>{r.robust!=null?r.robust.toFixed(2):"—"}</div></div>
          </div>
          <HeroFigure st={{...st,best:r.score}} small/>
        </div>))}
      </div>
      <div style={{display:"flex",gap:20,padding:"10px 12px",background:C.surface,borderRadius:R.md}}>
        <div style={{font:`400 12.5px ${F.sans}`,color:C.mut}}>Δ primary <b style={{fontFamily:F.mono,color:dScore>=0?C.keep:C.revert}}>{gd(dScore)}</b></div>
        <div style={{font:`400 12.5px ${F.sans}`,color:C.mut}}>Δ robust <b style={{fontFamily:F.mono,color:dRob>=0?C.keep:C.revert}}>{gd(dRob)}</b></div>
        <div style={{marginLeft:"auto",font:`400 12px ${F.sans}`,color:C.faint}}>#{a.id} → #{b.id}</div>
      </div>
    </div>
  </div>);
}

function ReviewPanel({S,up,resolve}){
  const st=S.studies[S.activeId]; const r=S.reviewTrial; if(!r) return null;
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    if(!hasBackend()||!S.liveSid||r.robust!=null||busy) return;
    let stop=false; setBusy(true);
    runRobust(S.liveSid, r.id).then(res=>{
      if(stop||res.robust==null) return;
      const rob=+res.robust;
      up(s=>{
        const studies={...s.studies}; const t={...studies[s.activeId]};
        t.ledger=(t.ledger||[]).map(row=>row.id===r.id?{...row,robust:rob}:row);
        studies[s.activeId]=t;
        return {studies, reviewTrial:{...s.reviewTrial, robust:rob}};
      });
    }).catch(()=>{}).finally(()=>!stop&&setBusy(false));
    return ()=>{ stop=true; };
  },[r.id, S.liveSid]);
  const rob = r.robust;
  const robLabel = rob!=null ? rob.toFixed(2) : (busy ? "…" : "—");
  const gap = rob!=null ? (r.score-rob).toFixed(2) : null;
  return(<div onClick={()=>up({reviewTrial:null})} style={{position:"fixed",inset:0,background:"rgba(43,35,32,.28)",zIndex:55,display:"flex",justifyContent:"flex-end"}}>
    <div onClick={e=>e.stopPropagation()} style={{width:560,height:"100%",background:C.card,borderLeft:`1px solid ${C.line}`,padding:26,overflowY:"auto",boxShadow:"-20px 0 50px rgba(43,35,32,.12)"}}>
      <div style={{display:"flex",alignItems:"center",gap:9,marginBottom:16}}><Flag size={16} color={C.orange}/><div style={{font:`600 15px ${F.sans}`,flex:1}}>Trust review · #{r.id}</div><button onClick={()=>up({reviewTrial:null})} style={{...chip(false),padding:"5px 8px"}}><X size={14}/></button></div>
      <div style={{font:`400 14px ${F.serif}`,color:C.ink,marginBottom:12}}>{r.hyp}</div>
      <div style={{display:"flex",gap:22,marginBottom:14}}>
        <div><div style={eyebrow}>primary</div><div style={{font:`600 30px ${F.mono}`,color:C.orange}}>{r.score.toFixed(2)}</div></div>
        <div><div style={eyebrow}>robust re-split</div><div style={{font:`600 30px ${F.mono}`,color:"#a03a3a"}}>{robLabel}</div></div>
        <div><div style={eyebrow}>baseline</div><div style={{font:`600 30px ${F.mono}`,color:C.mut}}>{st.baseline.toFixed(2)}</div></div>
      </div>
      <div style={{background:"#F3EADF",borderRadius:R.md,padding:"11px 13px",marginBottom:16}}><div style={{...eyebrow,color:C.orange,marginBottom:5}}>the Reviewer's case</div>
        <div style={{font:`400 13.5px/1.6 ${F.serif}`,color:C.ink}}>{rob!=null
          ? `${r.score.toFixed(2)} primary against a robust re-split of ${rob.toFixed(2)} is a ${gap} gap on held-out gene splits (seeds 23/7/11). A wide primary–robust gap is the overfit tell.`
          : busy ? "Re-running the robust k-split now — three held-out gene splits…"
          : "Open with a live backend to compute the real robust k-split, or sit in the meeting to ask the Reviewer."}</div></div>
      <div style={eyebrow}>the diff</div>
      <pre style={{background:C.sink,color:"#F3EADF",borderRadius:R.md,padding:12,font:`11.5px ${F.mono}`,whiteSpace:"pre-wrap",margin:"6px 0 16px"}}>{r.diff}</pre>
      <div style={{border:`1px solid ${C.line}`,borderRadius:R.md,marginBottom:18,padding:"8px 10px"}}><HeroFigure st={{...st,best:r.score}} small/></div>
      <div style={{display:"flex",gap:9}}>
        <button onClick={()=>up({reviewTrial:null,roomStudy:st.id,roomTrial:r})} style={{...btn(true),flex:1,justifyContent:"center"}}><Users size={15}/> Sit in the meeting</button>
        <button onClick={()=>resolve("promote")} style={{...btn(false),justifyContent:"center"}}><Check size={14}/> Promote</button>
        <button onClick={()=>resolve("reject")} style={{...btn(false),justifyContent:"center"}}><CornerUpLeft size={14}/> Send back</button>
      </div>
      <div style={{font:`400 11.5px ${F.sans}`,color:C.mut,marginTop:12,textAlign:"center"}}>The other agents keep evolving in parallel — this is a bounded review on one lineage.</div>
    </div></div>);
}

function Study({S,up}){
  const st=S.studies[S.activeId]; const flagged=(st.ledger||[]).find(r=>r.state==="flagged");
  const rows=(st.ledger||[]).filter(r=>!S.selCast || r.agent===S.selCast)
    .filter(r=>!S.ledgerQuery || (S.ledgerQuery.op===">"? r.score>S.ledgerQuery.val : r.score<S.ledgerQuery.val));
  return(<div style={{flex:1,overflowY:"auto",padding:"22px 26px"}}>
    <div style={{display:"flex",alignItems:"flex-start",gap:14,marginBottom:18}}>
      <div style={{flex:1}}><div style={{...eyebrow,marginBottom:4}}>{st.domain}</div><h1 style={{font:`500 24px ${F.serif}`,margin:"0 0 3px"}}>{st.title}</h1><div style={{font:`400 12.5px ${F.sans}`,color:C.mut}}>{st.objective} · {st.dir} {dirArrow(st.dir)}</div></div>
      <div style={{textAlign:"right"}}><div style={{font:`400 10px ${F.mono}`,letterSpacing:".06em",color:C.faint}}>BEST · {st.metric}</div><div style={{font:`600 32px ${F.mono}`,color:C.ink}}>{st.best.toFixed(2)}</div><div style={{font:`500 12px ${F.mono}`,color:C.orange}}>{dirArrow(st.dir)} {gd(gain(st))} over lone agent</div></div>
      <div style={{display:"flex",flexDirection:"column",gap:6}}>
        <button onClick={()=>up(s=>{const studies={...s.studies};studies[s.activeId]={...studies[s.activeId],running:!studies[s.activeId].running};return{studies};})} style={chip(false)}>{st.running?<><Pause size={12}/> pause</>:<><Play size={12}/> resume</>}</button>
        <div style={{font:`400 11px ${F.mono}`,color:C.mut,textAlign:"right"}}>{st.expCount} exp · {money(st.cost)}</div>
      </div>
    </div>
    {flagged&&<div onClick={()=>up({reviewTrial:flagged})} style={{display:"flex",gap:10,alignItems:"center",padding:"11px 15px",background:"#FBEEE6",border:`1px solid ${C.orange}55`,borderRadius:R.md,marginBottom:16,cursor:"pointer"}}>
      <Flag size={15} color={C.orange}/><span style={{font:`600 13px ${F.sans}`,color:C.ink}}>A trial scored suspiciously high</span><span style={{font:`400 12.5px ${F.sans}`,color:C.mut}}>#{flagged.id} · {st.metric} {flagged.score.toFixed(2)}{flagged.robust!=null?` vs robust ${flagged.robust.toFixed(2)}`:""} — held for review before it can move the frontier</span><span style={{marginLeft:"auto",font:`600 12px ${F.sans}`,color:C.orange,display:"flex",gap:3,alignItems:"center"}}>Review <ChevronRight size={14}/></span></div>}
    <div style={{display:"flex",gap:18}}>
      <Cast st={st} up={up}/>
      <div style={{flex:1,minWidth:0}}>
        <div style={{display:"grid",gridTemplateColumns:"1fr 300px",gap:14,marginBottom:16}}>
          <div style={{...card,padding:"14px 16px"}}>
            <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6}}>
              <div style={{font:`500 15px ${F.serif}`}}>{S.figMode==="lineage"?"Discovery lineage":"Optimization history"}</div>
              <div style={{marginLeft:"auto",display:"flex",gap:4}}>{[["evals","smarter"],["time","faster"],["lineage","lineage"]].map(([k,l])=><button key={k} onClick={()=>up({figMode:k})} style={chip((S.figMode||"evals")===k)}>{l}</button>)}</div>
            </div>
            {S.figMode==="lineage"?<Lineage st={st}/>:<StepChart st={st} xmode={S.figMode==="time"?"time":"evals"}/>}
            <div style={{font:`400 11px ${F.sans}`,color:C.mut,marginTop:4}}>{S.figMode==="time"?"same run, wall-clock — the society's parallel workers reach the target while the lone agent is still climbing.":S.figMode==="lineage"?"how the winning model was actually discovered — the branches are the parallelism.":"best-so-far vs experiments — the shaded band is the society's lead over one agent working alone."}</div>
          </div>
          <div style={{...card,padding:"14px 16px"}}><div style={{font:`500 15px ${F.serif}`,marginBottom:4}}>The model it produces</div><HeroFigure st={st}/><div style={{font:`400 11px ${F.sans}`,color:C.mut,marginTop:6}}>the figure the best model makes — updates as the frontier moves.</div></div>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:8,flexWrap:"wrap"}}>
          <div style={{...eyebrow}}>the ledger · every attempt is authored</div>
          {S.selCast&&<button onClick={()=>up({selCast:null})} style={chip(true)}>{S.selCast} ✕</button>}
          {S.ledgerQuery&&<button onClick={()=>up({ledgerQuery:null})} style={chip(true)}>score {S.ledgerQuery.op} {S.ledgerQuery.val} ✕</button>}
          {(S.compareIds||[]).length>0&&<button onClick={()=>up({compareIds:[],compareOpen:false})} style={chip(true)}>{(S.compareIds||[]).length} compare ✕</button>}
          {(S.compareIds||[]).length===2&&<button onClick={()=>up({compareOpen:true})} style={chip(true)}><Columns2 size={12}/> open compare</button>}
          <span style={{marginLeft:"auto",font:`400 11px ${F.sans}`,color:C.mut}}>▲ kept · ▽ reverted · ⚑ flagged · pick 2 to compare</span>
        </div>
        <div style={{...card,padding:6}}>{rows.map(r=><LedgerRow key={r.id} r={r} st={st} up={up} expanded={S.expanded===r.id} compareIds={S.compareIds}/>)}</div>
      </div>
    </div>
  </div>);
}

// ---------------- setup ----------------
function Setup({S,up}){
  const roles=["Architecture","Features","Loss","Optimization","Data","Reviewer"];
  const team=S.setupTeam||roles.map(r=>({role:r,model:ENGINE_DEFAULT[r]||"qwen3.7-plus",on:r!=="Data"}));
  const setTeam=(t)=>up({setupTeam:t});
  const tab=S.setupTab||"example";
  const setTab=(t)=>up({setupTab:t, setupDetected:t==="example"?{metric:"held-out Pearson r",dir:"maximize",baseline:0.2148,name:"Virtual Cell"}:S.setupDetected});
  const [repo,setRepo]=useState(S.setupRepo||"github.com/lab/virtual-cell");
  const [customName,setCustomName]=useState("");
  const detected=S.setupDetected||(tab==="example"?{metric:"held-out Pearson r",dir:"maximize",baseline:0.2148,name:"Virtual Cell"}:null);
  const detect=()=>{
    const url=(repo||"").toLowerCase();
    const hit=url.includes("cell")||url.includes("perturb")||url.includes("gene");
    up({setupRepo:repo, setupDetected: hit
      ? {metric:"held-out Pearson r",dir:"maximize",baseline:0.2148,name:"Virtual Cell"}
      : {metric:"val_score",dir:"maximize",baseline:0.50,name:"Custom target"}});
  };
  const addAgent=()=>{
    const role=(customName||"").trim()||`Agent ${team.length+1}`;
    if(team.some(m=>m.role===role)) return;
    setTeam([...team,{role,model:"qwen3.7-plus",on:true,custom:true}]);
    setCustomName("");
  };
  return(<div style={{flex:1,overflowY:"auto",padding:"32px 30px"}}>
    <div style={{maxWidth:760,margin:"0 auto"}}>
      <div style={{...eyebrow,marginBottom:6}}>new study</div><h1 style={{font:`500 26px ${F.serif}`,margin:"0 0 5px"}}>Point a society at a scored model</h1>
      <div style={{font:`400 13.5px ${F.sans}`,color:C.mut,marginBottom:18}}>An editable model it may rewrite, and a frozen score it may not touch. The society searches; you decide what's real.</div>

      <div style={{...eyebrow,marginBottom:8}}>01 · source</div>
      <div style={{display:"flex",gap:6,marginBottom:10}}>
        {[["repo","Repo",GitBranch],["upload","Upload",Upload],["example","Example",FlaskConical]].map(([k,l,Ic])=>(
          <button key={k} onClick={()=>setTab(k)} style={chip(tab===k)}><Ic size={12}/> {l}</button>))}
      </div>
      <div style={{...card,padding:"14px 16px",marginBottom:14}}>
        {tab==="repo"&&<div style={{display:"flex",gap:10,alignItems:"center"}}>
          <GitBranch size={16} color={C.mut}/>
          <input value={repo} onChange={e=>setRepo(e.target.value)} placeholder="github.com/org/repo" style={{flex:1,border:"none",outline:"none",background:"transparent",font:`13px ${F.mono}`,color:C.ink}}/>
          <button onClick={detect} style={btn(false)}>Detect</button>
        </div>}
        {tab==="upload"&&<div style={{display:"flex",gap:10,alignItems:"center",color:C.mut,font:`400 13px ${F.sans}`}}>
          <Upload size={16}/><span>Drop a <code style={{fontFamily:F.mono}}>train.py</code> + scorer folder — detection runs locally on open.</span>
          <button onClick={()=>up({setupDetected:{metric:"val_score",dir:"maximize",baseline:0.50,name:"Uploaded model"}})} style={{...btn(false),marginLeft:"auto"}}>Use upload</button>
        </div>}
        {tab==="example"&&<div style={{display:"flex",gap:10,alignItems:"center"}}>
          <FlaskConical size={16} color={C.orange}/>
          <div style={{flex:1}}><div style={{font:`600 13px ${F.sans}`}}>Virtual Cell</div><div style={{font:`400 12px ${F.sans}`,color:C.mut}}>in-repo demo · frozen pearson on held-out perturbations</div></div>
          <button onClick={()=>up({setupDetected:{metric:"held-out Pearson r",dir:"maximize",baseline:0.2148,name:"Virtual Cell"}})} style={chip(!!detected)}>selected</button>
        </div>}
      </div>
      {detected&&<div style={{...card,padding:"12px 14px",marginBottom:18,display:"flex",gap:16,alignItems:"center",background:"#F3EADF"}}>
        <Check size={15} color={C.keep}/>
        <div style={{flex:1}}><div style={{font:`600 13px ${F.sans}`}}>{detected.name}</div><div style={{font:`400 12px ${F.sans}`,color:C.mut}}>detected metric · direction · baseline</div></div>
        <span style={{font:`500 12px ${F.mono}`,color:C.orange}}>{detected.dir} · {detected.metric}</span>
        <span style={{font:`600 14px ${F.mono}`}}>{detected.baseline.toFixed(2)}</span>
      </div>}

      <div style={{...eyebrow,marginBottom:8}}>02 · assemble the society</div>
      <div style={{...card,padding:"6px 8px",marginBottom:10}}>{team.map((m,i)=>{const c=roleColor(m.role);return(<div key={m.role} style={{display:"flex",alignItems:"center",gap:11,padding:"9px 8px",borderBottom:i<team.length-1?`1px solid ${C.line}`:"none",opacity:m.on?1:0.5}}>
        <span style={{width:9,height:9,borderRadius:9,background:c}}/><span style={{font:`600 13px ${F.sans}`,width:110}}>{m.role}</span><span style={{font:`400 12px ${F.sans}`,color:C.mut,flex:1}}>{(ROLE[m.role]||{}).focus||"custom specialist"}</span>
        <span onClick={()=>setTeam(team.map((x,k)=>k===i?{...x,model:cycleModel(x.model)}:x))} style={{font:`500 11px ${F.mono}`,color:C.body,border:`1px solid ${C.line}`,borderRadius:6,padding:"3px 9px",cursor:"pointer"}}>{m.model}</span>
        <button onClick={()=>setTeam(team.map((x,k)=>k===i?{...x,on:!x.on}:x))} style={{...chip(m.on),padding:"3px 8px"}}>{m.on?"on":"off"}</button>
        {m.custom&&<button onClick={()=>setTeam(team.filter((_,k)=>k!==i))} style={{...chip(false),padding:"3px 7px"}}><X size={12}/></button>}
      </div>);})}</div>
      <div style={{display:"flex",gap:8,marginBottom:18}}>
        <input value={customName} onChange={e=>setCustomName(e.target.value)} onKeyDown={e=>e.key==="Enter"&&addAgent()} placeholder="custom role name" style={{flex:1,padding:"8px 11px",border:`1px solid ${C.line}`,borderRadius:R.sm,font:`13px ${F.sans}`,background:C.card,color:C.ink}}/>
        <button onClick={addAgent} style={btn(false)}><Plus size={14}/> add agent</button>
      </div>

      <div style={{...eyebrow,marginBottom:8}}>03 · baseline to beat & budget</div>
      <div style={{...card,padding:"14px 16px",marginBottom:22,display:"flex",gap:10,alignItems:"center"}}><Check size={16} color={C.keep}/><span style={{font:`400 13px ${F.sans}`}}>frozen scorer on baseline →</span><span style={{font:`600 14px ${F.mono}`,color:C.orange}}>{detected?detected.baseline.toFixed(2):"—"}</span><span style={{marginLeft:"auto",font:`400 12px ${F.sans}`,color:C.mut}}>budget 400 experiments · beat the lone agent</span></div>
      <button onClick={()=>up({view:"study",activeId:"vc"})} style={{...btn(true),fontSize:15,padding:"11px 20px"}}><Play size={15}/> Begin study</button>
    </div></div>);
}

// ---------------- secondary destinations ----------------
function Simple({S,up,kind}){
  const studies=Object.values(S.studies);
  const wrap=(title,sub,body)=>(<div style={{flex:1,overflowY:"auto",padding:"26px 30px"}}><div style={{...eyebrow,marginBottom:5}}>{sub}</div><h1 style={{font:`500 28px ${F.serif}`,margin:"0 0 20px"}}>{title}</h1>{body}</div>);
  if(kind==="agents"){
    const roles=["Architecture","Features","Loss","Optimization","Reviewer"];
    const usage={}; studies.forEach(s=>(s.agents||[]).forEach(a=>{usage[a.model]=usage[a.model]||new Set();usage[a.model].add(a.role);}));
    return wrap("Agents","roster + which Qwen model drives each specialist",<>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:22}}>{roles.map(role=>{const c=roleColor(role);const inst=studies.flatMap(s=>(s.agents||[]).filter(a=>a.role===role).map(a=>({...a,study:s.short})));return(<div key={role} style={{...card,padding:"15px 17px"}}><div style={{display:"flex",gap:9,alignItems:"center",marginBottom:8}}><span style={{width:10,height:10,borderRadius:10,background:c}}/><span style={{font:`600 15px ${F.sans}`,color:c}}>{role}</span></div><div style={{font:`400 12.5px ${F.sans}`,color:C.mut,marginBottom:10}}>{(ROLE[role]||{}).focus}</div>{inst.map((a,i)=><div key={i} style={{display:"flex",justifyContent:"space-between",padding:"6px 0",borderTop:`1px solid ${C.line}`,font:`400 12px ${F.sans}`}}><span style={{color:C.body}}>{a.study}</span><span style={{fontFamily:F.mono,color:C.mut}}>{a.model} · +{(a.contrib||0).toFixed(2)}</span></div>)}</div>);})}</div>
      <div style={{...eyebrow,marginBottom:8}}>engines in use</div>
      <div style={{...card,padding:"6px 8px"}}>{MODELS.map((m,i)=>{const meta=MODEL_META[m]||{};const tag=meta.tag;const tc=MODEL_TAG_COLOR[tag]||C.mut;return(
        <div key={m} style={{display:"flex",alignItems:"center",gap:11,padding:"11px 8px",borderBottom:i<MODELS.length-1?`1px solid ${C.line}`:"none"}}>
          <span style={{width:9,height:9,borderRadius:9,background:usage[m]?C.orange:C.ghost}}/>
          <span style={{font:`600 13px ${F.mono}`,width:120}}>{m}</span>
          {tag&&<span style={{font:`600 9px ${F.mono}`,letterSpacing:".06em",textTransform:"uppercase",color:tc,border:`1px solid ${tc}55`,borderRadius:4,padding:"1px 6px"}}>{tag}</span>}
          <span style={{font:`400 12.5px ${F.sans}`,color:C.mut,flex:1}}>{usage[m]?[...usage[m]].join(", "):(meta.note||"unassigned")}</span>
        </div>);})}</div>
    </>);
  }
  const done=studies.filter(s=>!s.running);
  return wrap("Archive","converged & paused studies",<div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>{done.length?done.map(s=><StudyCard key={s.id} st={s} up={up}/>):<div style={{font:`400 13px ${F.sans}`,color:C.mut}}>Nothing converged yet — studies land here when the frontier stops moving.</div>}</div>);
}

// ---------------- landing ----------------
function Landing({up}){
  const cells=useMemo(()=>Array.from({length:120},()=>Math.random()>0.72),[]);
  return(<div style={{flex:1,overflowY:"auto",background:C.paper}}>
    <div style={{maxWidth:1000,margin:"0 auto",padding:"22px 30px"}}>
      <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:60}}><Logo/><span style={{font:`500 18px ${F.serif}`}}>autocell</span><div style={{flex:1}}/><button onClick={()=>up({view:"home"})} style={btn(true)}>See it live →</button></div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 340px",gap:40,alignItems:"center",marginBottom:70}}>
        <div><h1 style={{font:`500 46px/1.08 ${F.serif}`,margin:"0 0 18px",letterSpacing:"-.01em"}}>A society of agents, searching for a better <span style={{color:C.orange,fontStyle:"italic"}}>model</span>.</h1>
          <div style={{font:`400 15.5px/1.6 ${F.sans}`,color:C.body,marginBottom:24,maxWidth:440}}>Point it at a model and a score. A colony of specialists rewrites the code in parallel, keeps only what beats the baseline, and flags what looks too good to be true. You decide what to trust.</div>
          <div style={{display:"flex",gap:11}}><button onClick={()=>up({view:"setup"})} style={{...btn(true),fontSize:15,padding:"11px 20px"}}>Start a study</button><button onClick={()=>up({view:"home"})} style={{...btn(false),fontSize:15,padding:"11px 20px"}}>See it live →</button></div></div>
        <div style={{...card,padding:20}}><div style={{display:"grid",gridTemplateColumns:"repeat(12,1fr)",gap:4}}>{cells.map((on,i)=><div key={i} style={{aspectRatio:"1",borderRadius:3,background:on?(i%9===0?C.orange:C.ink):C.surface}}/>)}</div>
          <div style={{font:`400 11.5px/1.5 ${F.sans}`,color:C.mut,marginTop:12}}>Many cells, each following one local rule, together doing what no cell could alone. Von Neumann showed such systems can compute — and build better versions of themselves. autocell runs on the same idea.</div></div>
      </div>
      <div style={{...eyebrow,marginBottom:9}}>the first study we ran</div>
      <div style={{...card,padding:"18px 20px",marginBottom:70}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",marginBottom:6}}><div style={{font:`500 17px ${F.serif}`}}>Virtual Cell: perturbation response</div><div style={{font:`500 12px ${F.mono}`,color:C.orange}}>▲ +0.13 over lone agent</div></div><StepChart st={seed().vc} height={240}/></div>
      <h2 style={{font:`500 24px ${F.serif}`,margin:"0 0 24px"}}>How it works</h2>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:16,marginBottom:60}}>
        {[["Point it at your model","Connect a repo or upload a model with a scoring function. autocell reads the objective, the direction, and the baseline to beat."],["A society searches in parallel","Specialists for architecture, features, loss, and optimization propose and score changes at once, building on each other's wins."],["You steer, decide what's real","Every attempt is a reviewable artifact — a hypothesis and a diff. Promote it, revert it, or send a too-good result to the meeting. You're the PI."]].map(([t,d],i)=>(<div key={i}><div style={{...eyebrow,marginBottom:8}}>fig.0{i+1}</div><div style={{font:`500 16px ${F.serif}`,marginBottom:6}}>{t}</div><div style={{font:`400 13px/1.55 ${F.sans}`,color:C.mut}}>{d}</div></div>))}
      </div>
    </div></div>);
}

// ---------------- root ----------------
export default function App(){
  const [S,setS]=useState(()=>({view:"landing",studies:seed(),activeId:"vc",counter:0,cmdOpen:false,cmdQuery:"",llmAnswer:"",
    selCast:null,expanded:null,paused:false,reviewTrial:null,roomTrial:null,roomStudy:null,setupTeam:null,setupTab:"example",
    setupDetected:{metric:"held-out Pearson r",dir:"maximize",baseline:0.2148,name:"Virtual Cell"},
    figMode:"evals",ledgerQuery:null,compareIds:[],compareOpen:false}));
  const up=(p)=>setS(s=>({...s,...(typeof p==="function"?p(s):p)}));

  // the live simulation
  useEffect(()=>{
    const id=setInterval(()=>setS(s=>{
      if(s.cmdOpen||s.reviewTrial||s.roomTrial) return s;
      if(s.view!=="home"&&s.view!=="study") return s;
      const tid = s.view==="study" ? s.activeId : (Object.values(s.studies).find(x=>x.running)||{}).id;
      if(!tid || (s.view==="study" && (!s.studies[tid].running))) return s;
      const {studies,counter}=tick(s.studies,tid,s.counter); return {...s,studies,counter};
    }),3000);
    return ()=>clearInterval(id);
  },[]);

  // when a backend is configured (VITE_API), replace the vc study with a real Qwen-driven run
  useEffect(()=>{
    if(!hasBackend()) return;
    let sid=null, stop=false, timer=null;
    (async()=>{
      try{
        // prefer the verified society archive; fall back to starting a fresh study
        let r;
        try { r = await importStudy(".society/virtualcell_weighted.sqlite"); }
        catch { r = await startStudy({strategy:"weighted",workers:4,budget:24}); }
        sid=r.study_id;
        setS(s=>({...s, liveSid:sid, studies:{...s.studies, vc:{...s.studies.vc, live:true, running:true}}}));
        const poll=async()=>{ if(stop) return;
          try{ const [st,led]=await Promise.all([getStudy(sid),getLedger(sid)]);
            setS(s=>({...s, studies:{...s.studies, vc:adaptStudy(s.studies.vc, st, led)}})); }catch{}
          timer=setTimeout(poll, 2500); };
        poll();
      }catch(e){ console.warn("autocell: no backend reachable, staying on the built-in run —", e&&e.message); }
    })();
    return ()=>{ stop=true; if(timer) clearTimeout(timer); };
  },[]);

  const runLlm=(q)=>{ q=(q||"").trim(); if(!q) return; const ql=q.toLowerCase(); const st=S.studies[S.activeId]; let a="",selCast=S.selCast,ledgerQuery=S.ledgerQuery;
    const roles=["architecture","features","loss","optimization","reviewer"]; const hit=roles.find(r=>ql.includes(r));
    const m=ql.match(/#?(\d+)/); const sc=ql.match(/([<>])\s*(0?\.\d+)/);
    if(ql.includes("why")&&m){ const id=+m[1]; const row=(st.ledger||[]).find(r=>r.id===id); a=row?`#${id} ${row.state==="kept"?"held":row.state} because ${row.hyp.toLowerCase()} moved held-out ${st.metric} by ${gd(row.delta)}, building on #${row.builtOn} — and the gain held on unseen perturbations.`:`No trial #${id} in this study.`; }
    else if(sc){ ledgerQuery={op:sc[1],val:parseFloat(sc[2])}; a=`Showing trials with score ${sc[1]} ${sc[2]}.`; }
    else if(hit){ selCast=hit[0].toUpperCase()+hit.slice(1); a=`Filtered the ledger to the ${selCast} agent.`; }
    else if(ql.includes("cost")){ a=`The society has spent ${money(st.cost)} to reach ${st.metric} ${st.best.toFixed(2)} — ${gd(gain(st))} over the lone agent.`; }
    else if(ql.includes("best")||ql.includes("top")){ a=`Current best is #${st.bestId} at ${st.metric} ${st.best.toFixed(2)}.`; }
    else { a="I can explain why a trial won (“why did #29 win?”), filter by agent or score (“score > 0.7”), or point you to cost."; }
    up({llmAnswer:a, selCast, ledgerQuery, view:(hit||m||sc)&&S.view==="home"?"study":S.view});
  };

  const resolve=(action)=>setS(s=>{ const studies={...s.studies}; const st={...studies[s.activeId]};
    st.ledger=st.ledger.map(r=> r.state==="flagged" ? {...r,state:action==="promote"?"kept":"reverted",delta:action==="promote"?Math.abs(r.delta):-Math.abs(r.delta)} : r);
    st.attempts=action==="promote"? st.attempts.map(x=>x.state==="flagged"?{...x,state:"kept"}:x) : st.attempts.filter(x=>x.state!=="flagged");
    if(action==="promote"&&st.dir==="maximize"){ st.best=Math.max(st.best,0.91); st.bestId=45; }
    st.needsReview=false; st.agents=st.agents.map(a=>a.role==="Reviewer"?{...a,action:"nominal"}:a);
    studies[s.activeId]=st; return {...s,studies,reviewTrial:null,roomTrial:null,roomStudy:null}; });

  const view = S.view;
  return(<div style={{minHeight:"100vh",height:"100vh",background:C.paper,color:C.ink,fontFamily:F.sans,display:"flex",flexDirection:"column",overflow:"hidden"}}>
    <style>{CSS}</style>
    {view==="landing"
      ? <Landing up={up}/>
      : <div style={{flex:1,display:"flex",minHeight:0}}>
          <Sidebar S={S} up={up} counts={{review:Object.values(S.studies).filter(s=>s.needsReview).length}}/>
          <div style={{flex:1,display:"flex",flexDirection:"column",minWidth:0}}>
            <TopBar up={up}/>
            {view==="home"&&<Home S={S} up={up}/>}
            {view==="study"&&<Study S={S} up={up}/>}
            {view==="setup"&&<Setup S={S} up={up}/>}
            {(view==="agents"||view==="archive")&&<Simple S={S} up={up} kind={view}/>}
          </div>
        </div>}
    <CmdK S={S} up={up} runLlm={runLlm}/>
    {S.reviewTrial&&<ReviewPanel S={S} up={up} resolve={resolve}/>}
    {S.compareOpen&&<CompareOverlay st={S.studies[S.activeId]} ids={S.compareIds} up={up}/>}
    {S.roomTrial&&<Room study={S.studies[S.roomStudy||S.activeId]} trial={{...S.roomTrial, robust:S.roomTrial.robust??S.studies[S.roomStudy||S.activeId].baseline}} liveSid={S.liveSid} onClose={()=>up({roomTrial:null,roomStudy:null})} onResolve={resolve}/>}
  </div>);
}
