import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PLANS, MARK_COORDS, issueTicket, beginRun, endRun, ticketStep,
  sealCertificate, buildCertificate, chooseCertificate, saveTicket, reopenTicket,
  auditHandover, fitPlan, latestRun, pinTimelineFromEvents, pinAccount,
  frameFingerprint,
} from '../src/handover.mjs';
import {buildDiscriminationDossier, buildDossierDocument} from '../src/dossier.mjs';
import {raster} from '../src/records.mjs';
import {mount, step} from '../src/camera.mjs';
import {box} from '../src/stock.mjs';

const aim = (t,d) => ticketStep(t,{kind:'aim',direction:d});
const expose = t => ticketStep(t,{kind:'expose'});
const peg = (t,x,y) => ticketStep(t,{kind:'peg',x,y});

// Execute a canonical plan recipe inside a fresh run and end it.
function runPlan(ticket, planId, {saveGap = false} = {}){
  const plan = PLANS.find(p => p.id === planId);
  let t = beginRun(ticket, planId);
  let gapText = null;
  plan.recipe.forEach((op, i) => {
    t = ticketStep(t, op);
    // Simulate: after the first exposed photo of pin-min, save to disk and
    // reopen before the second direction/photo.
    if(saveGap && planId === 'pin-min' && op.kind === 'expose' && i === 1){
      gapText = saveTicket(t);
      t = reopenTicket(gapText);
    }
  });
  t = endRun(t);
  const run = latestRun(t, planId);
  return {ticket:t, run, gapText};
}

test('discrimination | the two d0 unpulled originals are identical real frames', () => {
  const d = buildDiscriminationDossier();
  assert.equal(d.identityCheck.direction0RasterIdentical, true);
  const [marsh, cinder] = d.shots;
  assert.equal(marsh.cassette, 'marsh');
  assert.equal(cinder.cassette, 'cinder');
  assert.equal(marsh.direction, 0);
  assert.equal(cinder.direction, 0);
  assert.deepEqual(marsh.pinsAtExposure, box('marsh').front);
  assert.deepEqual(cinder.pinsAtExposure, box('cinder').front);
  assert.deepEqual(raster(marsh.frame), raster(cinder.frame));
  // Neither straight original shows a rear mark: the shared front pins win.
  assert.deepEqual(marsh.frame.rays.filter(r => r.mark).map(r => r.mark), []);
  assert.deepEqual(cinder.frame.rays.filter(r => r.mark).map(r => r.mark), []);
});

test('discrimination | the oblique cell record names Cinder fixed middle at (2,1)', () => {
  const d = buildDiscriminationDossier();
  const shot = d.shots[2];
  assert.equal(shot.cassette, 'cinder');
  assert.equal(shot.direction, 1);
  assert.deepEqual(shot.point, {x:3,y:1});
  assert.equal(shot.cellRecord.ray.hit, 'middle');
  assert.deepEqual(shot.cellRecord.ray.at, {x:2,y:1});
  assert.equal(shot.cellRecord.ray.firstBlockLayer, 'middle');
  const cmp = d.comparisons[0];
  assert.equal(cmp.marsh.hit, 'empty');
  assert.equal(cmp.cinder.hit, 'middle');
  assert.deepEqual(cmp.cinder.at, {x:2,y:1});
  // The opposite slant distinguishes at cell (1,1) the same way.
  assert.equal(d.comparisons[1].cinder.hit, 'middle');
  assert.deepEqual(d.comparisons[1].cinder.at, {x:2,y:1});
  assert.equal(d.comparisons[1].marsh.hit, 'empty');
});

test('discrimination | dossier document packages operator-captured entries', () => {
  const d = buildDiscriminationDossier();
  const doc = buildDossierDocument(d.shots.map(s => ({
    id:s.id, role:s.role, cassette:s.cassette, direction:s.direction,
    pinsAtExposure:s.pinsAtExposure, point:s.point, cellRecord:s.cellRecord, frame:s.frame,
  })));
  assert.equal(doc.identityCheck.direction0RasterIdentical, true);
  assert.equal(doc.shots.length, 3);
  assert.match(doc.provenanceRule, /不得用正照为别盒补底印/);
});

test('ticket | issues a fresh Marsh ledger with separate accounting', () => {
  const t = issueTicket({now:'2026-12-05T09:00:00.000Z', ticketId:'HG-TEST-1'});
  assert.equal(t.cassette, 'marsh');
  assert.equal(t.id, 'marsh');
  assert.equal(t.direction, 0);
  assert.deepEqual(t.front, ['0:0','2:1','4:2','6:3']);
  assert.deepEqual(t.frames, []);
  assert.deepEqual(t.events, []);
  assert.deepEqual(t.everPulled, []);
  assert.deepEqual(t.runs, []);
  assert.deepEqual(t.certificates, []);
  assert.throws(() => issueTicket({cassette:'cinder'}), /只从刚装好的 Marsh 发出/);
});

test('ticket | pin-min plan really captures A then B with zero pin contact, across save/reopen', () => {
  let t = issueTicket({ticketId:'HG-PINMIN'});
  const {ticket, run, gapText} = runPlan(t, 'pin-min', {saveGap:true});
  t = ticket;
  assert.ok(gapText && gapText.includes('"activeRun"'));
  // The partial file held exactly one photo (A) before reopen.
  const partial = reopenTicket(gapText);
  assert.equal(partial.frames.length, 1);
  assert.deepEqual(partial.frames[0].rays.filter(r=>r.mark).map(r=>[r.mark,r.x,r.y]), [['A',2,1]]);
  assert.ok(partial.activeRun, 'mid-run state survives save/open');
  // Final ticket has the two real photos.
  assert.equal(t.frames.length, 2);
  assert.deepEqual(t.frames[0].rays.filter(r=>r.mark).map(r=>[r.mark,r.x,r.y]), [['A',2,1]]);
  assert.deepEqual(t.frames[1].rays.filter(r=>r.mark).map(r=>[r.mark,r.x,r.y]), [['B',4,2]]);
  assert.equal(t.everPulled.length, 0);
  assert.deepEqual(run.pinKeys, []);
  const fit = fitPlan(t, run, PLANS.find(p=>p.id==='pin-min'));
  assert.equal(fit.ok, true, fit.checks.filter(c=>!c.ok).map(c=>c.detail).join(';'));
  const cert = sealCertificate(t, run.runId, 'pin-min');
  assert.equal(cert.certificate.certificateId, 'CERT-HG-PINMIN-pin-min');
  assert.equal(cert.certificate.photos.length, 2);
  assert.deepEqual(cert.certificate.marks.map(m=>[m.label,m.coordinate]), [['A',{x:2,y:1}],['B',{x:4,y:2}]]);
  const aReading = cert.certificate.marks[0].readings[0];
  assert.equal(aReading.photoId, 'P01');
  assert.deepEqual(aReading.detectorCell, {x:2,y:1});
  assert.equal(aReading.direction, 1);
  assert.equal(aReading.hit, 'rear');
  assert.deepEqual(aReading.path, {frontX:0,middleX:1,rearX:2});
  const bReading = cert.certificate.marks[1].readings[0];
  assert.equal(bReading.photoId, 'P02');
  assert.deepEqual(bReading.detectorCell, {x:4,y:2});
  assert.equal(bReading.direction, -1);
  assert.deepEqual(bReading.path, {frontX:6,middleX:5,rearX:4});
  assert.deepEqual(cert.certificate.pinAccount.distinctTouched, []);
});

test('ticket | photo-min plan uses one d0 photo after pulling exactly two pins, reinstall keeps ledger', () => {
  let t = issueTicket({ticketId:'HG-PHOTOMIN'});
  const {ticket, run} = runPlan(t, 'photo-min');
  t = ticket;
  assert.equal(t.frames.length, 1);
  const frame = t.frames[0];
  assert.equal(frame.direction, 0);
  // The frozen photo records the pins AS THEY WERE AT EXPOSURE (both pulled).
  assert.deepEqual(frame.front, ['0:0','6:3']);
  // After the recipe's reinstall steps the live ticket bench is back to original.
  assert.deepEqual(t.front, ['0:0','2:1','4:2','6:3']);
  assert.deepEqual(frame.rays.filter(r=>r.mark).map(r=>[r.mark,r.x,r.y]), [['A',2,1],['B',4,2]]);
  assert.deepEqual(t.everPulled, ['2:1','4:2']);
  assert.deepEqual(run.pinKeys, ['2:1','4:2']);
  assert.deepEqual(run.pinTimeline.map(e=>[e.key,e.action]), [
    ['2:1','pull'],['4:2','pull'],['2:1','reinstall'],['4:2','reinstall'],
  ]);
  const fit = fitPlan(t, run, PLANS.find(p=>p.id==='photo-min'));
  assert.equal(fit.ok, true, fit.checks.filter(c=>!c.ok).map(c=>c.detail).join(';'));
  const {certificate} = sealCertificate(t, run.runId, 'photo-min');
  // The certificate's frozen photo still shows the two pins out at exposure.
  assert.equal(certificate.photos[0].front.length, 2);
  assert.deepEqual(certificate.pinAccount.distinctTouched, ['2:1','4:2']);
  assert.equal(certificate.pinAccount.totalPulls, 2);
  assert.equal(certificate.pinAccount.totalReinstalls, 2);
  const exposed = certificate.photos[0];
  assert.ok(!exposed.front.includes('2:1') && !exposed.front.includes('4:2'));
});

test('ticket | both arrangements run on one continuous ticket and both certificates coexist', () => {
  let t = issueTicket({ticketId:'HG-BOTH'});
  const first = runPlan(t, 'pin-min');
  t = first.ticket;
  const second = runPlan(t, 'photo-min');
  t = second.ticket;
  assert.equal(t.frames.length, 3);
  assert.equal(t.runs.length, 2);
  const c1 = sealCertificate(t, t.runs[0].runId, 'pin-min');
  t = c1.ticket;
  const c2 = sealCertificate(t, t.runs[1].runId, 'photo-min');
  t = c2.ticket;
  assert.equal(t.certificates.length, 2);
  t = chooseCertificate(t, c1.certificate.certificateId);
  assert.equal(t.choiceCertId, c1.certificate.certificateId);
  // Save → reopen round trip preserves runs, choice and sealed certificates.
  const reopened = reopenTicket(saveTicket(t));
  assert.equal(reopened.ticketId, t.ticketId);
  assert.equal(reopened.frames.length, 3);
  assert.equal(reopened.runs.length, 2);
  assert.equal(reopened.certificates.length, 2);
  assert.equal(reopened.choiceCertId, c1.certificate.certificateId);
  assert.deepEqual(reopened.certificates[0].photos[0].rays, t.certificates[0].photos[0].rays);
});

test('ticket | sealed certificate is immutable after later aiming and exposures', () => {
  let t = issueTicket({ticketId:'HG-IMMUT'});
  const {ticket, run} = runPlan(t, 'pin-min');
  t = ticket;
  const sealed = sealCertificate(t, run.runId, 'pin-min');
  t = sealed.ticket;
  const cert = sealed.certificate;
  assert.ok(Object.isFrozen(cert) && Object.isFrozen(cert.photos));
  const snapshot = JSON.stringify(cert.photos);
  t = aim(t, 0);
  t = expose(t);
  t = peg(t, 2, 1);
  assert.equal(cert.photos.length, 2);
  assert.equal(JSON.stringify(cert.photos), snapshot);
  assert.equal(t.frames.length, 3);
  // Reopened document still verifies against replay.
  const reopened = reopenTicket(saveTicket(t));
  assert.equal(reopened.certificates[0].photos.length, 2);
});

test('ticket | blocked original cells and live/other-cassette frames never count', () => {
  let t = issueTicket({ticketId:'HG-RULES'});
  // d0 with every original pin in place: both A and B are first-blocked at front.
  t = expose(t);
  const blockedRun = endRun({...t, activeRun:{runId:'R-X',planId:'pin-min',startedEventSeq:0,photoNumbers:[1],pinKeys:[],pinTimeline:[]}});
  const audit = auditHandover(blockedRun, [1], []);
  assert.equal(audit.ok, false);
  assert.equal(audit.readings.A.length, 0);
  assert.equal(audit.readings.B.length, 0);

  // Two photos both pointing at A only cover one mark.
  t = issueTicket({ticketId:'HG-DUP'});
  t = aim(t, 1); t = expose(t); // A
  t = aim(t, 1); t = expose(t); // A again
  const dup = auditHandover(t, [1,2], []);
  assert.equal(dup.readings.A.length, 2);
  assert.equal(dup.readings.B.length, 0);
  assert.equal(dup.ok, false);

  // A foreign cassette frame cannot be audited as this ticket's evidence.
  const cinderFrame = mount('cinder');
  const foreign = {...t, frames:[...t.frames, step(cinderFrame,{kind:'expose'}).frames[0]]};
  const foreignAudit = auditHandover(foreign, [1,3], []);
  assert.ok(foreignAudit.checks.find(c=>c.id==='own-cassette-only').ok === false);
});

test('ticket | more than two photos or more than two distinct pins fail certification', () => {
  let t = issueTicket({ticketId:'HG-LIMIT'});
  for(let i=0;i<3;i+=1){ t = aim(t, i===0?1:0); t = expose(t); }
  const tooMany = auditHandover(t, [1,2,3], []);
  assert.equal(tooMany.checks.find(c=>c.id==='max-two-photos').ok, false);

  // Three distinct front pins touched in one run breaks the pin cap.
  let u = issueTicket({ticketId:'HG-PINS3'});
  u = peg(u, 0, 0); u = peg(u, 2, 1); u = peg(u, 4, 2);
  u = aim(u, 0); u = expose(u);
  const timeline = pinTimelineFromEvents(u.events);
  const account = pinAccount(timeline);
  assert.deepEqual(account.distinctTouched.sort(), ['0:0','2:1','4:2']);
  const run = {runId:'R3', planId:'photo-min', photoNumbers:[1], pinKeys:account.distinctTouched, pinTimeline:timeline};
  const audit = auditHandover(u, [1], run.pinTimeline);
  assert.equal(audit.checks.find(c=>c.id==='max-two-distinct-pins').ok, false);
  assert.throws(() => buildCertificate(u, run, PLANS.find(p=>p.id==='photo-min')), /尚未合规/);
});

test('ticket | tampered certificate photos fail reopen verification', () => {
  let t = issueTicket({ticketId:'HG-TAMPER'});
  const {ticket, run} = runPlan(t, 'pin-min');
  t = ticket;
  const sealed = sealCertificate(t, run.runId, 'pin-min');
  t = sealed.ticket;
  const text = saveTicket(t);
  const doc = JSON.parse(text);
  doc.certificates[0].photos[0].rays[9].mark = 'B'; // mutate frozen-looking snapshot
  assert.throws(() => reopenTicket(JSON.stringify(doc)), /与动作回放不一致/);
  assert.throws(() => reopenTicket('{"version":"other"}'), /intact/);
  const tooManyActions = JSON.parse(saveTicket(issueTicket()));
  tooManyActions.actions = Array(129).fill({kind:'aim',direction:0});
  assert.throws(() => reopenTicket(JSON.stringify(tooManyActions)), /intact/);
});

test('ticket | plan catalog always offers exactly the two specified trade-offs', () => {
  assert.equal(PLANS.length, 2);
  assert.deepEqual(PLANS.map(p=>p.id), ['pin-min','photo-min']);
  assert.equal(PLANS[0].photoCount, 2);
  assert.equal(PLANS[0].distinctPins, 0);
  assert.equal(PLANS[1].photoCount, 1);
  assert.equal(PLANS[1].distinctPins, 2);
  for(const plan of PLANS){
    assert.match(plan.sacrifice, /牺牲/);
    assert.ok(plan.recipe.every(op => ['aim','expose','peg'].includes(op.kind)));
  }
  assert.equal(MARK_COORDS.A.x, 2); assert.equal(MARK_COORDS.A.y, 1);
  assert.equal(MARK_COORDS.B.x, 4); assert.equal(MARK_COORDS.B.y, 2);
  assert.ok(frameFingerprint({rays:[{x:1}]}).startsWith('fnv1a-'));
});
