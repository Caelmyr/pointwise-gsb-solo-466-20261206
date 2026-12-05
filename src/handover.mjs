// Dye Gate — two rear-mark handover ticket domain.
// Pure logic (no DOM): a ticket is its own ledger issued from a freshly mounted
// Marsh. Every capture is a real frame produced by the shared camera engine; the
// certificate keeps frozen snapshots so later aiming or cassette changes can
// never replace the evidence.
import {address, box, width} from './stock.mjs';
import {mount, step} from './camera.mjs';

export const TICKET_VERSION = 'dye-gate-handover-v1';
export const TICKET_DOC_KIND = 'dye-gate-ticket-doc';
export const CERT_VERSION = 'dye-gate-cert-v1';
export const MAX_PHOTOS_PER_HANDOVER = 2;
export const MAX_DISTINCT_PINS = 2;

// A and B are permanently bound to this piece's original rear coordinates.
export const MARK_COORDS = Object.freeze({
  A: Object.freeze({x:2, y:1}),
  B: Object.freeze({x:4, y:2}),
});
export const MARK_LABELS = Object.freeze(['A', 'B']);
const ORIGINAL_FRONT = Object.freeze([...box('marsh').front]);
const OWN_CASSETTE = 'marsh';

// The two canonical, genuinely executable arrangements the foreman chooses
// between. Each recipe only dispatches real bench operations.
export const PLANS = Object.freeze([
  Object.freeze({
    id:'pin-min',
    order:1,
    title:'少碰前针 · 两张斜照',
    tag:'0 颗前针',
    summary:'方向 +1 的原照在原格 (2,1) 读到 A；方向 −1 的原照在原格 (4,2) 读到 B。前针一颗不拔，固定中栅原样保留。',
    sacrifice:'牺牲照片数：要用 2 张原照、两个实方向；换来全程不碰任何前针。',
    photoCount:2,
    distinctPins:0,
    directions:Object.freeze([1,-1]),
    recipe:Object.freeze([
      Object.freeze({kind:'aim', direction:1}),
      Object.freeze({kind:'expose'}),
      Object.freeze({kind:'aim', direction:-1}),
      Object.freeze({kind:'expose'}),
    ]),
    fit:Object.freeze({
      byDirection:Object.freeze({'1':'A', '-1':'B'}),
      pinsTouched:Object.freeze([]),
    }),
  }),
  Object.freeze({
    id:'photo-min',
    order:2,
    title:'少用原照片 · 一张直照',
    tag:'1 张原照',
    summary:'拔下本盒挡在直路 d=0 上的两颗原前针 (2,1) 与 (4,2)，再以方向 0 拍一张原照，同一张里在原格 (2,1) 读到 A、(4,2) 读到 B；曝光后把两颗针装回。',
    sacrifice:'牺牲前针接触：只用 1 张原照，但实际拔过 2 颗不同前针（达到本单上限）；拔后装回仍记为实际碰过。',
    photoCount:1,
    distinctPins:2,
    directions:Object.freeze([0]),
    recipe:Object.freeze([
      Object.freeze({kind:'peg', x:2, y:1}),
      Object.freeze({kind:'peg', x:4, y:2}),
      Object.freeze({kind:'aim', direction:0}),
      Object.freeze({kind:'expose'}),
      Object.freeze({kind:'peg', x:2, y:1}),
      Object.freeze({kind:'peg', x:4, y:2}),
    ]),
    fit:Object.freeze({
      byDirection:Object.freeze({'0':'AB'}),
      pinsTouched:Object.freeze(['2:1','4:2']),
    }),
  }),
]);

export const planById = id => PLANS.find(plan => plan.id === id) ?? null;

const clone = value => JSON.parse(JSON.stringify(value));
export function deepFreeze(value){
  if(value && typeof value === 'object' && !Object.isFrozen(value)){
    Object.freeze(value);
    for(const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

let issueCounter = 0;
export function issueTicket(options = {}){
  const cassette = options.cassette ?? OWN_CASSETTE;
  if(cassette !== OWN_CASSETTE){
    throw new RangeError('本次交接件只从刚装好的 Marsh 发出；Cinder 须另立相别档案。');
  }
  issueCounter += 1;
  const now = options.now ?? new Date().toISOString();
  const ticketId = options.ticketId ?? `HG-${now.replace(/[^0-9]/g,'').slice(0,14)}-${String(issueCounter).padStart(2,'0')}`;
  // The ticket IS a camera state, so the shared detector/panel can render it
  // directly. It starts exactly like a freshly mounted Marsh roll.
  return {
    version:TICKET_VERSION,
    kind:'dye-gate-ticket',
    ticketId,
    issuedAt:now,
    cassette:OWN_CASSETTE,
    ...mount(OWN_CASSETTE),
    activeRun:null,
    runs:[],
    certificates:[],
    choiceCertId:null,
    dossierRef:options.dossierRef ?? null,
  };
}

export function beginRun(ticket, planId){
  const plan = planById(planId);
  if(!plan) throw new RangeError('Choose one of the two real arrangements.');
  if(ticket.activeRun) throw new RangeError('Finish the current arrangement run before starting the other.');
  const runId = `RUN-${String(ticket.runs.length + 1).padStart(2,'0')}-${plan.id}`;
  return {
    ...ticket,
    activeRun:{
      runId,
      planId,
      startedEventSeq:ticket.events.length,
      photoNumbers:[],
      pinKeys:[],
      pinTimeline:[],
    },
  };
}

// Same physical step engine as the ordinary bench, plus ticket run bookkeeping.
export function ticketStep(ticket, event){
  const before = ticket;
  const next = step(ticket, event);
  let activeRun = ticket.activeRun ? {
    ...ticket.activeRun,
    photoNumbers:[...ticket.activeRun.photoNumbers],
    pinKeys:[...ticket.activeRun.pinKeys],
    pinTimeline:[...ticket.activeRun.pinTimeline],
  } : null;
  if(event.kind === 'peg' && activeRun){
    const key = address(event.x, event.y);
    const action = before.front.includes(key) ? 'pull' : 'reinstall';
    activeRun.pinTimeline.push({seq:next.events.length, key, action});
    if(action === 'pull' && !activeRun.pinKeys.includes(key)) activeRun.pinKeys.push(key);
  }
  if(event.kind === 'expose' && activeRun){
    const number = next.frames.length;
    if(!activeRun.photoNumbers.includes(number)) activeRun.photoNumbers.push(number);
  }
  return {...next, activeRun};
}

export function endRun(ticket){
  if(!ticket.activeRun) throw new RangeError('No arrangement run is in progress.');
  const run = {...ticket.activeRun, endedEventSeq:ticket.events.length};
  return {...ticket, activeRun:null, runs:[...ticket.runs, run]};
}

export function latestRun(ticket, planId = null){
  const runs = planId ? ticket.runs.filter(run => run.planId === planId) : ticket.runs;
  return runs[runs.length - 1] ?? null;
}

// Authoritative pin timeline derived from the raw event log (works across
// save/reopen and outside guided runs).
export function pinTimelineFromEvents(events, initialFront = ORIGINAL_FRONT){
  const installed = new Set(initialFront);
  const timeline = [];
  events.forEach((event, index) => {
    if(event.kind !== 'peg') return;
    const key = address(event.x, event.y);
    const action = installed.has(key) ? 'pull' : 'reinstall';
    if(action === 'pull') installed.delete(key); else installed.add(key);
    timeline.push({seq:index + 1, key, action});
  });
  return timeline;
}

export function pinAccount(timeline){
  const byKey = new Map();
  for(const entry of timeline){
    const account = byKey.get(entry.key) ?? {key:entry.key, pulls:0, reinstalls:0, touched:false, events:[]};
    if(entry.action === 'pull'){ account.pulls += 1; account.touched = true; }
    else account.reinstalls += 1;
    account.events.push({...entry});
    byKey.set(entry.key, account);
  }
  const pins = [...byKey.values()].sort((a,b) => a.key.localeCompare(b.key, 'en'));
  return {
    originalFront:[...ORIGINAL_FRONT],
    pins,
    distinctTouched:pins.filter(pin => pin.touched).map(pin => pin.key),
    totalPulls:pins.reduce((sum,pin) => sum + pin.pulls, 0),
    totalReinstalls:pins.reduce((sum,pin) => sum + pin.reinstalls, 0),
    rule:'Pulling and reinstalling still counts as physical contact; the touched set is never cleared.',
  };
}

function readingOf(frame, mark, ray){
  const coordinate = MARK_COORDS[mark];
  return {
    mark,
    coordinate:{x:coordinate.x, y:coordinate.y},
    photoId:`P${String(frame.number).padStart(2,'0')}`,
    photoNumber:frame.number,
    cassette:frame.cassette,
    direction:frame.direction,
    detectorCell:{x:ray.x, y:ray.y},
    hit:ray.hit,
    countsAsRear:ray.hit === 'rear' && ray.mark === mark,
    firstBlockAt:ray.at === null ? null : {x:ray.at, y:ray.y},
    path:{frontX:ray.front, middleX:ray.middle, rearX:ray.x},
    frontAtExposure:[...frame.front],
  };
}

// Scan one frozen frame for every appearance of a label. A ray stopped at the
// first front/middle piece carries no mark, so blocked original cells can never
// be counted as a rear impression.
export function readingsForMark(frame, mark){
  return frame.rays
    .filter(ray => ray.mark === mark)
    .map(ray => readingOf(frame, mark, ray));
}

function check(id, ok, detail){ return {id, ok:Boolean(ok), detail}; }

// Generic compliance audit for a chosen set of ticket photos belonging to one
// arrangement run. Enforces every hard rule from the handover brief.
export function auditHandover(ticket, photoNumbers, runPinTimeline = []){
  const checks = [];
  const numbers = [...new Set(photoNumbers)].sort((a,b) => a - b);
  const frames = numbers.map(number => ticket.frames[number - 1] ?? null);
  checks.push(check('photos-resolve', frames.every(Boolean) && numbers.length > 0,
    `选用原照编号 ${numbers.join(', ') || '（无）'}`));
  checks.push(check('max-two-photos', numbers.length >= 1 && numbers.length <= MAX_PHOTOS_PER_HANDOVER,
    `本安排用 ${numbers.length} 张原照；一次交接最多 ${MAX_PHOTOS_PER_HANDOVER} 张。`));
  checks.push(check('own-cassette-only', frames.every(frame => frame && frame.cassette === OWN_CASSETTE),
    '每张照必须是本工单 Marsh 的真实曝光；别盒照片不计。'));
  checks.push(check('one-direction-per-photo', frames.every(frame => frame && [-1,0,1].includes(frame.direction)),
    '每张照只使用一个实方向。'));

  const readings = {A:[], B:[]};
  for(const frame of frames){
    if(!frame) continue;
    for(const mark of MARK_LABELS){
      readings[mark].push(...readingsForMark(frame, mark).filter(item => item.countsAsRear));
    }
  }
  const covered = {A:readings.A.length > 0, B:readings.B.length > 0};
  checks.push(check('mark-A-really-photographed', covered.A,
    covered.A ? `A 原底坐标 (2,1) 由 ${readings.A.map(r => `${r.photoId} 格(${r.detectorCell.x},${r.detectorCell.y}) d=${r.direction}`).join('；')} 读到`
              : '没有任何合规原照在 rear 层读到 A；被首挡的原格不计。'));
  checks.push(check('mark-B-really-photographed', covered.B,
    covered.B ? `B 原底坐标 (4,2) 由 ${readings.B.map(r => `${r.photoId} 格(${r.detectorCell.x},${r.detectorCell.y}) d=${r.direction}`).join('；')} 读到`
              : '没有任何合规原照在 rear 层读到 B；被首挡的原格不计。'));
  checks.push(check('same-mark-counts-once', true,
    '同一底印在两张照里重复出现只抵一枚；覆盖按 A/B 标去重。'));

  const account = pinAccount(runPinTimeline);
  checks.push(check('max-two-distinct-pins', account.distinctTouched.length <= MAX_DISTINCT_PINS,
    `本安排实际拔过 ${account.distinctTouched.length} 颗不同前针（${account.distinctTouched.join(', ') || '无'}）；上限 ${MAX_DISTINCT_PINS} 颗。`));
  checks.push(check('original-front-pins-only',
    account.pins.every(pin => ORIGINAL_FRONT.includes(pin.key)),
    '可拔的只有 Marsh 原有的四颗前针；固定中栅不在拔针账内。'));

  const ok = checks.every(item => item.ok);
  return {ok, checks, readings, pinAccount:account, photoNumbers:numbers};
}

// Plan-specific shape check: the evidence must match the canonical trade-off
// recipe (direction/mark/pin profile), while generic rules still apply.
export function fitPlan(ticket, run, plan){
  const audit = auditHandover(ticket, run.photoNumbers, run.pinTimeline);
  const details = [];
  let ok = audit.ok;
  const frames = run.photoNumbers.map(n => ticket.frames[n - 1]).filter(Boolean);
  if(plan.id === 'pin-min'){
    const a = audit.readings.A.find(r => r.direction === 1 && r.frontAtExposure.length === ORIGINAL_FRONT.length
      && ORIGINAL_FRONT.every(k => r.frontAtExposure.includes(k)));
    const b = audit.readings.B.find(r => r.direction === -1 && r.frontAtExposure.length === ORIGINAL_FRONT.length
      && ORIGINAL_FRONT.every(k => r.frontAtExposure.includes(k)));
    const noPins = audit.pinAccount.distinctTouched.length === 0;
    details.push(check('pin-min-A-d+1-original-pins', Boolean(a), a ? 'A 来自 d=+1 原照且曝光时四颗前针全部在位' : '缺少 d=+1、前针原装在位的 A 证据'));
    details.push(check('pin-min-B-d-1-original-pins', Boolean(b), b ? 'B 来自 d=−1 原照且曝光时四颗前针全部在位' : '缺少 d=−1、前针原装在位的 B 证据'));
    details.push(check('pin-min-zero-contact', noPins, noPins ? '本安排拔针账为空' : `本安排触碰了 ${audit.pinAccount.distinctTouched.join(',')}，属于另一工况`));
    ok = ok && details.every(c => c.ok) && frames.length === 2;
  }
  if(plan.id === 'photo-min'){
    const one = frames.length === 1 && frames[0].direction === 0;
    const both = audit.readings.A.length > 0 && audit.readings.B.length > 0;
    const exposedWithout = ['2:1','4:2'].every(key => !frames[0]?.front.includes(key));
    const touched = audit.pinAccount.distinctTouched.join(',') === '2:1,4:2';
    details.push(check('photo-min-one-d0-photo', one, one ? '仅一张方向 0 原照' : '需要恰好一张 d=0 原照'));
    details.push(check('photo-min-both-marks-in-frame', both, both ? '同一张照同时读到 A、B' : '单照未同时拍到 A、B'));
    details.push(check('photo-min-pins-out-at-exposure', exposedWithout, exposedWithout ? '曝光时 (2,1)、(4,2) 已不在位' : '曝光时两颗挡路前针未全部拔出'));
    details.push(check('photo-min-exact-two-pins', touched, touched ? '实际拔过且仅拔过 (2,1)、(4,2)' : `拔针账为 ${audit.pinAccount.distinctTouched.join(',') || '空'}`));
    ok = ok && details.every(c => c.ok);
  }
  return {ok, audit, checks:[...audit.checks, ...details]};
}

function snapshotFrame(frame){
  return clone({
    photoId:`P${String(frame.number).padStart(2,'0')}`,
    number:frame.number,
    cassette:frame.cassette,
    direction:frame.direction,
    front:[...frame.front],
    rays:frame.rays,
  });
}

// Build the sealed handover certificate for one executed run/plan. The
// certificate owns its own frozen photo copies; later state changes cannot
// mutate them.
export function buildCertificate(ticket, run, plan){
  const fit = fitPlan(ticket, run, plan);
  if(!fit.ok){
    const failed = fit.checks.filter(c => !c.ok).map(c => c.detail).join('；');
    throw new RangeError(`该安排尚未合规，不能出交接证：${failed}`);
  }
  const photos = run.photoNumbers.map(n => snapshotFrame(ticket.frames[n - 1]));
  const marks = MARK_LABELS.map(mark => ({
    label:mark,
    coordinate:{...MARK_COORDS[mark]},
    rule:'底印始终连着本件原底坐标，不随读取方向或铺带位置移动。',
    readings:photos.flatMap((photo, order) => photo.rays
      .filter(ray => ray.mark === mark)
      .map(ray => readingOf({...photo, number:photo.number}, mark, ray))),
  }));
  const runAccount = pinAccount(run.pinTimeline);
  const fullAccount = pinAccount(pinTimelineFromEvents(ticket.events));
  const certificate = deepFreeze({
    kind:'dye-gate-handover-certificate',
    version:CERT_VERSION,
    certificateId:`CERT-${ticket.ticketId}-${plan.id}`,
    ticketId:ticket.ticketId,
    issuedAt:ticket.issuedAt,
    certifiedAt:new Date().toISOString(),
    cassette:OWN_CASSETTE,
    cassetteLabel:'Marsh',
    plan:{
      id:plan.id,
      title:plan.title,
      tag:plan.tag,
      summary:plan.summary,
      sacrifice:plan.sacrifice,
      photoCount:plan.photoCount,
      distinctPins:plan.distinctPins,
      directions:[...plan.directions],
    },
    runId:run.runId,
    photos,
    marks,
    pinAccount:runAccount,
    ticketWidePinAccount:fullAccount,
    compliance:fit.checks,
    discriminationRef:ticket.dossierRef ?? null,
    seal:'frozen-snapshot: subsequent aiming or cassette remounts cannot replace these photos',
  });
  return certificate;
}

export function sealCertificate(ticket, runId, planId){
  const plan = planById(planId);
  const run = ticket.runs.find(item => item.runId === runId);
  if(!plan) throw new RangeError('Unknown arrangement.');
  if(!run) throw new RangeError('The arrangement has not been executed and ended.');
  const certificate = buildCertificate(ticket, run, plan);
  const next = {
    ...ticket,
    certificates:[...ticket.certificates, certificate],
    choiceCertId:ticket.choiceCertId ?? certificate.certificateId,
  };
  return {ticket:next, certificate};
}

export function chooseCertificate(ticket, certificateId){
  if(!ticket.certificates.some(cert => cert.certificateId === certificateId)){
    throw new RangeError('Choose a certificate that belongs to this ticket.');
  }
  return {...ticket, choiceCertId:certificateId};
}

// ---- Persistence (action replay, same discipline as the ordinary roll) ----
export function ticketDocument(ticket){
  return {
    version:TICKET_VERSION,
    kind:TICKET_DOC_KIND,
    ticketId:ticket.ticketId,
    issuedAt:ticket.issuedAt,
    cassette:ticket.cassette,
    actions:ticket.events,
    activeRun:ticket.activeRun ? clone(ticket.activeRun) : null,
    runs:clone(ticket.runs),
    certificates:clone(ticket.certificates),
    choiceCertId:ticket.choiceCertId,
    dossierRef:ticket.dossierRef,
  };
}

export function saveTicket(ticket){
  return JSON.stringify(ticketDocument(ticket), null, 2) + '\n';
}

function assertCertificateMatches(ticket, cert){
  for(const snap of cert.photos){
    const replayed = ticket.frames[snap.number - 1];
    if(!replayed) throw new RangeError(`交接证原照 P${snap.number} 在回放记录中缺失。`);
    const a = JSON.stringify({cassette:snap.cassette, direction:snap.direction, front:snap.front, rays:snap.rays});
    const b = JSON.stringify({cassette:replayed.cassette, direction:replayed.direction, front:replayed.front, rays:replayed.rays});
    if(a !== b) throw new RangeError(`交接证 ${cert.certificateId} 的原照 P${snap.number} 与动作回放不一致，拒绝替换。`);
  }
}

export function reopenTicket(text){
  if(typeof text !== 'string' || text.length > 500000){
    throw new RangeError('Choose an intact Dye Gate handover ticket (under 500 KB).');
  }
  let doc;
  try{ doc = JSON.parse(text); } catch { throw new RangeError('Choose an intact Dye Gate handover ticket.'); }
  if(doc?.version !== TICKET_VERSION || doc.kind !== TICKET_DOC_KIND
    || !Array.isArray(doc.actions) || doc.actions.length > 128){
    throw new RangeError('Choose an intact Dye Gate handover ticket.');
  }
  if(doc.cassette !== OWN_CASSETTE) throw new RangeError('This handover ticket is for Marsh only.');
  let ticket = issueTicket({ticketId:doc.ticketId, issuedAt:doc.issuedAt, dossierRef:doc.dossierRef ?? null});
  for(const event of doc.actions) ticket = ticketStep(ticket, event);
  ticket.runs = Array.isArray(doc.runs) ? doc.runs : [];
  ticket.activeRun = doc.activeRun ?? null;
  ticket.certificates = Array.isArray(doc.certificates) ? doc.certificates.map(deepFreeze) : [];
  ticket.choiceCertId = doc.choiceCertId ?? null;
  for(const cert of ticket.certificates) assertCertificateMatches(ticket, cert);
  return ticket;
}

// Stable short fingerprint used by external record indexes (browser uses crypto
// when available; this is only a deterministic content checksum fallback).
export function frameFingerprint(frame){
  const text = JSON.stringify(frame.rays);
  let hash = 2166136261;
  for(let i = 0; i < text.length; i += 1){
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8,'0')}`;
}

export {width};
