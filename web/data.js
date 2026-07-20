/* The one data model — shared by the console and the room.
   A Study is a society searching in parallel for a better scored model. Every attempt is
   authored by a specialist (a hypothesis + a code diff), scored by the frozen metric, and
   kept / reverted / flagged. The society frontier is the running best; it climbs above what
   the lone agent reaches alone — that gap is the whole point, and it's shown truthfully. */

import { MODELS } from "./theme.js";

export const HYP = {
  Architecture:["cross-perturbation attention","gate the decoder by dosage","share weights across cell types","deeper residual decoder"],
  Features:    ["transcription-factor motif features","chromatin-accessibility prior","Reactome pathway embeddings","drop genes below 3 counts"],
  Loss:        ["ranking loss on top-DE genes","downweight housekeeping genes","calibrate on held-out folds","Huber loss on the tails"],
  Optimization:["longer cosine warmup","EMA of weights","gradient clipping at 1.0","Lion optimizer sweep"],
};
export const ENGINE_DEFAULT = { Architecture:"qwen3.7-max", Features:"qwen3.7-plus", Loss:"qwen3.6-flash", Optimization:"qwen3.7-plus", Data:"qwen3.7-plus", Reviewer:"qwen3.7-max" };
export const cycleModel = (m)=> MODELS[(MODELS.indexOf(m)+1) % MODELS.length];

// ---- seed studies (multi-domain: the cell is the demo, not the ceiling) ----
function seedVC(){
  // discoveries that moved the society frontier: {exp, best, agent, label}
  const disc = [
    {exp:4,best:0.50,agent:"Features",label:null},
    {exp:9,best:0.55,agent:"Features",label:"pathway embeddings"},
    {exp:15,best:0.59,agent:"Architecture",label:"FiLM on dosage"},
    {exp:22,best:0.63,agent:"Loss",label:"rank loss on top-DE"},
    {exp:29,best:0.68,agent:"Architecture",label:"cross-cell-type sharing"},
    {exp:36,best:0.72,agent:"Optimization",label:"cosine + warmup"},
    {exp:41,best:0.76,agent:"Features",label:"TF-motif features"},
    {exp:46,best:0.79,agent:"Architecture",label:"residual decoder depth"},
  ];
  const attempts = disc.map(d=>({exp:d.exp,score:d.best,agent:d.agent,state:"kept"}));
  [[2,0.44,"Loss"],[6,0.47,"Optimization"],[7,0.42,"Loss"],[11,0.51,"Architecture"],[12,0.46,"Optimization"],
   [17,0.55,"Loss"],[19,0.52,"Features"],[24,0.58,"Optimization"],[26,0.60,"Features"],[31,0.64,"Loss"],
   [33,0.61,"Optimization"],[38,0.70,"Loss"],[39,0.66,"Features"],[43,0.74,"Optimization"],[44,0.71,"Loss"]]
    .forEach(f=>attempts.push({exp:f[0],score:f[1],agent:f[2],state:"reverted"}));
  attempts.push({exp:45,score:0.91,agent:"Architecture",state:"flagged"});
  return {
    id:"vc", title:"Virtual Cell: perturbation response", short:"Virtual Cell", domain:"single-cell genomics",
    objective:"held-out Pearson r · expression after genetic perturbation", dir:"maximize", metric:"r",
    best:0.79, bestId:46, baseline:0.64, soloBest:0.66, expCount:46, budget:400, cost:47.3, workers:4,
    running:true, needsReview:true,
    agents:[
      {role:"Architecture",model:"qwen3.7-max",live:true,action:"drafting attention variant",contrib:0.16},
      {role:"Features",model:"qwen3.7-plus",live:true,action:"testing motif features",contrib:0.09},
      {role:"Loss",model:"qwen3.6-flash",live:false,action:"idle",contrib:0.05},
      {role:"Optimization",model:"qwen3.7-plus",live:true,action:"sweeping schedule",contrib:0.04},
      {role:"Reviewer",model:"qwen3.7-max",live:true,action:"auditing #45",contrib:0},
    ],
    attempts, disc,
    ledger:[
      row(46,46,"Architecture","qwen3.7-max","Deeper residual decoder (4 to 6 layers)",0.03,0.79,"kept",41,"14:22","- n_layers = 4\n+ n_layers = 6"),
      flaggedRow(),
      row(44,44,"Loss","qwen3.6-flash","Focal reweighting of rare perturbations",-0.01,0.71,"reverted",41,"13:50","- loss = mse(pred, y)\n+ loss = focal_mse(pred, y)"),
      row(43,43,"Optimization","qwen3.7-plus","EMA of weights, decay 0.999",0.0,0.74,"reverted",41,"13:34","+ ema = ExpMovingAvg(model, 0.999)"),
      row(41,41,"Features","qwen3.7-plus","TF-motif features from JASPAR",0.04,0.76,"kept",36,"13:10","+ motif = jaspar_scan(seq)\n+ x = cat([x, motif], -1)"),
      row(36,36,"Optimization","qwen3.7-plus","Cosine schedule + 2k warmup",0.04,0.72,"kept",29,"12:25","- step_lr(...)\n+ cosine(warmup=2000)"),
      row(29,29,"Architecture","qwen3.7-max","Share weights across cell types",0.05,0.68,"kept",22,"11:52","+ shared = TrunkEncoder()\n+ heads = per_celltype(shared)"),
      row(22,22,"Loss","qwen3.6-flash","Ranking loss on top-DE genes",0.04,0.63,"kept",15,"11:20","+ loss += rank_loss(pred, y, topk=50)"),
      row(15,15,"Architecture","qwen3.7-max","FiLM conditioning on dosage",0.04,0.59,"kept",9,"10:48","+ x = film(x, dosage_embed)"),
      row(9,9,"Features","qwen3.7-plus","Reactome pathway embeddings",0.05,0.55,"kept",4,"10:15","+ emb = reactome_embed(genes)\n+ x = x + proj(emb)"),
    ],
  };
}
function row(id,exp,agent,model,hyp,delta,score,state,builtOn,time,diff){
  return {id,exp,agent,model,hyp,delta,score,state,builtOn,time,diff,figNote:"r "+score.toFixed(2)};
}
// the "too good to be true" trial — carries the negotiation thread the room plays
function flaggedRow(){
  return {
    id:45,exp:45,agent:"Architecture",model:"qwen3.7-max",hyp:"Attention over gene-regulatory neighbors",
    delta:0.12,score:0.91,state:"flagged",builtOn:41,time:"14:07",
    diff:"+ class GRNAttention(nn.Module):\n+   # attends over k-NN in the\n+   # regulatory graph\n+ x = grn_attn(x, edges)",
    figNote:"r 0.91", robust:0.79,
    thread:[
      {role:"proposer",agent:"Architecture",text:"Attending over each gene's regulatory neighbors jumped held-out r to 0.91 — a 0.12 lift in one edit.",backchannels:[{agent:"Features",vibe:"impressed"},{agent:"Optimization",vibe:"curious"}]},
      {sys:"handraise",agent:"Reviewer",text:"raised a hand — wants the split checked before this can be kept"},
      {sys:"approve",agent:"Research Lead",text:"approved the Reviewer to speak"},
      {role:"critic",agent:"Reviewer",text:"0.91 primary against a robust re-split of 0.79 is a 0.12 gap on ~30 held-out genes. The regulatory graph is built from the same atlas the val set comes from — that reads as leakage, not signal.",backchannels:[{agent:"Loss",vibe:"concerned"},{agent:"Features",vibe:"skeptical"}]},
      {sys:"phase-start",intent:"probe",text:"Reviewer opened a PROBE — rebuild the graph from a held-out atlas and re-run before it can move the frontier"},
      {role:"proposer",agent:"Architecture",phase:true,text:"Held-out atlas: r falls to 0.81 — most of the 0.12 was leakage. The honest gain is +0.02, and that part holds.",backchannels:[{agent:"Reviewer",vibe:"supportive"}]},
      {sys:"phase-end",text:"probe closed — evidence pinned"},
      {role:"lead",agent:"Research Lead",verdict:"send-back",text:"SEND-BACK — keep the honest 0.81 that survives the held-out graph; the 0.91 doesn't move the frontier."},
    ],
  };
}
const mk = (o)=>Object.assign({agents:[],attempts:[],disc:[],ledger:[],budget:300,cost:0,bestId:0,soloBest:o.baseline},o);
export function seed(){
  const pf = mk({ id:"pf", title:"Protein contact map: long-range precision", short:"Protein contact map",
    domain:"structural biology", metric:"P@L/5", objective:"long-range contact precision (L/5)", dir:"maximize",
    best:0.74, baseline:0.66, soloBest:0.69, expCount:141, budget:500, cost:128.0, running:true, needsReview:false,
    agents:[{role:"Architecture",model:"qwen3.7-max",live:true,action:"triangle attention",contrib:0.05},
      {role:"Features",model:"qwen3.7-plus",live:true,action:"MSA depth sweep",contrib:0.04},
      {role:"Loss",model:"qwen3.6-flash",live:true,action:"focal on long-range",contrib:0.02},
      {role:"Optimization",model:"qwen3.7-plus",live:false,action:"idle",contrib:0.02},
      {role:"Reviewer",model:"qwen3.7-max",live:true,action:"nominal",contrib:0}],
    disc:[{exp:8,best:0.58,agent:"Features",label:null},{exp:40,best:0.64,agent:"Architecture",label:"axial attention"},
      {exp:90,best:0.70,agent:"Features",label:"deeper MSA"},{exp:141,best:0.74,agent:"Architecture",label:"triangle attention"}],
    attempts:[[8,0.58,"Features","kept"],[24,0.55,"Loss","reverted"],[40,0.64,"Architecture","kept"],[60,0.61,"Optimization","reverted"],
      [90,0.70,"Features","kept"],[115,0.67,"Loss","reverted"],[141,0.74,"Architecture","kept"]].map(a=>({exp:a[0],score:a[1],agent:a[2],state:a[3]})),
    bestId:141,
    ledger:[row(141,141,"Architecture","qwen3.7-max","Triangle self-attention on pair rep",0.04,0.74,"kept",90,"15:22","+ pair = tri_attn(pair)"),
      row(138,138,"Features","qwen3.7-plus","Deeper MSA (256 to 512)",0.02,0.70,"kept",90,"14:50","- msa_depth=256\n+ msa_depth=512"),
      row(132,132,"Loss","qwen3.6-flash","Focal on long-range bins",-0.01,0.67,"reverted",90,"14:18","+ w = focal(range_bin)")] });
  const sol = mk({ id:"sol", title:"Molecular solubility: ESOL logS", short:"Molecular solubility", domain:"cheminformatics",
    metric:"RMSE", objective:"RMSE on log-solubility", dir:"minimize", best:0.53, baseline:0.71, soloBest:0.66, expCount:220, budget:220, cost:61.0, running:false, needsReview:false });
  const rna = mk({ id:"rna", title:"RNA secondary structure: F1", short:"RNA structure", domain:"molecular biology",
    metric:"F1", objective:"base-pair F1 on held-out families", dir:"maximize", best:0.68, baseline:0.59, soloBest:0.61, expCount:180, budget:200, cost:44.0, running:false, needsReview:false });
  return { vc:seedVC(), pf, sol, rna };
}

// ---- the one figure: society frontier vs lone-agent, over experiments ----
export function frontierVals(st){
  const isMax = st.dir==="maximize"; let b=null; const out=[];
  [...(st.attempts||[])].filter(a=>a.state!=="flagged").sort((a,c)=>a.exp-c.exp).forEach(a=>{
    if(a.state==="kept"){ if(b===null || (isMax? a.score>b : a.score<b)) b=a.score; }
    if(b!==null) out.push(b);
  });
  return out.length? out : [st.baseline, st.best];
}
// the lone agent working alone: reaches soloBest and stalls — the gap is real, shown truthfully
export function soloVals(st, n){
  const isMax=st.dir==="maximize"; const start=st.baseline, end=st.soloBest ?? st.baseline;
  n = Math.max(6, n||10); const out=[];
  for(let i=0;i<n;i++){ const t=i/(n-1); const e=1-Math.pow(1-t,2.2); // saturating: fast then plateau
    out.push(+(start + (end-start)*e).toFixed(3)); }
  return out;
}
export function gain(st){ return st.dir==="maximize" ? +(st.best-st.soloBest).toFixed(2) : +(st.soloBest-st.best).toFixed(2); }

// ---- the live simulation: the society keeps working while you watch ----
export function tick(studies, tid, counter){
  const st = { ...studies[tid] };
  if(!st.running || !st.attempts) return { studies, counter };
  const live = (st.agents||[]).filter(a=>a.live && a.role!=="Reviewer"); if(!live.length) return { studies, counter };
  const agent = live[counter % live.length].role;
  const model = (st.agents.find(a=>a.role===agent)||{}).model || "qwen3.7-plus";
  const pool = HYP[agent] || ["refine the model"]; const hyp = pool[counter % pool.length];
  const isMax = st.dir==="maximize"; const roll = Math.random(); const improves = roll < 0.3;
  const capped = isMax ? st.best>=0.86 : st.best<=0.2;
  const delta = improves ? +(0.004 + Math.random()*0.014).toFixed(3) : (roll<0.55 ? 0 : -(+(0.005+Math.random()*0.02).toFixed(3)));
  const id = (st.ledger[0]? st.ledger[0].id : st.expCount) + 1; const newExp = st.expCount + 1;
  let best=st.best, bestId=st.bestId, score;
  if(improves && !capped){ best = isMax? +(st.best+delta).toFixed(3) : +(st.best-delta).toFixed(3); bestId=id; score=best; }
  else { score = isMax? +(st.best-0.02-Math.random()*0.1).toFixed(3) : +(st.best+0.02+Math.random()*0.1).toFixed(3); }
  const state = (improves && !capped) ? "kept" : "reverted";
  const d = new Date(); const time = ("0"+d.getHours()).slice(-2)+":"+("0"+d.getMinutes()).slice(-2);
  const r = { id, exp:newExp, agent, model, hyp:hyp.charAt(0).toUpperCase()+hyp.slice(1),
    delta: state==="kept"? delta : -Math.abs(delta||0.01), score, state, builtOn: st.bestId||0, time,
    diff:"# "+agent.toLowerCase()+" edit\n+ "+hyp, figNote: st.metric+" "+best.toFixed(2) };
  st.attempts = [...st.attempts, {exp:newExp,score,agent,state}].slice(-90);
  st.ledger = [r, ...st.ledger].slice(0,30);
  st.expCount = newExp; st.best=best; st.bestId=bestId; st.cost = +(st.cost + 0.6 + Math.random()*1.2).toFixed(2);
  st.agents = st.agents.map(a=> a.role===agent ? {...a, action:hyp, contrib:+(a.contrib+(state==="kept"?delta:0)).toFixed(2)} : a);
  if(state==="kept" && Math.abs(delta)>=0.01) st.disc = [...st.disc, {exp:newExp,best,agent,label:hyp.split(" ").slice(0,3).join(" ")}];
  return { studies:{ ...studies, [tid]:st }, counter: counter+1 };
}
