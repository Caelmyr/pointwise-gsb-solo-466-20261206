import {address,box,width,height} from './stock.mjs';
import {frameAt,marks,mount,step} from './camera.mjs';
import {raster,raysCsv} from './records.mjs';
import {save,reopen} from './archive.mjs';
import {ticketStep} from './handover.mjs';

const element=id=>document.getElementById(id);
const board=element('detector');
const canvas=element('native');
// The private roll is the original bench ledger (Save roll / Open roll).
// A handover ticket can temporarily drive the very same detector and controls
// through ticketStep; the private roll state is kept aside and never touched
// by ticket operations.
let rollState=mount();
let state=rollState;
let selected=0;
let point=[3,1];
let benchStepper=step;
let sessionKind='roll';

function activeFrame(){
  return selected?state.frames[selected-1]:frameAt(state);
}

function markText(frame){
  const found=marks(frame);
  return found.length?'Rear marks '+found.map(({mark,x,y})=>`${mark} (${x}, ${y})`).join(' · '):'No rear marks';
}

function emitChange(){
  window.dispatchEvent(new CustomEvent('dyegate:bench-change',{detail:{kind:sessionKind,state}}));
}

function draw(){
  element('cassette').value=state.id;
  element('direction').value=state.direction;
  element('cassette').disabled=sessionKind==='ticket';
  element('mount').disabled=sessionKind==='ticket';
  element('front-pins').replaceChildren(...box(state.id).front.map(key=>{
    const [x,y]=key.split(':').map(Number);
    const button=document.createElement('button');
    button.dataset.peg=`${x}:${y}`;
    const present=state.front.includes(key);
    button.textContent=`${x}, ${y} · ${present?'in':'out'}`;
    button.setAttribute('aria-pressed',String(present));
    button.addEventListener('click',()=>act({kind:'peg',x,y}));
    return button;
  }));
  element('pulls').textContent=state.everPulled.length;
  const frame=activeFrame();
  const context=canvas.getContext('2d');
  context.putImageData(new ImageData(raster(frame),width,height),0,0);
  board.replaceChildren(...frame.rays.map(ray=>{
    const button=document.createElement('button');
    button.dataset.cell=address(ray.x,ray.y);
    button.dataset.hit=ray.hit;
    if(ray.mark)button.dataset.mark=ray.mark;
    button.textContent=ray.mark??({front:'F',middle:'M',empty:'·',edge:'×'})[ray.hit];
    button.setAttribute('aria-label',`Detector ${ray.x}, ${ray.y}`);
    button.setAttribute('aria-pressed',String(ray.x===point[0] && ray.y===point[1]));
    button.addEventListener('click',()=>{point=[ray.x,ray.y];draw();buttonAfterDraw(ray.x,ray.y)?.focus();});
    return button;
  }));
  element('frame-list').replaceChildren(new Option('Live detector','0'),...state.frames.map(item=>new Option(`Photo ${item.number} · ${signed(item.direction)}`,String(item.number))));
  element('frame-list').value=selected;
  element('marks').textContent=markText(frame);
  const ray=frame.rays[point[0]+point[1]*width];
  const label={front:`Front pin at (${ray.at}, ${ray.y})`,middle:`Middle screen at (${ray.at}, ${ray.y})`,rear:`Rear mark ${ray.mark}`,empty:'Clear path',edge:'Outside the frame'}[ray.hit];
  element('at-ray').textContent=`(${ray.x}, ${ray.y}) · ${label}`;
  element('ray-path').textContent=`Front x ${ray.front} · Middle x ${ray.middle} · Rear x ${ray.x}`;
  element('export-png').disabled=!selected;
  element('export-csv').disabled=!selected;
}

const buttonAfterDraw=(x,y)=>board.querySelector(`[data-cell="${address(x,y)}"]`);
const signed=value=>value>0?`+${value}`:String(value);

function message(text){
  const node=element('message');
  node.textContent=text;
  node.classList.remove('error');
}

function act(entry){
  try{
    state=benchStepper(state,entry);
    if(sessionKind==='roll') rollState=state;
    selected=entry.kind==='expose'?state.frames.length:0;
    message(entry.kind==='expose'?`Photo ${selected} exposed.`:'');
    draw();
    emitChange();
  }catch(error){message(error.message);}
}

function download(name,blob){
  const node=document.createElement('a');
  const url=URL.createObjectURL(blob);
  node.href=url;node.download=name;node.hidden=true;
  document.body.append(node);
  node.click();
  node.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1200);
}

const frameName=ext=>`dye-gate-photo-${selected}.${ext}`;
element('mount').addEventListener('click',()=>{state=mount(element('cassette').value);if(sessionKind==='roll')rollState=state;selected=0;message('Cassette mounted.');draw();emitChange();});
element('direction').addEventListener('change',event=>act({kind:'aim',direction:Number(event.target.value)}));
element('capture').addEventListener('click',()=>act({kind:'expose'}));
element('frame-list').addEventListener('change',event=>{selected=Number(event.target.value);draw();});
element('save').addEventListener('click',()=>download('dye-gate-roll.json',new Blob([save(state)],{type:'application/json'})));
element('open').addEventListener('change',async event=>{
  const file=event.target.files[0];
  if(!file)return;
  try{
    if(file.size>20000) throw new RangeError('Choose a Dye Gate roll under 20 KB.');
    rollState=state=reopen(await file.text());
    sessionKind='roll'; benchStepper=step;
    selected=state.frames.length;draw();message('Roll opened.');emitChange();
  }catch(error){message(error.message);}
  finally{event.target.value='';}
});
element('export-png').addEventListener('click',()=>{const name=frameName('png');canvas.toBlob(data=>download(name,data),'image/png');});
element('export-csv').addEventListener('click',()=>download(frameName('csv'),new Blob([raysCsv(activeFrame())],{type:'text/csv'})));

// ---- Bridge used by the handover / discrimination / shift panels ----
function useRollSession(){
  sessionKind='roll';
  benchStepper=step;
  state=rollState;
  selected=0;
  draw();
  emitChange();
}
function attachTicket(ticket){
  sessionKind='ticket';
  benchStepper=ticketStep;
  state=ticket;
  selected=ticket.frames.length;
  draw();
  emitChange();
}
// Push a ticket update that only changes bookkeeping (run ended, certificate
// sealed, reopened document) without going through a camera event.
function syncTicket(next){
  if(sessionKind!=='ticket'){ attachTicket(next); return; }
  state=next;
  draw();
  emitChange();
}
function mountCassette(id){
  rollState=mount(id);
  if(sessionKind==='roll') state=rollState;
  selected=0;
  draw();
  emitChange();
}
const benchApi={
  act,
  draw,
  useRollSession,
  attachTicket,
  syncTicket,
  mountCassette,
  setPoint(x,y){point=[x,y];draw();},
  getPoint:()=>[...point],
  getActiveFrame:activeFrame,
  getState:()=>state,
  getRollState:()=>rollState,
  sessionKind:()=>sessionKind,
};
window.DyeGateBench=benchApi;
window.dispatchEvent(new CustomEvent('dyegate:ready',{detail:benchApi}));
draw();
