// Dye Gate — receiving shift bench (接班台).
// The same Marsh cassette and the same two physical rear marks A=(2,1),
// B=(4,2) arrive correctly handed over; the points must never be moved.
// The shift bench independently reads six real open slots per real card.
// A continuous band from A to B may only step orthogonally between adjacent
// real open slots, uses every real open slot exactly once, and must end at B
// (no reaching B early and going back).
import {address, width, height} from './stock.mjs';

export const SHIFT_VERSION = 'dye-gate-shift-v1';
export const SHIFT_DOC_KIND = 'dye-gate-shift-record';
export const A = Object.freeze({x:2, y:1});
export const B = Object.freeze({x:4, y:2});
export const A_KEY = address(A.x, A.y); // '2:1'
export const B_KEY = address(B.x, B.y); // '4:2'

// Common open cells of the two real cards, in the brief's own order:
// A, B, (2,2), (3,2), (3,1).
export const COMMON_OPEN_KEYS = Object.freeze(['2:1', '4:2', '2:2', '3:2', '3:1']);
// Row-major presentation order of the same five cells.
export const COMMON_ROW_MAJOR = Object.freeze(['2:1', '3:1', '2:2', '3:2', '4:2']);
export const EAST_EXTRA = '4:1';  // real card one keeps this open
export const WEST_EXTRA = '1:1';  // real card two replaces (4,1) with this
export const PENDING_KEYS = Object.freeze(['1:1', '4:1']);

export function keyXY(key){
  const [x, y] = key.split(':').map(Number);
  return {x, y};
}
export function isAdjacent(a, b){
  const p = keyXY(a), q = keyXY(b);
  return Math.abs(p.x - q.x) + Math.abs(p.y - q.y) === 1;
}

function statusMap(openKeys, pendingKeys = []){
  const map = {};
  const open = new Set(openKeys);
  const pending = new Set(pendingKeys);
  for(let y = 0; y < height; y += 1){
    for(let x = 0; x < width; x += 1){
      const key = address(x, y);
      map[key] = open.has(key) ? 'open' : pending.has(key) ? 'pending' : 'closed';
    }
  }
  return Object.freeze(map);
}

const eastOpen = Object.freeze([...COMMON_ROW_MAJOR, EAST_EXTRA].sort((a,b)=>{
  const p=keyXY(a),q=keyXY(b); return p.y-q.y || p.x-q.x;
}));
const westOpen = Object.freeze([...COMMON_ROW_MAJOR, WEST_EXTRA].sort((a,b)=>{
  const p=keyXY(a),q=keyXY(b); return p.y-q.y || p.x-q.x;
}));

export const SLOT_CARDS = Object.freeze({
  east:Object.freeze({
    id:'card-east',
    label:'实卡一 · 共同五槽 + (4,1)',
    kind:'real',
    openKeys:eastOpen,
    pendingKeys:Object.freeze([]),
    statuses:statusMap(eastOpen),
  }),
  west:Object.freeze({
    id:'card-west',
    label:'实卡二 · 把 (4,1) 换成 (1,1)',
    kind:'real',
    openKeys:westOpen,
    pendingKeys:Object.freeze([]),
    statuses:statusMap(westOpen),
  }),
  missing:Object.freeze({
    id:'card-missing',
    label:'缺读卡 · (1,1) 与 (4,1) 均待读，恰有一格实开',
    kind:'missing',
    openKeys:COMMON_ROW_MAJOR,
    pendingKeys:PENDING_KEYS,
    statuses:statusMap(COMMON_ROW_MAJOR, PENDING_KEYS),
    exactlyOneOpenOf:Object.freeze([...PENDING_KEYS]),
  }),
});

// The actual pave-able route on real card one, derived by the solver below.
export const CANONICAL_EAST_PATH = Object.freeze([
  A_KEY, '2:2', '3:2', '3:1', EAST_EXTRA, B_KEY,
]);

export function adjacentOpenKeys(key, openSet){
  const {x, y} = keyXY(key);
  return [[x+1,y],[x-1,y],[x,y+1],[x,y-1]]
    .map(([nx, ny]) => address(nx, ny))
    .filter(k => openSet.has(k));
}

// Hamiltonian A→B band over an explicit resolved open set. Every slot used
// exactly once; B may only be entered as the final cell.
export function solveBand(openKeys){
  const open = new Set(openKeys);
  if(!open.has(A_KEY) || !open.has(B_KEY)){
    return {ok:false, path:null, reason:'端点 A 或 B 不在实开集合中。'};
  }
  const total = open.size;
  const path = [A_KEY];
  const used = new Set([A_KEY]);
  const dfs = current => {
    if(path.length === total) return current === B_KEY;
    for(const next of adjacentOpenKeys(current, open)){
      if(used.has(next)) continue;
      // Never reach B before the band is complete.
      if(next === B_KEY && path.length + 1 < total) continue;
      used.add(next);
      path.push(next);
      if(dfs(next)) return true;
      path.pop();
      used.delete(next);
    }
    return false;
  };
  if(dfs(A_KEY)) return {ok:true, path:[...path]};
  return {ok:false, path:null, reason:diagnoseImpossibility(openKeys)};
}

// Concrete physical-slot reasons a card cannot carry the band.
export function diagnoseImpossibility(openKeys){
  const open = new Set(openKeys);
  const degrees = new Map();
  for(const key of open){
    degrees.set(key, adjacentOpenKeys(key, open).length);
  }
  const leaves = [...degrees.entries()].filter(([,degree]) => degree === 1).map(([key]) => key);
  const badLeaves = leaves.filter(key => key !== A_KEY && key !== B_KEY);
  const reasons = [];
  for(const key of badLeaves){
    const only = adjacentOpenKeys(key, open)[0] ?? null;
    const {x, y} = keyXY(key);
    const neighbor = only ? `唯一相邻实开槽 ${only} (${keyXY(only).x},${keyXY(only).y})` : '没有相邻实开槽';
    reasons.push({
      code:'leaf-slot-must-be-endpoint',
      cell:{key, x, y},
      degree:1,
      onlyNeighbor:only ? keyXY(only) : null,
      text:`实开槽 (${x},${y}) 是死端：${neighbor}。连续带要求每个实开槽恰用一次且端点固定为 A(2,1)、B(4,2)；度数为 1 的槽在带中只能充当端点，而 (${x},${y}) 既不是 A 也不是 B，所以任何 A→B 全槽带都无法纳入它。`,
    });
  }
  // Connectivity check as a secondary structural reason.
  const seen = new Set([A_KEY]);
  const stack = [A_KEY];
  while(stack.length){
    const cur = stack.pop();
    for(const nb of adjacentOpenKeys(cur, open)){
      if(!seen.has(nb)){ seen.add(nb); stack.push(nb); }
    }
  }
  const disconnected = [...open].filter(key => !seen.has(key));
  if(disconnected.length){
    reasons.push({
      code:'disconnected-open-slots',
      cells:disconnected.map(key => ({key, ...keyXY(key)})),
      text:`实开槽 ${disconnected.join('、')} 与 A 不连通，无法只走相邻实开槽到达。`,
    });
  }
  if(reasons.length === 0){
    reasons.push({
      code:'no-hamiltonian-a-to-b',
      text:'实开槽邻接图中不存在从 A 到 B、每槽恰用一次且 B 收尾的连续带。',
    });
  }
  return reasons;
}

// Interactive/record validation of a proposed band against a resolved card.
export function validateBand(path, openKeys){
  const errors = [];
  const open = new Set(openKeys);
  if(!Array.isArray(path) || path.length === 0){
    return {ok:false, errors:['尚未铺带：请从 A (2,1) 开始点击相邻实开槽。']};
  }
  if(path[0] !== A_KEY) errors.push(`带必须从 A (2,1) 起，当前起点是 ${path[0]}。`);
  if(path[path.length - 1] !== B_KEY) errors.push(`带必须终于 B (4,2)，当前终点是 ${path[path.length - 1]}。`);
  const seen = new Set();
  path.forEach((key, index) => {
    if(!/^\d+:\d+$/.test(key) || !keyXY(key)){ errors.push(`第 ${index+1} 格坐标无效：${key}`); return; }
    if(seen.has(key)) errors.push(`实开槽 ${key} 在带中被重复使用（每个恰用一次）。`);
    seen.add(key);
    if(!open.has(key)) errors.push(`第 ${index+1} 格 ${key} 不是该卡的实开槽（待读/实关都不能铺）。`);
    if(index > 0 && !isAdjacent(path[index-1], key)){
      errors.push(`第 ${index}→${index+1} 格 ${path[index-1]}→${key} 不是上下左右相邻，不得从格缝跳过。`);
    }
    if(key === B_KEY && index !== path.length - 1){
      errors.push('不可先走到 B 再回去：B 只能是带的最后一格。');
    }
  });
  if(path.length !== open.size){
    errors.push(`每个实开槽恰用一次：当前带用 ${path.length} 格，该卡实开 ${open.size} 格。`);
  }
  return {ok:errors.length === 0, errors};
}

export function describePath(path){
  return path.map((key, i) => {
    const {x, y} = keyXY(key);
    const name = key === A_KEY ? 'A' : key === B_KEY ? 'B' : '';
    return `${name ? name + ' ' : ''}(${x},${y})`;
  }).join(' → ');
}

export function analyzeRealCard(card){
  const solved = solveBand(card.openKeys);
  const band = solved.ok ? {path:[...solved.path], validation:validateBand(solved.path, card.openKeys)} : null;
  return {
    cardId:card.id,
    label:card.label,
    kind:card.kind,
    openCount:card.openKeys.length,
    openKeys:[...card.openKeys],
    statuses:{...card.statuses},
    band,
    impossible:solved.ok ? null : solveBand(card.openKeys).reason,
  };
}

export function analyzeMissingCard(card = SLOT_CARDS.missing){
  const resolve = (pendingKey, otherKey) => {
    const openKeys = [...COMMON_ROW_MAJOR, pendingKey];
    const solved = solveBand(openKeys);
    return {
      resolvesPending:pendingKey,
      otherPendingBecomes:'closed-in-this-hypothesis',
      openKeys,
      band:solved.ok ? {path:[...solved.path], validation:validateBand(solved.path, openKeys)} : null,
      impossible:solved.ok ? null : diagnoseImpossibility(openKeys),
      note:`假设独立读回结果为 (${keyXY(pendingKey).x},${keyXY(pendingKey).y}) 开、(${keyXY(otherKey).x},${keyXY(otherKey).y}) 关（仅为假设，不是已读事实）。`,
    };
  };
  return {
    cardId:card.id,
    label:card.label,
    kind:'missing',
    knownOpenKeys:[...COMMON_OPEN_KEYS],
    awaitingRead:[...PENDING_KEYS],
    exactlyOneOpenOf:[...PENDING_KEYS],
    statuses:{...card.statuses},
    hypotheses:[
      resolve(EAST_EXTRA, WEST_EXTRA),
      resolve(WEST_EXTRA, EAST_EXTRA),
    ],
    decision:'待读两格 (1,1) 与 (4,1) 必须先独立读回（已知恰有一格实开）；读回前不得把任一待读格悄悄当作实关，也不能把缺读卡当作已铺成。',
  };
}

// Build the independent, queryable shift result. The laid band is the real
// route on card-east; card-west's hard impossibility and the missing card's
// conditional status are recorded alongside it.
export function buildShiftRecord(options = {}){
  const now = options.now ?? new Date().toISOString();
  const upstream = options.upstream ?? null;
  const east = analyzeRealCard(SLOT_CARDS.east);
  const west = analyzeRealCard(SLOT_CARDS.west);
  const missing = analyzeMissingCard();
  const laidPath = options.laidPath ? [...options.laidPath] : [...CANONICAL_EAST_PATH];
  const laidValidation = validateBand(laidPath, SLOT_CARDS.east.openKeys);
  if(!laidValidation.ok){
    throw new RangeError('保存接班结果前铺带校验失败：' + laidValidation.errors.join('；'));
  }
  return {
    version:SHIFT_VERSION,
    kind:SHIFT_DOC_KIND,
    savedAt:now,
    bench:'shift-receiving-desk',
    cassette:'marsh',
    marks:{
      A:{label:'A', coordinate:{...A}},
      B:{label:'B', coordinate:{...B}},
      coordinatesMoved:false,
      note:'接班台拿到的是已经正确交齐的同一盒、同两个实体底印；A、B 坐标固定，不得为了路好走而移动。',
    },
    cards:{east, west, missing},
    laidBand:{
      cardId:'card-east',
      cardLabel:SLOT_CARDS.east.label,
      path:laidPath.map(key => ({key, ...keyXY(key)})),
      description:describePath(laidPath),
      checks:laidValidation,
      rules:{orthogonalOnly:true, eachRealSlotOnce:true, noGapJumping:true, startA:true, endB:true, noEarlyB:true},
    },
    conclusions:{
      paved: `能铺成的实际来路：${describePath(CANONICAL_EAST_PATH)}（实卡一，六槽各恰用一次）。`,
      westBlocked:'实卡二不能铺成：(1,1) 是仅邻 A(2,1) 的死端实开槽，而带端点必须是 A、B。',
      missingAwaiting:'缺读卡只能明确待读 (1,1)、(4,1) 两格：若读回 (4,1) 开则走实卡一的来路；若读回 (1,1) 开则与实卡二同样不可铺。',
      noGuess:'未读格一律保持 pending，未被当作实关或实开。',
    },
    awaitingRead:[...PENDING_KEYS],
    upstream,
    retrievable:{
      originalPhotos:'Dye Gate 原照 PNG / Ray CSV（每张 7×4 原生采样）',
      handoverCertificate:'dye-gate-handover-certificate-*.json（含原照快照、方向、当时在位针、读格、拔针账）',
      shiftRecord:'dye-gate-shift-record.json（本记录，独立于交接单）',
    },
  };
}

// Human/printable SVG of the 7×4 slot grid with the laid band.
export function bandToSvg(path, card = SLOT_CARDS.east, options = {}){
  const cell = options.cell ?? 96;
  const pad = 26;
  const widthPx = width * cell + pad * 2;
  const heightPx = height * cell + pad * 2 + 24;
  const open = new Set(card.openKeys ?? []);
  const pending = new Set(card.pendingKeys ?? []);
  const center = key => { const {x,y} = keyXY(key); return {cx:pad + x*cell + cell/2, cy:pad + y*cell + cell/2}; };
  const esc = text => String(text).replace(/[&<>"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));
  const rects = [];
  for(let y=0; y<height; y+=1){
    for(let x=0; x<width; x+=1){
      const key = address(x,y);
      let fill = '#22333a', stroke = '#8fa39b', label = '';
      if(card.statuses?.[key] === 'open' || open.has(key)){ fill = '#6cb1a3'; stroke = '#173d39'; }
      if(card.statuses?.[key] === 'pending' || pending.has(key)){ fill = '#e8c98a'; stroke = '#8a6a2f'; }
      if(key === A_KEY){ fill = '#fae09e'; }
      if(key === B_KEY){ fill = '#b7b7f6'; }
      rects.push(`<rect x="${pad+x*cell+3}" y="${pad+y*cell+3}" width="${cell-6}" height="${cell-6}" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`);
      const c = center(key);
      if(key === A_KEY || key === B_KEY){
        rects.push(`<text x="${c.cx}" y="${c.cy+9}" text-anchor="middle" font-size="34" font-weight="700" fill="#202a2c" font-family="Arial,sans-serif">${key===A_KEY?'A':'B'}</text>`);
      } else if(card.statuses?.[key] === 'pending'){
        rects.push(`<text x="${c.cx}" y="${c.cy+8}" text-anchor="middle" font-size="22" fill="#5c4517" font-family="Arial,sans-serif">待读</text>`);
      }
    }
  }
  let line = '';
  if(Array.isArray(path) && path.length > 1){
    const points = path.map(key => { const c = center(key); return `${c.cx},${c.cy}`; }).join(' ');
    line = `<polyline points="${points}" fill="none" stroke="#b65e2c" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/>`;
    path.forEach((key,i) => {
      const c = center(key);
      line += `<circle cx="${c.cx}" cy="${c.cy}" r="17" fill="#fffdf4" stroke="#b65e2c" stroke-width="3"/><text x="${c.cx}" y="${c.cy+6}" text-anchor="middle" font-size="18" font-weight="700" fill="#b65e2c" font-family="Arial,sans-serif">${i+1}</text>`;
    });
  }
  const title = options.title ?? `Dye Gate 接班铺带 · ${card.label}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${heightPx}" viewBox="0 0 ${widthPx} ${heightPx}" font-family="Arial,sans-serif">
<rect width="100%" height="100%" fill="#f8f9ef"/>
<text x="${pad}" y="20" font-size="18" font-weight="700" fill="#173d39">${esc(title)}</text>
${rects.join('\n')}
${line}
</svg>`;
}
