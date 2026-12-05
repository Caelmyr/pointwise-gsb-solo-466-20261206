// Dye Gate — receiving shift bench DOM controller.
// Renders the independent 7×4 slot cards, supports click-to-pave the A→B
// orthogonal band, runs the pure solver/diagnoser, and saves the independent
// shift record (with upstream handover references when available).
import {
  SLOT_CARDS, A_KEY, B_KEY, PENDING_KEYS, CANONICAL_EAST_PATH,
  solveBand, validateBand, analyzeRealCard, analyzeMissingCard,
  buildShiftRecord, bandToSvg, describePath, keyXY, isAdjacent,
} from './shift.mjs';
import {downloadJson, downloadText} from './download.mjs';

const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;',
}[ch]));

const state = {
  cardId:'east',
  path:[...CANONICAL_EAST_PATH],
  hypothesis:null, // '4:1' | '1:1' | null for the missing card preview
};

function currentView(){
  if(state.cardId !== 'missing'){
    return {card:SLOT_CARDS[state.cardId], path:state.path};
  }
  const card = SLOT_CARDS.missing;
  if(!state.hypothesis) return {card, path:[], preview:false};
  const extra = state.hypothesis;
  const openKeys = [...card.openKeys, extra];
  const statuses = {...card.statuses};
  statuses[extra] = 'open';
  statuses[extra === '4:1' ? '1:1' : '4:1'] = 'closed';
  const solved = solveBand(openKeys);
  return {
    card:{id:`missing-hyp-${extra}`, label:`缺读卡 · 假设 (${keyXY(extra).x},${keyXY(extra).y}) 开`, kind:'real',
      openKeys, pendingKeys:[], statuses},
    path:solved.ok ? solved.path : [],
    preview:true,
  };
}

function renderGrid(){
  const root = $('slot-grid');
  if(!root) return;
  const view = currentView();
  const order = new Map(view.path.map((key, i) => [key, i + 1]));
  root.innerHTML = '';
  for(let y=0; y<4; y+=1){
    for(let x=0; x<7; x+=1){
      const key = `${x}:${y}`;
      const status = view.card.statuses?.[key] ?? 'closed';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `slot ${status}${key===A_KEY?' mark-a':''}${key===B_KEY?' mark-b':''}${order.has(key)?' in-band':''}`;
      button.dataset.key = key;
      button.setAttribute('aria-label', `Slot ${x},${y} ${status}`);
      const coord = document.createElement('span');
      coord.className = 'slot-coord';
      coord.textContent = key===A_KEY ? 'A' : key===B_KEY ? 'B' : `${x},${y}`;
      button.append(coord);
      if(order.has(key)){
        const badge = document.createElement('span');
        badge.className = 'slot-order';
        badge.textContent = String(order.get(key));
        button.append(badge);
      }
      if(status === 'pending'){
        const tag = document.createElement('span');
        tag.className = 'slot-pending-tag';
        tag.textContent = '待读';
        button.append(tag);
      }
      button.addEventListener('click', () => clickCell(key));
      root.append(button);
    }
  }
  const pathLine = $('band-path-line');
  if(pathLine) pathLine.textContent = view.path.length ? describePath(view.path) : '尚未铺带';
}

function flash(text, bad = true){
  const node = $('shift-note');
  if(node){ node.textContent = text; node.className = `shift-note ${bad?'bad':'ok'}`; }
}

function clickCell(key){
  const view = currentView();
  if(view.preview || state.cardId === 'missing'){
    flash('缺读卡的 (1,1)/(4,1) 仍待独立读回；这里只能看下方两种假设，不能把未读格当实关铺带。');
    return;
  }
  const open = new Set(view.card.openKeys);
  if(!open.has(key)){
    flash(`格 ${key} 不是该卡实开槽（实关），不能铺带。`);
    return;
  }
  const path = [...state.path];
  if(path.length === 0){
    if(key !== A_KEY){ flash('连续带必须从 A (2,1) 起。'); return; }
    path.push(key);
  } else {
    const last = path[path.length - 1];
    if(key === last){ path.pop(); state.path = path; renderGrid(); renderDiagnosis(); return; }
    if(path.includes(key)){ flash(`实开槽 ${key} 已在带中，每个槽恰用一次。`); return; }
    if(!isAdjacent(last, key)){ flash(`${last} → ${key} 不是上下左右相邻，不得从格缝跳过。`); return; }
    if(key === B_KEY && path.length + 1 !== view.card.openKeys.length){
      flash('B (4,2) 只能作为最后一格进入，且进入时必须恰好走完全部实开槽；不可先走到 B 再回去。');
      return;
    }
    path.push(key);
  }
  state.path = path;
  renderGrid();
  renderDiagnosis();
  const validation = validateBand(path, view.card.openKeys);
  if(path[path.length-1] === B_KEY && validation.ok) flash('铺带完成并通过全部规则校验。', false);
  else if(!validation.ok) flash(validation.errors[0]);
  else flash(`已铺 ${path.length}/${view.card.openKeys.length} 格。`, false);
}

function diagnosisHtml(){
  const east = analyzeRealCard(SLOT_CARDS.east);
  const west = analyzeRealCard(SLOT_CARDS.west);
  const missing = analyzeMissingCard();
  const view = currentView();
  const liveValidation = state.path.length ? validateBand(state.path, view.card.openKeys) : null;

  const eastPath = east.band.path;
  const westReasons = west.impossible;
  const hypHtml = missing.hypotheses.map(h => `
    <div class="hyp ${h.band?'ok':'bad'}">
      <h5>${esc(h.note)}</h5>
      ${h.band
        ? `<p class="band-route">来路：${esc(describePath(h.band.path))}</p>
           <p class="mini-ok">校验：${h.band.validation.ok ? '相邻、每槽一次、A 起 B 终，全部通过。' : esc(h.band.validation.errors.join('；'))}</p>`
        : `<ul class="reasons">${h.impossible.map(r => `<li>${esc(r.text)}</li>`).join('')}</ul>`}
    </div>`).join('');

  return `
  <div class="diag-block">
    <h4>当前台面：${esc(view.card.label)}</h4>
    ${liveValidation
      ? `<ul class="checks">${liveValidation.errors.length === 0
          ? `<li class="ok"><span>✓</span> 当前带通过校验：${esc(describePath(state.path))}</li>`
          : liveValidation.errors.map(e=>`<li class="bad"><span>✕</span> ${esc(e)}</li>`).join('')}</ul>`
      : '<p class="run-empty">在左侧 7×4 槽位格上点击铺带，或用“自动铺带”。</p>'}
  </div>
  <div class="diag-block ok-block">
    <h4>实卡一（共同五槽 + (4,1)）——能铺成的实际来路</h4>
    <p class="band-route">${esc(describePath(eastPath))}</p>
    <ul class="checks"><li class="ok"><span>✓</span> 六個实开槽各恰用一次，步步上下左右相邻，A 起 B 终。</li></ul>
  </div>
  <div class="diag-block bad-block">
    <h4>实卡二（(4,1) 换成 (1,1)）——明确不能铺成的实槽原因</h4>
    <ul class="reasons">${westReasons.map(r => `<li>${esc(r.text)}</li>`).join('')}</ul>
  </div>
  <div class="diag-block pending-block">
    <h4>缺读卡——待读两格，不猜不关</h4>
    <p>待读：<strong>(1,1)</strong> 与 <strong>(4,1)</strong>；已知两格恰有一格实际开，同总数六槽。</p>
    ${hypHtml}
    <p class="mini-warn">${esc(missing.decision)}</p>
    <div class="hyp-buttons">
      <button type="button" data-hyp="4:1" class="${state.hypothesis==='4:1'?'selected':''}">预览假设：(4,1) 开</button>
      <button type="button" data-hyp="1:1" class="${state.hypothesis==='1:1'?'selected':''}">预览假设：(1,1) 开</button>
      <button type="button" data-hyp-reset>回到缺读卡原状</button>
    </div>
  </div>`;
}

function renderDiagnosis(){
  const root = $('shift-diagnosis');
  if(root) root.innerHTML = diagnosisHtml();
}

function init(){
  const select = $('slot-card');
  select.innerHTML = '';
  for(const [key, card] of Object.entries(SLOT_CARDS)){
    const option = document.createElement('option');
    option.value = key;
    option.textContent = card.label;
    select.append(option);
  }
  select.value = 'east';
  select.addEventListener('change', () => {
    state.cardId = select.value;
    state.hypothesis = null;
    state.path = state.cardId === 'east' ? [...CANONICAL_EAST_PATH] : [];
    renderGrid(); renderDiagnosis();
    flash(state.cardId==='east' ? '已载入实卡一的可铺来路，可清空后亲手重铺。' : '已切换卡片：按实开槽状态铺 A→B 连续带。', false);
  });

  $('band-auto').addEventListener('click', () => {
    const view = currentView();
    if(state.cardId === 'missing' && !state.hypothesis){
      renderDiagnosis();
      flash('缺读卡不能替你猜：请先独立读 (1,1)/(4,1)；下方列出两种假设的确定结果。', true);
      return;
    }
    const solved = solveBand(view.card.openKeys);
    if(solved.ok){
      state.path = solved.path;
      renderGrid(); renderDiagnosis();
      flash('自动铺带成功：' + describePath(solved.path), false);
    } else {
      state.path = [];
      renderGrid(); renderDiagnosis();
      flash('该卡不存在合规 A→B 全槽带，原因见右侧诊断。', true);
    }
  });
  $('band-undo').addEventListener('click', () => {
    if(state.path.length) state.path.pop();
    renderGrid(); renderDiagnosis();
  });
  $('band-clear').addEventListener('click', () => {
    state.path = [];
    renderGrid(); renderDiagnosis();
    flash('已清空：从 A (2,1) 重新起带。', false);
  });
  $('band-svg').addEventListener('click', () => {
    downloadText('dye-gate-band-card-east.svg', bandToSvg(CANONICAL_EAST_PATH, SLOT_CARDS.east), 'image/svg+xml');
    flash('铺带图 SVG 已导出（实卡一实际来路）。', false);
  });
  $('shift-save').addEventListener('click', () => {
    try{
      const upstream = window.DyeGateHandover?.getUpstreamRefs?.() ?? null;
      const laidPath = state.cardId === 'east' && state.path.length ? state.path : CANONICAL_EAST_PATH;
      const record = buildShiftRecord({upstream, laidPath});
      downloadJson('dye-gate-shift-record.json', record);
      renderDiagnosis();
      flash('接班结果已保存：实际来路、实卡二不可铺原因、缺读卡待读两格与上游照证引用均在记录中。', false);
    }catch(error){ flash(error.message, true); }
  });
  $('shift-diagnosis').addEventListener('click', event => {
    const btn = event.target.closest('button[data-hyp],button[data-hyp-reset]');
    if(!btn) return;
    if(btn.dataset.hypReset !== undefined){ state.hypothesis = null; }
    else { state.hypothesis = btn.dataset.hyp; }
    state.cardId = 'missing';
    $('slot-card').value = 'missing';
    renderGrid(); renderDiagnosis();
  });

  renderGrid();
  renderDiagnosis();
}

if(document.readyState === 'loading'){
  document.addEventListener('DOMContentLoaded', init, {once:true});
} else {
  init();
}
