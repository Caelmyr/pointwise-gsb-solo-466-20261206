// Dye Gate — execute the full two-mark handover scenario through the same pure
// engine the browser UI uses, and persist every queryable record under
// /workspace/records. Run: node scripts/build_records.mjs
//
//   1. Discrimination dossier: Marsh d0 + Cinder d0 (identical) + Cinder d+1
//      cell (3,1) cell record (first blocker middle @ (2,1)).
//   2. One master Marsh work-order ticket issued from original installation:
//      - arrangement pin-min executed with the save->reopen->second-photo gap;
//      - arrangement photo-min executed (pull 2:1 + 4:2, one d0 photo, reinstall);
//      - both certificates sealed; foreman chooses pin-min.
//   3. Independent shift record: paved east route, west impossibility,
//      missing-card pending cells + conditional outcomes, upstream links.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';

import {buildDiscriminationDossier} from '../src/dossier.mjs';
import {raysCsv, raster} from '../src/records.mjs';
import {
  issueTicket, beginRun, endRun, ticketStep, saveTicket, reopenTicket,
  sealCertificate, chooseCertificate, planById, fitPlan, latestRun,
} from '../src/handover.mjs';
import {buildShiftRecord, bandToSvg, CANONICAL_EAST_PATH, SLOT_CARDS} from '../src/shift.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'records');
const NOW = '2026-12-05T12:30:00.000Z'; // fixed scenario clock for stable records
const written = [];

function ensureDir(dir){ fs.mkdirSync(dir, {recursive:true}); }
function writeJson(rel, doc){
  const file = path.join(OUT, rel);
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, JSON.stringify(doc, null, 2) + '\n', 'utf8');
  written.push(rel);
  return file;
}
function writeText(rel, text){
  const file = path.join(OUT, rel);
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, text, 'utf8');
  written.push(rel);
  return file;
}
function sha256(file){ return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }

// Minimal dependency-free 7x4 RGBA PNG encoder (one raster sample per cell,
// exactly like the browser's native canvas export).
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for(let n=0;n<256;n+=1){ let c=n; for(let k=0;k<8;k+=1) c = c&1 ? 0xedb88320 ^ (c>>>1) : c>>>1; table[n]=c>>>0; }
  return table;
})();
function crc32(buf){ let c=0xffffffff; for(const b of buf){ c = CRC_TABLE[(c ^ b) & 0xff] ^ (c>>>8); } return (c ^ 0xffffffff)>>>0; }
function pngBuffer(width, height, rgba){
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr.writeUInt8(8, 8); ihdr.writeUInt8(6, 9); // 8-bit RGBA
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for(let y=0;y<height;y+=1){
    raw[y*(stride+1)] = 0; // filter: none
    Buffer.from(rgba.buffer, rgba.byteOffset + y*stride, stride).copy(raw, y*(stride+1)+1);
  }
  const idat = zlib.deflateSync(raw, {level:9});
  return Buffer.concat([
    Buffer.from([137,80,78,71,13,10,26,10]),
    chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0)),
  ]);
}
function writePng(rel, frame){
  const file = path.join(OUT, rel);
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, pngBuffer(7, 4, raster(frame)));
  written.push(rel);
}

// ---------------------------------------------------------------------------
// 1. Discrimination dossier
// ---------------------------------------------------------------------------
const dossier = buildDiscriminationDossier(NOW);
writeJson('discrimination/discrimination-dossier.json', dossier);
for(const shot of dossier.shots){
  const slug = ({
    'MARSH-D0':'marsh-d0',
    'CINDER-D0':'cinder-d0',
    'CINDER-D+1-CELL-3-1':'cinder-dplus1-cell-3-1',
  })[shot.id] ?? shot.id.toLowerCase().replace(/[^a-z0-9]+/g,'-');
  writePng(`discrimination/${slug}.png`, shot.frame);
  writeText(`discrimination/${slug}.csv`, raysCsv(shot.frame));
}
writeJson('discrimination/cell-record-cinder-d+1-cell-3-1.json', {
  id:'CELL-CINDER-D+1-(3,1)',
  sourcePhoto:dossier.shots[2].id,
  cassette:'cinder', direction:1, clickedCell:{x:3,y:1},
  record:dossier.shots[2].cellRecord,
  marshSameCell:dossier.comparisons[0].marsh,
  meaning:'Cinder 独有固定中栅 (2,1) 在该斜路上中层首挡；Marsh 同格为完整空路。',
});
console.log('discrimination: d0 identical =', dossier.identityCheck.direction0RasterIdentical,
  '| canonical cell =', JSON.stringify(dossier.shots[2].cellRecord.ray.hit),
  JSON.stringify(dossier.shots[2].cellRecord.ray.at));

// ---------------------------------------------------------------------------
// 2. Master handover ticket, fresh Marsh, both arrangements + save/reopen gap
// ---------------------------------------------------------------------------
const TICKET_ID = 'HG-MARSH-466-01';
let ticket = issueTicket({
  ticketId:TICKET_ID, issuedAt:NOW,
  dossierRef:{kind:'dye-gate-discrimination-dossier', file:'records/discrimination/discrimination-dossier.json',
    generatedAt:dossier.generatedAt, direction0RasterIdentical:dossier.identityCheck.direction0RasterIdentical,
    distinguishingCell:'Cinder d=+1 (3,1) -> middle @ (2,1)'},
});

// --- Arrangement A: pin-min (2 photos, 0 pins), with the required gap ------
ticket = beginRun(ticket, 'pin-min');
ticket = ticketStep(ticket, {kind:'aim', direction:1});
ticket = ticketStep(ticket, {kind:'expose'}); // P01 = A at (2,1)
const partialText = saveTicket(ticket);
writeText('handover/plan-pin-min/01-after-first-photo-SAVED.json', partialText);
// Operator closes/reopens the saved ticket and adds the second photo.
let reopened = reopenTicket(partialText);
assert(reopened.frames.length === 1, 'partial ticket must contain exactly one photo');
assert(reopened.activeRun?.planId === 'pin-min', 'mid-run must survive reopen');
ticket = reopened;
ticket = ticketStep(ticket, {kind:'aim', direction:-1});
ticket = ticketStep(ticket, {kind:'expose'}); // P02 = B at (4,2)
ticket = endRun(ticket);
const pinMinRun = latestRun(ticket, 'pin-min');
const pinMinFit = fitPlan(ticket, pinMinRun, planById('pin-min'));
assert(pinMinFit.ok, 'pin-min must comply: ' + pinMinFit.checks.filter(c=>!c.ok).map(c=>c.detail).join(';'));
// Explicit companion to the saved partial: the ticket after reopen + second photo.
writeText('handover/plan-pin-min/02-pin-min-completed-after-reopen.json', saveTicket(ticket));

// --- Arrangement B: photo-min (1 d0 photo, 2 pins pulled then reinstalled) --
ticket = beginRun(ticket, 'photo-min');
ticket = ticketStep(ticket, {kind:'peg', x:2, y:1}); // pull
ticket = ticketStep(ticket, {kind:'peg', x:4, y:2}); // pull
ticket = ticketStep(ticket, {kind:'aim', direction:0});
ticket = ticketStep(ticket, {kind:'expose'});         // P03 = A+B together
ticket = ticketStep(ticket, {kind:'peg', x:2, y:1});  // reinstall
ticket = ticketStep(ticket, {kind:'peg', x:4, y:2});  // reinstall
ticket = endRun(ticket);
const photoMinRun = latestRun(ticket, 'photo-min');
const photoMinFit = fitPlan(ticket, photoMinRun, planById('photo-min'));
assert(photoMinFit.ok, 'photo-min must comply: ' + photoMinFit.checks.filter(c=>!c.ok).map(c=>c.detail).join(';'));

// --- Certificates + foreman choice ----------------------------------------
const sealedPinMin = sealCertificate(ticket, pinMinRun.runId, 'pin-min');
ticket = sealedPinMin.ticket;
const sealedPhotoMin = sealCertificate(ticket, photoMinRun.runId, 'photo-min');
ticket = sealedPhotoMin.ticket;
ticket = chooseCertificate(ticket, sealedPinMin.certificate.certificateId);

writeJson('handover/certificate-pin-min.json', sealedPinMin.certificate);
writeJson('handover/certificate-photo-min.json', sealedPhotoMin.certificate);
writeText('handover/handover-work-order.json', saveTicket(ticket));
writeJson('handover/plan-comparison.json', {
  decidedAt:NOW,
  criterion:'两条都是真正拍齐 A=(2,1)、B=(4,2) 的合规取法；一次交接用证 ≤2 张、拔针 ≤2 颗不同前针。',
  plans:[
    {
      id:'pin-min', label:'尽量少碰前针',
      photosUsed:2, directions:[1,-1], distinctPinsTouched:0,
      photoIds:sealedPinMin.certificate.photos.map(p=>p.photoId),
      marks:sealedPinMin.certificate.marks.map(m=>({label:m.label, coordinate:m.coordinate, readFrom:m.readings.map(r=>({photo:r.photoId,cell:r.detectorCell,direction:r.direction}))})),
      sacrifice:'比另一方案多用 1 张原照、多一个实方向（共 2 张照）；不碰任何前针，固定中栅原样。',
      certificate:sealedPinMin.certificate.certificateId,
      compliant:pinMinFit.ok,
    },
    {
      id:'photo-min', label:'尽量少用原照片',
      photosUsed:1, directions:[0], distinctPinsTouched:2,
      pins:['2:1','4:2'], pinActions:photoMinRun.pinTimeline,
      photoIds:sealedPhotoMin.certificate.photos.map(p=>p.photoId),
      marks:sealedPhotoMin.certificate.marks.map(m=>({label:m.label, coordinate:m.coordinate, readFrom:m.readings.map(r=>({photo:r.photoId,cell:r.detectorCell,direction:r.direction}))})),
      sacrifice:'只用 1 张原照；但实际拔过 (2,1)、(4,2) 两颗不同前针（上限），曝光后装回仍计触碰。',
      certificate:sealedPhotoMin.certificate.certificateId,
      compliant:photoMinFit.ok,
    },
  ],
  foremanChoice:sealedPinMin.certificate.certificateId,
});
writeJson('handover/foreman-decision.json', {
  decidedAt:NOW,
  foreman:'领班（值班长）',
  selectedCertificateId:sealedPinMin.certificate.certificateId,
  selectedPlan:'pin-min',
  rationale:'两种取法都真实拍齐 A、B：pin-min 用 2 张原照但零前针触碰；photo-min 只用 1 张原照但实际拔过 2 颗前针（装回仍记账）。本次选少碰前针的方案交班，牺牲一项原照数量；另一方案证并存可复核。',
  alternatives:[sealedPhotoMin.certificate.certificateId],
});

// Export every master photo as original PNG + ray CSV for direct retrieval.
for(const frame of ticket.frames){
  const marks = frame.rays.filter(r=>r.mark).map(r=>r.mark).join('') || 'none';
  writePng(`handover/photos/master-P${String(frame.number).padStart(2,'0')}-d${frame.direction}-${marks}.png`, frame);
  writeText(`handover/photos/master-P${String(frame.number).padStart(2,'0')}-d${frame.direction}.csv`, raysCsv(frame));
}
console.log('handover: master photos =', ticket.frames.length,
  '| runs =', ticket.runs.map(r=>`${r.planId}[${r.photoNumbers.join(',')}]`).join(' '),
  '| certs =', ticket.certificates.length, '| choice =', ticket.choiceCertId);

// ---------------------------------------------------------------------------
// 3. Independent shift record, linked to the same upstream photos/marks
// ---------------------------------------------------------------------------
const upstream = {
  type:'master-handover-work-order',
  workOrderFile:'records/handover/handover-work-order.json',
  ticketId:TICKET_ID,
  issuedAt:NOW,
  foremanChoice:'pin-min',
  chosenCertificate:{
    certificateId:sealedPinMin.certificate.certificateId,
    file:'records/handover/certificate-pin-min.json',
    planId:'pin-min',
    photoIds:sealedPinMin.certificate.photos.map(p=>p.photoId),
    directions:sealedPinMin.certificate.photos.map(p=>p.direction),
    marks:sealedPinMin.certificate.marks.map(m=>({label:m.label, coordinate:m.coordinate})),
  },
  alternateCertificate:{
    certificateId:sealedPhotoMin.certificate.certificateId,
    file:'records/handover/certificate-photo-min.json',
    planId:'photo-min',
    photoIds:sealedPhotoMin.certificate.photos.map(p=>p.photoId),
  },
  discriminationDossier:'records/discrimination/discrimination-dossier.json',
  samePhysicalMarks:true,
};
const shiftRecord = buildShiftRecord({upstream, now:NOW});
writeJson('shift/shift-record.json', shiftRecord);
writeText('shift/shift-band-card-east.svg', bandToSvg(CANONICAL_EAST_PATH, SLOT_CARDS.east, {title:'接班台铺带 · 实卡一 A→B'}));
writeText('shift/shift-band-route.txt', [
  'Dye Gate 接班台铺带结果',
  '实卡一（共同五槽 + (4,1)）实际来路：',
  shiftRecord.laidBand.description,
  '',
  '实卡二（(4,1) 换成 (1,1)）不能铺成：',
  ...shiftRecord.cards.west.impossible.map(r=>'  - ' + r.text),
  '',
  '缺读卡待读两格：(1,1)、(4,1)，已知恰有一格实开：',
  ...shiftRecord.cards.missing.hypotheses.map(h=>`  - 若 ${h.resolvesPending} 开：${h.band ? h.band.path.join(' → ') : '不可铺（死端 (1,1)）'}`),
].join('\n') + '\n');
console.log('shift: east path =', shiftRecord.laidBand.description);
console.log('shift: west reasons =', shiftRecord.cards.west.impossible.length,
  '| missing hypotheses =', shiftRecord.cards.missing.hypotheses.length);

// ---------------------------------------------------------------------------
// 4. Manifest + human index with hashes
// ---------------------------------------------------------------------------
const files = written.filter(rel => !rel.startsWith('INDEX'));
const manifest = {
  generatedAt:NOW,
  scenario:'gsb_solo_466_1 · Dye Gate two-mark handover',
  coordinateConvention:'Native 7x4 detector, origin (0,0) top-left; front (x-2d,y), middle (x-d,y), rear (x,y).',
  artifacts:files.map(rel => {
    const file = path.join(OUT, rel);
    const stat = fs.statSync(file);
    return {path:`records/${rel}`, bytes:stat.size, sha256:sha256(file)};
  }),
  keyFacts:{
    discriminationD0RasterIdentical:dossier.identityCheck.direction0RasterIdentical,
    distinguishingCell:'Cinder d=+1 (3,1) -> middle @ (2,1); Marsh (3,1) empty',
    plans:{
      'pin-min':{photos:2, distinctPins:0, route:'d+1 P01 A(2,1); d-1 P02 B(4,2)', certificate:sealedPinMin.certificate.certificateId},
      'photo-min':{photos:1, distinctPins:2, route:'d0 P03 A(2,1)+B(4,2) with 2:1 & 4:2 pulled', certificate:sealedPhotoMin.certificate.certificateId},
    },
    foremanChoice:sealedPinMin.certificate.certificateId,
    shiftEastPath:CANONICAL_EAST_PATH.join(' -> '),
    shiftWestBlocker:'leaf open slot (1,1) has only neighbor A(2,1); endpoints fixed A/B',
    shiftMissingPending:['1:1','4:1'],
  },
};
writeJson('INDEX.json', manifest);

const indexMd = [
  '# Dye Gate · 两底印交接与接班铺带 · 档案索引',
  '',
  `生成时间（场景时钟）：${NOW}`,
  '',
  '## 1. 相别核对（先于交接单，独立档案）',
  '- `discrimination/discrimination-dossier.json` — Marsh/Cinder 各一份未拔针 d=0 原照 + Cinder d=+1 相别斜照与全部格记录。',
  '- 两份 d=0 原照 7×4 RGBA **逐格相同**（见档案 `identityCheck`）；A/B 直路先被共有前针 (2,1)、(4,2) 挡住。',
  '- 相别证据：Cinder d=+1 点原格 **(3,1)**，首挡为**固定中栅中层 @ (2,1)**；Marsh 同格是完整空路。',
  '- 原照 PNG/CSV：`discrimination/marsh-d0.png|csv`、`cinder-d0.png|csv`、`cinder-dplus1-cell-3-1.png|csv`；格记录 `cell-record-cinder-d+1-cell-3-1.json`。',
  '',
  '## 2. Marsh 两底印交接单（原装起单独计）',
  `- 主工单：\`handover/handover-work-order.json\`（ticket ${TICKET_ID}，含两段真实执行、两份封存证、领班选择）。`,
  '- 存盘→打开补第二张的实证：`handover/plan-pin-min/01-after-first-photo-SAVED.json`（仅 P01=A，含进行中的 run）经 `reopenTicket` 回放补 P02=B，完成态见 `02-pin-min-completed-after-reopen.json`。',
  '- 两工况对比矩阵：`handover/plan-comparison.json`（照片数/方向/拔针数/牺牲项/读取格/证号）。',
  '- 方案一 **少碰前针**（领班选定）：2 张原照、0 颗前针；P01 d=+1 在 (2,1) 读 A，P02 d=−1 在 (4,2) 读 B。证：`handover/certificate-pin-min.json`。',
  '- 方案二 **少用原照片**：1 张 d=0 原照 P03 同收 A、B；实际拔过 (2,1)、(4,2) 两颗不同前针并装回（拔针账含 pull/reinstall，触碰不清）。证：`handover/certificate-photo-min.json`。',
  '- 每张原照 PNG/CSV：`handover/photos/`。领班决定：`handover/foreman-decision.json`。',
  '- 每条证保留：所用原照冻结快照、每张方向与曝光时在位针、A/B 原坐标与读取格/路径、合规校验、实际拔针账。',
  '',
  '## 3. 接班台独立记录',
  '- `shift/shift-record.json` — 三份来卡的 7×4 全格状态、铺带校验、结论与上游引用。',
  '- 实卡一可铺成的实际来路：**A(2,1) → (2,2) → (3,2) → (3,1) → (4,1) → B(4,2)**（六槽各一次，全相邻）。图：`shift/shift-band-card-east.svg`，文本：`shift/shift-band-route.txt`。',
  '- 实卡二（(4,1) 换成 (1,1)）**不能铺成**：(1,1) 是仅邻 A 的死端实槽，度数 1 只能当端点，而端点固定 A、B。',
  '- 缺读卡：**待读 (1,1)、(4,1) 两格**（已知恰一开）；(4,1) 开则复现实卡一路径，(1,1) 开则不可铺；未读格一律保持 pending。',
  '',
  '## 4. 完整性',
  '- `INDEX.json` 列出每个文件字节数与 sha256。',
  '- 复算：`node scripts/build_records.mjs`；测试：`node --test`。',
].join('\n');
writeText('INDEX.md', indexMd);

console.log(`\nWrote ${written.length} files under records/`);
console.log('INDEX:', path.join(OUT, 'INDEX.json'));
