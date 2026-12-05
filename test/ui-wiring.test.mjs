import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';

const source = relative => readFile(new URL('../'+relative, import.meta.url), 'utf8');

test('ui | index page loads all three controllers and exposes every new work surface', async () => {
  const html = await source('index.html');
  for(const script of ['src/panel.mjs','src/handover-panel.mjs','src/shift-panel.mjs']){
    assert.match(html, new RegExp(`type="module" src="${script.replace(/\./g,'\\.')}"`));
  }
  for(const id of [
    'discrimination-card','disc-marsh0','disc-cinder0','disc-oblique','dossier-save','dossier-standard','dossier-list',
    'handover-card','ticket-issue','ticket-save','ticket-open','ticket-status','plan-cards','certificate-view',
    'shift-card','slot-card','slot-grid','shift-diagnosis','band-auto','band-undo','band-clear','band-svg',
    'shift-save','shift-upstream-file','shift-upstream-label','shift-note','band-path-line',
  ]){
    assert.match(html, new RegExp(`id="${id}"`), `missing #${id}`);
  }
  // The brief's exact coordinates and pending cells are present in the page copy.
  assert.match(html, /A=\(2,1\)、B=\(4,2\)/);
  assert.match(html, /\(1,1\) 与 \(4,1\)/);
  assert.match(html, /Cinder d=\+1 · 点原格 \(3,1\)/);
});

test('ui | handover controller dispatches real ticket steps and seals frozen certificates', async () => {
  const ui = await source('src/handover-panel.mjs');
  assert.match(ui, /import \{[\s\S]*issueTicket[\s\S]*\} from '\.\/handover\.mjs'/);
  assert.match(ui, /bench\.act\(op\)/);
  assert.match(ui, /beginRun\(ticket, planId\)/);
  assert.match(ui, /endRun\(ticket\)/);
  assert.match(ui, /sealCertificate\(ticket, btn\.dataset\.run, planId\)/);
  assert.match(ui, /reopenTicket\(await file\.text\(\)\)/);
  assert.match(ui, /saveTicket\(ticket\)/);
  assert.match(ui, /buildDiscriminationDossier\(\)/);
  assert.match(ui, /data-action="recipe"/);
  assert.match(ui, /data-action="cert"/);
  assert.match(ui, /captureGuided\('CINDER-D\+1-3-1'[\s\S]*?\{x:3,y:1\}\)/);
  // The shared bench bridge is used rather than a second detector engine.
  assert.match(ui, /window\.DyeGateBench/);
});

test('ui | shift controller paves, diagnoses and saves the independent record', async () => {
  const ui = await source('src/shift-panel.mjs');
  assert.match(ui, /buildShiftRecord\(\{upstream, laidPath\}\)/);
  assert.match(ui, /solveBand\(view\.card\.openKeys\)/);
  assert.match(ui, /validateBand\(path, view\.card\.openKeys\)/);
  assert.match(ui, /bandToSvg\(CANONICAL_EAST_PATH, SLOT_CARDS\.east\)/);
  assert.match(ui, /downloadJson\('dye-gate-shift-record\.json', record\)/);
  assert.match(ui, /data-hyp="1:1"/);
  assert.match(ui, /data-hyp="4:1"/);
  // Pending cells are never paved directly.
  assert.match(ui, /state\.cardId === 'missing'/);
});

test('ui | panel bridge keeps the original bench controls and exposes ticket session', async () => {
  const ui = await source('src/panel.mjs');
  assert.match(ui, /act\(\{kind:'peg',x,y\}\)/);
  assert.match(ui, /act\(\{kind:'expose'\}\)/);
  assert.match(ui, /ImageData\(raster\(frame\),width,height\)/);
  assert.match(ui, /canvas\.toBlob/);
  assert.match(ui, /raysCsv\(activeFrame\(\)\)/);
  assert.match(ui, /state=reopen\(await file\.text\(\)\)/);
  assert.match(ui, /ticketStep/);
  assert.match(ui, /window\.DyeGateBench=benchApi/);
  assert.match(ui, /Middle screen/);
  assert.match(ui, /Outside the frame/);
});

test('style | new surfaces cover open/closed/pending slots and plan/certificate cards', async () => {
  const css = await source('style.css');
  for(const selector of ['.plan-grid','.plan-card','.cert-card','.slot-grid','.slot.pending','.slot.open','.slot.closed','.slot-order','.diag-block','.checks']){
    assert.match(css, new RegExp(selector.replace(/\./g,'\\.')));
  }
});
