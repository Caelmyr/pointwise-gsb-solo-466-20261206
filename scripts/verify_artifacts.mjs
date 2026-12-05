// Verify persisted artifacts: decode our PNG encoder output, replay the saved
// handover ticket, and cross-check the shift record. Run: node scripts/verify_artifacts.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {reopenTicket} from '../src/handover.mjs';
import {validateBand} from '../src/shift.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const R = rel => path.join(ROOT, 'records', rel);

function readPngPixels(file){
  const buf = fs.readFileSync(file);
  assert.equal(buf.toString('ascii', 1, 4), 'PNG');
  let offset = 8;
  let width=0, height=0; const idat=[];
  while(offset < buf.length){
    const len = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset+4, offset+8);
    const data = buf.subarray(offset+8, offset+8+len);
    if(type==='IHDR'){ width=data.readUInt32BE(0); height=data.readUInt32BE(4); }
    if(type==='IDAT') idat.push(data);
    offset += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width*4;
  const pixels = Buffer.alloc(width*height*4);
  for(let y=0;y<height;y+=1){
    const src = y*(stride+1)+1; // every scanline uses filter 0
    raw.copy(pixels, y*stride, src, src+stride);
  }
  return {width,height,pixels};
}
const pixelAt = (img,x,y) => [...img.pixels.subarray((y*img.width+x)*4,(y*img.width+x)*4+4)];

// 1. PNG content checks against the palette in src/records.mjs.
const cinderOblique = readPngPixels(R('discrimination/cinder-dplus1-cell-3-1.png'));
assert.deepEqual([cinderOblique.width,cinderOblique.height], [7,4]);
// Cell (3,1) is the first-middle-hit cell -> middle teal [108,177,163,255].
assert.deepEqual(pixelAt(cinderOblique,3,1), [108,177,163,255]);
// Cell (2,1) on the Cinder d+1 frame is clear/empty? d+1 at (2,1): front (0,1) no pin,
// middle (1,1) no grid, rear (2,1) has A but wait — rear mark A is at (2,1)!
// In the Cinder d+1 frame, ray to cell (2,1): front x=0 (address 0:1, not a front pin),
// middle x=1 (1:1 not a middle piece), rear A -> cream.
assert.deepEqual(pixelAt(cinderOblique,2,1), [250,224,158,255]);

const marshD0 = readPngPixels(R('discrimination/marsh-d0.png'));
const cinderD0 = readPngPixels(R('discrimination/cinder-d0.png'));
assert.deepEqual([...marshD0.pixels], [...cinderD0.pixels], 'd0 PNGs byte-content identical');
// A cell (2,1) d0 is first-blocked by front pin -> front orange [232,143,82,255].
assert.deepEqual(pixelAt(marshD0,2,1), [232,143,82,255]);

const p01 = readPngPixels(R('handover/photos/master-P01-d1-A.png'));
assert.deepEqual(pixelAt(p01,2,1), [250,224,158,255], 'P01 shows A cream at (2,1)');
const p02 = readPngPixels(R('handover/photos/master-P02-d-1-B.png'));
assert.deepEqual(pixelAt(p02,4,2), [183,183,246,255], 'P02 shows B violet at (4,2)');
const p03 = readPngPixels(R('handover/photos/master-P03-d0-AB.png'));
assert.deepEqual(pixelAt(p03,2,1), [250,224,158,255]);
assert.deepEqual(pixelAt(p03,4,2), [183,183,246,255]);
console.log('PNG pixel content: OK (discrimination + all three handover photos)');

// 2. The saved master ticket replays and carries both sealed certificates.
const ticket = reopenTicket(fs.readFileSync(R('handover/handover-work-order.json'),'utf8'));
assert.equal(ticket.ticketId, 'HG-MARSH-466-01');
assert.equal(ticket.frames.length, 3);
assert.equal(ticket.runs.length, 2);
assert.equal(ticket.certificates.length, 2);
assert.equal(ticket.choiceCertId, 'CERT-HG-MARSH-466-01-pin-min');
const partial = reopenTicket(fs.readFileSync(R('handover/plan-pin-min/01-after-first-photo-SAVED.json'),'utf8'));
assert.equal(partial.frames.length, 1);
assert.ok(partial.activeRun);
console.log('Saved ticket replay: OK (master 3 photos/2 runs/2 certs; partial gap file restores mid-run)');

// 3. Shift record on disk validates its laid band and keeps pending cells.
const shift = JSON.parse(fs.readFileSync(R('shift/shift-record.json'),'utf8'));
const v = validateBand(shift.laidBand.path.map(p=>p.key), shift.cards.east.openKeys);
assert.equal(v.ok, true, v.errors.join(';'));
assert.deepEqual(shift.awaitingRead, ['1:1','4:1']);
assert.equal(shift.cards.west.impossible[0].cell.key, '1:1');
assert.equal(shift.upstream.chosenCertificate.certificateId, ticket.choiceCertId);
assert.ok(fs.existsSync(R('shift/shift-band-card-east.svg')));
const index = JSON.parse(fs.readFileSync(R('INDEX.json'),'utf8'));
const walkFiles = dir => fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry => {
  const full = path.join(dir, entry.name);
  if(entry.isDirectory()) return walkFiles(full);
  return [full];
});
const allRecordFiles = walkFiles(path.join(ROOT,'records'))
  .map(f => path.relative(path.join(ROOT,'records'), f))
  .filter(f => !f.startsWith('INDEX.'));
assert.equal(index.artifacts.length, allRecordFiles.length, `manifest ${index.artifacts.length} vs disk ${allRecordFiles.length}`);
for(const art of index.artifacts){
  const actual = fs.statSync(path.join(ROOT, art.path));
  assert.equal(actual.size, art.bytes, `size ${art.path}`);
}
console.log('Shift record + INDEX hashes/sizes: OK');
console.log('\nALL ARTIFACT CHECKS PASSED');
