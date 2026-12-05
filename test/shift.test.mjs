import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SLOT_CARDS, A_KEY, B_KEY, COMMON_OPEN_KEYS, PENDING_KEYS,
  CANONICAL_EAST_PATH, solveBand, validateBand, diagnoseImpossibility,
  analyzeRealCard, analyzeMissingCard, buildShiftRecord, bandToSvg, describePath,
  isAdjacent,
} from '../src/shift.mjs';

test('shift | the two real cards each have exactly six open slots with the stated common five', () => {
  assert.deepEqual([...SLOT_CARDS.east.openKeys].sort(),
    ['2:1','2:2','3:1','3:2','4:1','4:2'].sort());
  assert.deepEqual([...SLOT_CARDS.west.openKeys].sort(),
    ['1:1','2:1','2:2','3:1','3:2','4:2'].sort());
  const common = COMMON_OPEN_KEYS;
  for(const key of common){
    assert.equal(SLOT_CARDS.east.statuses[key], 'open');
    assert.equal(SLOT_CARDS.west.statuses[key], 'open');
  }
  assert.equal(SLOT_CARDS.east.statuses['4:1'], 'open');
  assert.equal(SLOT_CARDS.east.statuses['1:1'], 'closed');
  assert.equal(SLOT_CARDS.west.statuses['1:1'], 'open');
  assert.equal(SLOT_CARDS.west.statuses['4:1'], 'closed');
  // Every one of the 28 cells has an explicit status.
  for(const card of [SLOT_CARDS.east, SLOT_CARDS.west]){
    assert.equal(Object.keys(card.statuses).length, 28);
    assert.ok(Object.values(card.statuses).every(s => ['open','closed','pending'].includes(s)));
  }
});

test('shift | missing-read card keeps exactly (1,1),(4,1) pending with one-open constraint', () => {
  assert.deepEqual(PENDING_KEYS, ['1:1','4:1']);
  const card = SLOT_CARDS.missing;
  assert.equal(card.statuses['1:1'], 'pending');
  assert.equal(card.statuses['4:1'], 'pending');
  for(const key of COMMON_OPEN_KEYS) assert.equal(card.statuses[key], 'open');
  assert.equal(card.statuses['0:0'], 'closed');
  assert.deepEqual(card.exactlyOneOpenOf, ['1:1','4:1']);
  const analysis = analyzeMissingCard();
  assert.deepEqual(analysis.awaitingRead, ['1:1','4:1']);
  assert.match(analysis.decision, /待读/);
  // Neither pending cell is silently treated as closed in the record statuses.
  assert.equal(analysis.statuses['1:1'], 'pending');
  assert.equal(analysis.statuses['4:1'], 'pending');
});

test('shift | card one paves the exact canonical A→B route using all six slots once', () => {
  const solved = solveBand(SLOT_CARDS.east.openKeys);
  assert.equal(solved.ok, true);
  assert.deepEqual(solved.path, ['2:1','2:2','3:2','3:1','4:1','4:2']);
  assert.deepEqual(solved.path, [...CANONICAL_EAST_PATH]);
  const validation = validateBand(solved.path, SLOT_CARDS.east.openKeys);
  assert.equal(validation.ok, true, validation.errors.join(';'));
  assert.equal(solved.path[0], A_KEY);
  assert.equal(solved.path.at(-1), B_KEY);
  assert.equal(new Set(solved.path).size, 6);
  for(let i=1;i<solved.path.length;i+=1) assert.ok(isAdjacent(solved.path[i-1], solved.path[i]));
  assert.match(describePath(solved.path), /A \(2,1\).*B \(4,2\)/);
});

test('shift | card two cannot be paved and the leaf (1,1) is the explicit reason', () => {
  const solved = solveBand(SLOT_CARDS.west.openKeys);
  assert.equal(solved.ok, false);
  const reasons = diagnoseImpossibility(SLOT_CARDS.west.openKeys);
  const leaf = reasons.find(r => r.code === 'leaf-slot-must-be-endpoint');
  assert.ok(leaf, 'expected a leaf-slot diagnosis');
  assert.deepEqual(leaf.cell, {key:'1:1', x:1, y:1});
  assert.deepEqual(leaf.onlyNeighbor, {x:2,y:1});
  assert.match(leaf.text, /死端/);
  assert.match(leaf.text, /A\(2,1\)/);
  const analysis = analyzeRealCard(SLOT_CARDS.west);
  assert.equal(analysis.band, null);
  assert.ok(analysis.impossible.some(r => r.cell?.key === '1:1'));
});

test('shift | missing card is decided conditionally by which pending cell is really open', () => {
  const analysis = analyzeMissingCard();
  const [if41, if11] = analysis.hypotheses;
  assert.equal(if41.resolvesPending, '4:1');
  assert.ok(if41.band);
  assert.deepEqual(if41.band.path, CANONICAL_EAST_PATH);
  assert.equal(if11.resolvesPending, '1:1');
  assert.equal(if11.band, null);
  assert.ok(if11.impossible.some(r => r.cell?.key === '1:1'));
  // The two hypotheses are mutually exclusive per the exactly-one-open fact.
  assert.deepEqual([...if41.openKeys].sort(), [...SLOT_CARDS.east.openKeys].sort());
  assert.deepEqual([...if11.openKeys].sort(), [...SLOT_CARDS.west.openKeys].sort());
});

test('shift | validator rejects jumps, repeats, early B, wrong endpoints and non-open cells', () => {
  const open = SLOT_CARDS.east.openKeys;
  assert.equal(validateBand(['2:1','3:1','4:1','4:2'], open).ok, false); // misses slots / length
  const diagonal = validateBand(['2:1','3:2','3:1','4:1','4:2'], open);
  // 2:1 -> 3:2 is diagonal
  assert.ok(diagonal.errors.some(e => /不是上下左右相邻/.test(e)));
  const repeat = validateBand(['2:1','2:2','3:2','3:2','3:1','4:1','4:2'], open);
  assert.ok(repeat.errors.some(e => /重复使用/.test(e)));
  const earlyB = validateBand(['2:1','2:2','3:2','4:2','3:1','4:1'], open);
  assert.ok(earlyB.errors.some(e => /不可先走到 B/.test(e)));
  const wrongStart = validateBand(['3:1','2:1','2:2','3:2','4:1','4:2'], open);
  assert.ok(wrongStart.errors.some(e => /必须从 A/.test(e)));
  const onClosed = validateBand(['2:1','1:1','2:2','3:2','3:1','4:2'], open);
  assert.ok(onClosed.errors.some(e => /不是该卡的实开槽/.test(e)));
  const good = validateBand(CANONICAL_EAST_PATH, open);
  assert.equal(good.ok, true);
});

test('shift | saved record contains the route, both verdicts, pending cells and upstream refs', () => {
  const upstream = {type:'ticket', ticketId:'HG-MASTER', choiceCertId:'CERT-HG-MASTER-pin-min',
    chosen:{certificateId:'CERT-HG-MASTER-pin-min', photoIds:['P01','P02'], marks:[{label:'A',coordinate:{x:2,y:1}},{label:'B',coordinate:{x:4,y:2}}]}};
  const record = buildShiftRecord({upstream, now:'2026-12-05T12:00:00.000Z'});
  assert.equal(record.kind, 'dye-gate-shift-record');
  assert.equal(record.marks.coordinatesMoved, false);
  assert.deepEqual(record.marks.A.coordinate, {x:2,y:1});
  assert.deepEqual(record.marks.B.coordinate, {x:4,y:2});
  assert.deepEqual(record.laidBand.path.map(p=>p.key), CANONICAL_EAST_PATH);
  assert.equal(record.laidBand.checks.ok, true);
  assert.match(record.conclusions.paved, /A \(2,1\)/);
  assert.match(record.conclusions.westBlocked, /\(1,1\)/);
  assert.match(record.conclusions.missingAwaiting, /\(1,1\)、\(4,1\)/);
  assert.deepEqual(record.awaitingRead, ['1:1','4:1']);
  assert.equal(record.cards.east.band.path.join(','), CANONICAL_EAST_PATH.join(','));
  assert.ok(record.cards.west.impossible.length >= 1);
  assert.equal(record.cards.missing.hypotheses.length, 2);
  assert.equal(record.upstream.ticketId, 'HG-MASTER');
  // The record is plain JSON-serializable.
  const text = JSON.stringify(record);
  assert.ok(text.includes('card-east') && text.includes('待读'));
});

test('shift | building a record with an invalid laid band throws', () => {
  assert.throws(() => buildShiftRecord({laidPath:['2:1','4:2']}), /铺带校验失败/);
});

test('shift | SVG renders the grid and numbered band', () => {
  const svg = bandToSvg(CANONICAL_EAST_PATH, SLOT_CARDS.east);
  assert.ok(svg.startsWith('<svg'));
  assert.match(svg, /<polyline/);
  assert.match(svg, />1</);
  assert.match(svg, /A/);
  assert.match(svg, /B/);
  const missingSvg = bandToSvg([], SLOT_CARDS.missing);
  assert.match(missingSvg, /待读/);
});
