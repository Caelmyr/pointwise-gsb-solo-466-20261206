// Dye Gate — Handover desk + cassette discrimination card (DOM controller).
// All compliance logic lives in src/handover.mjs and src/dossier.mjs; this
// file only wires the shared bench (window.DyeGateBench) to the new controls.
import {
  PLANS, planById, issueTicket, beginRun, endRun, sealCertificate,
  chooseCertificate, saveTicket, reopenTicket, latestRun, fitPlan,
} from './handover.mjs';
import {buildDiscriminationDossier, buildDossierDocument, summarizeRay} from './dossier.mjs';
import {raster} from './records.mjs';
import {downloadJson, downloadText} from './download.mjs';

const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;',
}[ch]));
const clone = value => JSON.parse(JSON.stringify(value));
const arraysEqual = (a,b) => a.length===b.length && a.every((v,i)=>v===b[i]);

let bench = window.DyeGateBench ?? null;
let ticket = null;
let benchKind = 'roll';
let dossier = [];
let upstreamRefs = null;

window.DyeGateHandover = {
  getTicket:() => ticket,
  getUpstreamRefs:() => upstreamRefs,
};

function status(text, bad = false){
  const node = $('message');
  if(node){ node.textContent = text; node.classList.toggle('error', bad); }
  const box = $('ticket-status');
  if(box && ticket) box.dataset.last = text;
}

function whenBenchReady(init){
  if(bench){ init(); return; }
  window.addEventListener('dyegate:ready', event => { bench = event.detail; init(); }, {once:true});
}

window.addEventListener('dyegate:bench-change', event => {
  benchKind = event.detail.kind;
  if(event.detail.kind === 'ticket'){
    ticket = event.detail.state;
    renderTicket();
  }
});

// ---------------------------------------------------------------------------
// Ticket status + plan cards + certificates
// ---------------------------------------------------------------------------
function renderTicket(){
  const statusBox = $('ticket-status');
  const saveBtn = $('ticket-save');
  const issueBtn = $('ticket-issue');
  if(!statusBox) return;
  saveBtn.disabled = !ticket;
  issueBtn.textContent = ticket ? '另发新交接件（Marsh 原装起算）' : '从刚装好的 Marsh 发交接件';
  if(!ticket){
    statusBox.className = 'ticket-status';
    statusBox.textContent = '尚未发出交接件。先做相别核对，再从刚装好的 Marsh 发单；私人滚卷里的试拍不计入本单。';
    $('plan-cards').innerHTML = '';
    $('certificate-view').innerHTML = '';
    return;
  }
  const pinCount = ticket.everPulled.length;
  const back = benchKind === 'ticket' ? '' :
    `<button type="button" class="inline-btn" data-back-bench>回到交接单台面（当前显示私人滚卷）</button>`;
  statusBox.className = 'ticket-status active';
  statusBox.innerHTML = `
    <div><strong>交接件 ${esc(ticket.ticketId)}</strong> · 发出 ${esc(ticket.issuedAt)}</div>
    <div class="ticket-meta">Marsh 原装起算 · 方向 ${esc(ticket.direction)} · 在位前针 ${ticket.front.length}/4 ·
      本单原照 ${ticket.frames.length} 张 · 已碰不同前针 ${pinCount} 颗（${esc(ticket.everPulled.join(', ') || '无')}）·
      方案执行 ${ticket.runs.length} 段 · 交接证 ${ticket.certificates.length} 份
    </div>
    <div class="ticket-meta">${back}</div>`;
  renderPlanCards();
  renderCertificates();
}

function checkList(checks){
  return `<ul class="checks">${checks.map(c =>
    `<li class="${c.ok ? 'ok' : 'bad'}"><span aria-hidden="true">${c.ok ? '✓' : '✕'}</span> ${esc(c.detail)}</li>`
  ).join('')}</ul>`;
}

function readingsHtml(fit){
  if(!fit) return '';
  const lines = [];
  for(const mark of ['A','B']){
    const items = fit.audit.readings[mark];
    if(!items.length){ lines.push(`<p class="reading missing">${mark}：尚未由合规 rear 原格读到。</p>`); continue; }
    for(const r of items){
      lines.push(`<p class="reading"><strong>${mark}</strong> 坐标 (${r.coordinate.x},${r.coordinate.y}) ← 原照 ${esc(r.photoId)} 方向 ${signed(r.direction)} ·
        点读格 (${r.detectorCell.x},${r.detectorCell.y}) · 首挡/成像层 <code>${esc(r.hit)}</code>${r.firstBlockAt ? ` @ (${r.firstBlockAt.x},${r.firstBlockAt.y})` : ''} ·
        路径 前x=${r.path.frontX} 中x=${r.path.middleX} 底x=${r.path.rearX} · 曝光时在位针 ${r.frontAtExposure.length} 颗</p>`);
    }
  }
  return `<div class="readings">${lines.join('')}</div>`;
}

const signed = v => v > 0 ? `+${v}` : String(v);

function renderPlanCards(){
  const root = $('plan-cards');
  root.innerHTML = PLANS.map(plan => {
    const run = latestRun(ticket, plan.id);
    const active = ticket.activeRun && ticket.activeRun.planId === plan.id ? ticket.activeRun : null;
    const existingCert = run ? ticket.certificates.find(c => c.runId === run.runId && c.plan.id === plan.id) : null;
    let auditHtml = '';
    let certButton = '';
    if(active){
      auditHtml = `<p class="run-live">● 手动执行中：已记原照 ${active.photoNumbers.length} 张、拔针 ${active.pinKeys.length} 颗。请用台面方向/前针/曝光继续。</p>`;
    } else if(run){
      const fit = fitPlan(ticket, run, plan);
      auditHtml = `<div class="run-audit ${fit.ok ? 'ok' : 'bad'}">
        <p class="run-title">最近一次执行 ${esc(run.runId)} · 原照 #${run.photoNumbers.join(', #') || '无'} · 拔针 ${esc(run.pinKeys.join(', ') || '无')}</p>
        ${readingsHtml(fit)}
        ${checkList(fit.checks)}
        ${fit.ok && !existingCert ? `<button type="button" class="cert-btn" data-action="cert" data-run="${esc(run.runId)}" data-plan="${plan.id}">领班选定此方案 · 出具交接证</button>` : ''}
        ${existingCert ? `<p class="cert-done">已出具交接证 <code>${esc(existingCert.certificateId)}</code>（见下方证栏，可下载）。</p>` : ''}
      </div>`;
    } else {
      auditHtml = `<p class="run-empty">尚未在本单执行此安排。</p>`;
    }
    const busyOther = ticket.activeRun && !active;
    return `<article class="plan-card ${plan.id} ${run ? 'has-run' : ''}">
      <header><h3>${esc(plan.title)}</h3><span class="trade-badge">${esc(plan.tag)}</span></header>
      <p class="plan-summary">${esc(plan.summary)}</p>
      <p class="plan-sacrifice"><strong>领班可见的牺牲：</strong>${esc(plan.sacrifice)}</p>
      <ol class="recipe">${plan.recipe.map(op => recipeStepText(op)).map(t => `<li>${esc(t)}</li>`).join('')}</ol>
      <div class="plan-buttons">
        <button type="button" class="recipe-btn" data-action="recipe" data-plan="${plan.id}" ${busyOther ? 'disabled' : ''}>按配方在同一台面执行</button>
        <button type="button" class="manual-btn" data-action="${active ? 'end' : 'begin'}" data-plan="${plan.id}" ${busyOther ? 'disabled' : ''}>${active ? '结束并核验' : '手动开始本方案'}</button>
      </div>
      ${auditHtml}
    </article>`;
  }).join('');
}

function recipeStepText(op){
  if(op.kind === 'aim') return `拨镜到方向 ${op.direction > 0 ? '+' : ''}${op.direction}`;
  if(op.kind === 'expose') return '曝光一张原照（冻结方向与当时在位针）';
  if(op.kind === 'peg') return `${op.kind === 'peg' ? '拔/装' : ''}前针 (${op.x},${op.y})（按当前在位状态切换）`;
  return op.kind;
}

function renderCertificates(){
  const root = $('certificate-view');
  if(!ticket.certificates.length){ root.innerHTML = ''; return; }
  root.innerHTML = `<h3 class="cert-heading">交接证（封存原照快照，确认后拨镜/换盒不得替换）</h3>` +
    ticket.certificates.map(cert => {
      const chosen = cert.certificateId === ticket.choiceCertId;
      const photoRows = cert.photos.map(p => `
        <tr><td>${esc(p.photoId)}</td><td>#${p.number}</td><td>${signed(p.direction)}</td>
        <td>${p.front.map(k => `(${k.split(':').join(',')})`).join('、')}</td>
        <td>${p.rays.filter(r=>r.mark).map(r=>`${r.mark}@(${r.x},${r.y})`).join('；') || '—'}</td></tr>`).join('');
      const markBlocks = cert.marks.map(m => `
        <div class="cert-mark"><h4>${esc(m.label)} · 原底坐标 (${m.coordinate.x},${m.coordinate.y})</h4>
          <ul>${m.readings.map(r => `<li>由 ${esc(r.photoId)} 方向 ${signed(r.direction)} 的实露格 (${r.detectorCell.x},${r.detectorCell.y}) 读到：${esc(r.hit)}${r.firstBlockAt ? `，首挡@(${r.firstBlockAt.x},${r.firstBlockAt.y})` : ''}；该照曝光时在位针 ${r.frontAtExposure.length} 颗。</li>`).join('')}</ul>
        </div>`).join('');
      const pinRows = cert.pinAccount.pins.map(p => `<tr><td>(${p.key.split(':').join(',')})</td><td>${p.pulls}</td><td>${p.reinstalls}</td><td>${p.touched ? '是（仍计触碰）' : '否'}</td></tr>`).join('')
        || '<tr><td colspan="4">本安排没有拔过任何前针</td></tr>';
      return `<article class="cert-card ${chosen ? 'chosen' : ''}">
        <header class="cert-head">
          <div><h4>${esc(cert.certificateId)} ${chosen ? '<span class="chosen-flag">领班选定交此证</span>' : ''}</h4>
          <p>${esc(cert.plan.title)} · 封存于 ${esc(cert.certifiedAt)}</p></div>
          <div class="cert-actions">
            <button type="button" data-action="cert-choose" data-cert="${esc(cert.certificateId)}">${chosen ? '已选定' : '选为交接证'}</button>
            <button type="button" data-action="cert-download" data-cert="${esc(cert.certificateId)}">下载交接证 JSON</button>
          </div>
        </header>
        <p class="cert-trade">牺牲项：${esc(cert.plan.sacrifice)}</p>
        <h5>用了哪些原照 · 每张方向及当时在位针</h5>
        <table class="cert-table"><thead><tr><th>原照</th><th>编号</th><th>方向</th><th>曝光时在位前针</th><th>本照读到的底印</th></tr></thead>
        <tbody>${photoRows}</tbody></table>
        <h5>各标坐标与读取格</h5>${markBlocks}
        <h5>实际拔针账（拔后装回仍算碰过）</h5>
        <table class="cert-table"><thead><tr><th>前针</th><th>拔出次数</th><th>装回次数</th><th>实际触碰</th></tr></thead><tbody>${pinRows}</tbody></table>
        <ul class="checks">${cert.compliance.map(c => `<li class="${c.ok?'ok':'bad'}"><span>${c.ok?'✓':'✕'}</span> ${esc(c.detail)}</li>`).join('')}</ul>
      </article>`;
    }).join('');
}

function refreshAfterTicketChange(next, message){
  ticket = next;
  bench.syncTicket(ticket);
  renderTicket();
  if(message) status(message);
}

function executeRecipe(planId){
  if(!ticket){
    ticket = issueTicket();
    bench.attachTicket(ticket);
  }
  if(ticket.activeRun){
    ticket = endRun(ticket);
    bench.syncTicket(ticket);
  }
  const plan = planById(planId);
  ticket = beginRun(ticket, planId);
  bench.attachTicket(ticket);
  for(const op of plan.recipe){
    bench.act(op);
  }
  ticket = bench.getState();
  ticket = endRun(ticket);
  bench.syncTicket(ticket);
  renderTicket();
  const run = latestRun(ticket, planId);
  const fit = fitPlan(ticket, run, plan);
  status(fit.ok
    ? `安排「${plan.title}」已在同一台面真实执行并通过合规核验：${run.photoNumbers.length} 张原照、拔针 ${run.pinKeys.length} 颗。可由领班出证。`
    : `安排「${plan.title}」执行后核验未过：${fit.checks.filter(c=>!c.ok).map(c=>c.detail).join('；')}`, !fit.ok);
}

whenBenchReady(() => {
  $('ticket-issue').addEventListener('click', () => {
    ticket = issueTicket();
    bench.attachTicket(ticket);
    renderTicket();
    status(`已从刚装好的 Marsh 发出交接件 ${ticket.ticketId}：原装方向 0、四颗前针在位；工单单独计账，私人试拍不计入。`);
  });
  $('ticket-save').addEventListener('click', () => {
    if(!ticket) return;
    downloadText(`dye-gate-handover-${ticket.ticketId}.json`, saveTicket(ticket));
    status('交接单已存盘（含全部原照、方案执行、拔针账与已出证件）；可用“打开交接单”补拍或继续。');
  });
  $('ticket-open').addEventListener('change', async event => {
    const file = event.target.files[0];
    if(!file) return;
    try{
      if(file.size > 500000) throw new RangeError('Choose a Dye Gate handover ticket under 500 KB.');
      ticket = reopenTicket(await file.text());
      bench.attachTicket(ticket);
      renderTicket();
      status(`交接单 ${ticket.ticketId} 已打开：${ticket.frames.length} 张原照、${ticket.runs.length} 段执行、${ticket.certificates.length} 份证；可继续补第二张。`);
    }catch(error){ status(error.message, true); }
    finally{ event.target.value = ''; }
  });
  $('plan-cards').addEventListener('click', event => {
    const btn = event.target.closest('button[data-action]');
    if(!btn || !ticket) return;
    const action = btn.dataset.action;
    const planId = btn.dataset.plan;
    if(action === 'recipe'){ executeRecipe(planId); return; }
    if(action === 'begin'){
      if(ticket.activeRun){ status('已有进行中的方案，请先结束。', true); return; }
      ticket = beginRun(ticket, planId);
      bench.attachTicket(ticket);
      renderTicket();
      status(`已手动开始「${planById(planId).title}」：请操作台面拨镜/前针/曝光，照片自动归入本方案。`);
      return;
    }
    if(action === 'end'){
      ticket = endRun(ticket);
      bench.syncTicket(ticket);
      renderTicket();
      const run = latestRun(ticket, planId);
      const fit = fitPlan(ticket, run, planById(planId));
      status(fit.ok ? '本方案已结束并通过合规核验，可出交接证。' : '本方案已结束，但核验未过，请看卡片内原因。', !fit.ok);
      return;
    }
    if(action === 'cert'){
      const {ticket:next, certificate} = sealCertificate(ticket, btn.dataset.run, planId);
      refreshAfterTicketChange(next, `交接证 ${certificate.certificateId} 已封存并下载：证内原照为冻结快照，之后新拨镜或重装别盒都不会替换它。`);
      downloadJson(`dye-gate-certificate-${certificate.certificateId}.json`, certificate);
      return;
    }
  });
  $('certificate-view').addEventListener('click', event => {
    const btn = event.target.closest('button[data-action]');
    if(!btn || !ticket) return;
    if(btn.dataset.action === 'cert-choose'){
      ticket = chooseCertificate(ticket, btn.dataset.cert);
      bench.syncTicket(ticket);
      renderTicket();
      status(`领班已选定交接证 ${btn.dataset.cert} 交班。`);
    }
    if(btn.dataset.action === 'cert-download'){
      const cert = ticket.certificates.find(c => c.certificateId === btn.dataset.cert);
      if(cert) downloadJson(`dye-gate-certificate-${cert.certificateId}.json`, cert);
    }
  });
  document.addEventListener('click', event => {
    if(event.target.closest('[data-back-bench]')){
      bench.attachTicket(ticket);
      status('已回到交接单台面。');
    }
  });

  initDossier();
  initShiftUpstream();
  renderTicket();
});

// ---------------------------------------------------------------------------
// Discrimination card (phase zero)
// ---------------------------------------------------------------------------
function renderDossier(){
  const root = $('dossier-list');
  if(!dossier.length){ root.innerHTML = '<p class="run-empty">还没有收录相别原照。可用上方按钮按真实操作拍摄，或生成标准相别档案。</p>'; return; }
  const marsh = dossier.find(e => e.cassette==='marsh' && e.direction===0);
  const cinder = dossier.find(e => e.cassette==='cinder' && e.direction===0);
  const same = marsh && cinder ? arraysEqual(raster(marsh.frame), raster(cinder.frame)) : null;
  root.innerHTML = `
    <p class="dossier-identity ${same ? 'ok' : ''}">方向 0 两份原照逐格相同：<strong>${same === null ? '待 Marsh/Cinder 各拍一份' : same ? '是（7×4 RGBA 完全一致）' : '否（异常）'}</strong></p>
    <div class="dossier-items">${dossier.map(entry => {
      let cell = '';
      if(entry.cellRecord){
        const r = entry.cellRecord.ray;
        cell = `<p class="cell-record">原格 (${entry.cellRecord.cell.x},${entry.cellRecord.cell.y}) 首挡：<strong>${esc(r.firstBlockLayer)}</strong>
          ${r.at !== null ? `真的所在位置 (${r.at.x},${r.y})` : '（无阻挡/出边）'} · hit=${esc(r.hit)} · 路径 前x=${r.front.x} 中x=${r.middle.x} 底x=${r.rear.x}</p>`;
      }
      return `<article class="dossier-item"><h4>${esc(entry.id)} · ${esc(entry.role)}</h4>
        <p>${esc(entry.cassette)} · 方向 ${signed(entry.direction)} · 曝光时在位前针 ${entry.pinsAtExposure.length}/4 · 原照编号 #${entry.frame.number}</p>${cell}</article>`;
    }).join('')}</div>`;
}

function captureGuided(id, role, cassette, direction, point){
  bench.useRollSession();
  bench.mountCassette(cassette);
  bench.act({kind:'aim', direction});
  if(point) bench.setPoint(point.x, point.y);
  bench.act({kind:'expose'});
  const frame = bench.getActiveFrame();
  const entry = {
    id, role, cassette, direction:frame.direction,
    pinsAtExposure:[...frame.front],
    point:point ? {...point} : null,
    cellRecord:null,
    frame:clone(frame),
  };
  if(point){
    const ray = frame.rays[point.y * 7 + point.x];
    entry.cellRecord = {cell:{...point}, ray:summarizeRay(ray)};
  }
  dossier = dossier.filter(item => item.id !== id);
  dossier.push(entry);
  renderDossier();
  status(`已收录 ${id}：${cassette} 方向 ${signed(frame.direction)} 真实原照 #${frame.number}${point ? `，并保存点读格 (${point.x},${point.y}) 记录` : ''}。`);
}

function initDossier(){
  $('disc-marsh0').addEventListener('click', () =>
    captureGuided('MARSH-D0','Marsh · 未拔针方向 0 原照','marsh',0,null));
  $('disc-cinder0').addEventListener('click', () =>
    captureGuided('CINDER-D0','Cinder · 未拔针方向 0 原照','cinder',0,null));
  $('disc-oblique').addEventListener('click', () =>
    captureGuided('CINDER-D+1-3-1','相别斜照 · Cinder d=+1 点 (3,1)','cinder',1,{x:3,y:1}));
  $('dossier-save').addEventListener('click', () => {
    if(!dossier.length){ status('请先拍摄并收录相别原照。', true); return; }
    downloadJson('dye-gate-discrimination-dossier.json', buildDossierDocument(dossier));
    status('相别档案已保存：含每条原照、当时在位针与原格首挡记录。');
  });
  $('dossier-standard').addEventListener('click', () => {
    const doc = buildDiscriminationDossier();
    downloadJson('dye-gate-discrimination-standard.json', doc);
    dossier = doc.shots.map(shot => ({
      id:shot.id, role:shot.role, cassette:shot.cassette, direction:shot.direction,
      pinsAtExposure:shot.pinsAtExposure, point:shot.point ?? null,
      cellRecord:shot.cellRecord ?? null, frame:clone(shot.frame),
    }));
    renderDossier();
    status('标准相别档案已通过真实引擎生成并下载：Marsh/Cinder d0 相同，Cinder d+1 格 (3,1) 首挡固定中栅 (2,1)。');
  });
  renderDossier();
}

// ---------------------------------------------------------------------------
// Upstream certificate loading for the shift record
// ---------------------------------------------------------------------------
function certRef(cert){
  return {
    certificateId:cert.certificateId,
    ticketId:cert.ticketId,
    planId:cert.plan?.id ?? null,
    planTitle:cert.plan?.title ?? null,
    photoIds:(cert.photos ?? []).map(p => p.photoId),
    directions:(cert.photos ?? []).map(p => p.direction),
    marks:(cert.marks ?? []).map(m => ({label:m.label, coordinate:m.coordinate})),
  };
}
function extractUpstream(doc, fileName){
  if(doc?.kind === 'dye-gate-handover-certificate') return {sourceFile:fileName, type:'certificate', certificates:[certRef(doc)]};
  if(doc?.kind === 'dye-gate-ticket-doc'){
    const certs = doc.certificates ?? [];
    const chosen = certs.find(c => c.certificateId === doc.choiceCertId) ?? certs[0] ?? null;
    return {sourceFile:fileName, type:'ticket', ticketId:doc.ticketId, choiceCertId:doc.choiceCertId ?? null,
      chosen:chosen ? certRef(chosen) : null, certificates:certs.map(certRef)};
  }
  if(doc?.kind === 'dye-gate-discrimination-dossier'){
    return {sourceFile:fileName, type:'discrimination', dossierVersion:doc.version,
      shots:(doc.shots ?? []).map(s => s.id)};
  }
  return null;
}
function initShiftUpstream(){
  const input = $('shift-upstream-file');
  if(!input) return;
  input.addEventListener('change', async event => {
    const file = event.target.files[0];
    if(!file) return;
    try{
      const doc = JSON.parse(await file.text());
      upstreamRefs = extractUpstream(doc, file.name);
      const label = $('shift-upstream-label');
      if(label) label.textContent = upstreamRefs ? `已链接上游：${file.name}` : '文件不是交接证/工单/相别档案';
      status(upstreamRefs ? '接班记录将引用该上游照证与相同 A/B 坐标。' : '未能从该文件提取上游照证。', !upstreamRefs);
    }catch(error){ status(error.message, true); }
    finally{ event.target.value = ''; }
  });
}
