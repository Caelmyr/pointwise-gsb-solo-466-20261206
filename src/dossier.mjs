// Dye Gate — cassette discrimination dossier (相别档案).
// The two direction-0 unpulled originals are produced by the real camera
// engine and are pixel-identical; the oblique Cinder shot at cell (3,1) exposes
// Cinder's own fixed middle grid at (2,1). Evidence never crosses cassettes:
// a Marsh straight photo is never used to invent a Cinder rear impression.
import {box} from './stock.mjs';
import {mount, step} from './camera.mjs';
import {readRay} from './rays.mjs';
import {raster} from './records.mjs';

export const DOSSIER_VERSION = 'dye-gate-discrimination-v1';

export function summarizeRay(ray){
  return {
    x:ray.x, y:ray.y,
    front:{x:ray.front, y:ray.y},
    middle:{x:ray.middle, y:ray.y},
    rear:{x:ray.x, y:ray.y},
    hit:ray.hit,
    at:ray.at === null ? null : {x:ray.at, y:ray.y},
    mark:ray.mark,
    firstBlockLayer:ray.hit === 'front' ? 'front' : ray.hit === 'middle' ? 'middle'
      : ray.hit === 'rear' ? 'rear' : ray.hit === 'edge' ? 'edge' : 'none',
  };
}

function arraysEqual(a, b){
  if(a.length !== b.length) return false;
  for(let i = 0; i < a.length; i += 1) if(a[i] !== b[i]) return false;
  return true;
}

function shotEntry(id, role, cassette, state, frame, point = null, cellRecord = null){
  return {
    id,
    role,
    cassette,
    direction:frame.direction,
    pinsAtExposure:[...frame.front],
    point,
    cellRecord,
    frame,
  };
}

// The one canonical, fully reproducible discrimination bundle executed from
// original installation state. Used by the saved record builder and tests.
export function buildDiscriminationDossier(now = new Date().toISOString()){
  const marshStraight = step(mount('marsh'), {kind:'expose'});
  const cinderStraight = step(mount('cinder'), {kind:'expose'});

  let cinderOblique = step(mount('cinder'), {kind:'aim', direction:1});
  cinderOblique = step(cinderOblique, {kind:'expose'});
  const obliqueFrame = cinderOblique.frames[0];
  const canonicalCell = obliqueFrame.rays[3 + 1 * 7]; // detector/rear cell (3,1)

  const marshAt31 = readRay('marsh', 1, box('marsh').front, 3, 1);
  const cinderAt31 = readRay('cinder', 1, box('cinder').front, 3, 1);
  const marshAt11 = readRay('marsh', -1, box('marsh').front, 1, 1);
  const cinderAt11 = readRay('cinder', -1, box('cinder').front, 1, 1);

  const marsh0Raster = raster(marshStraight.frames[0]);
  const cinder0Raster = raster(cinderStraight.frames[0]);

  return {
    version:DOSSIER_VERSION,
    kind:'dye-gate-discrimination-dossier',
    generatedAt:now,
    premise:'先各拍一份未拔针的方向 0 原照；两份看起来完全一样，不能拿 Marsh 正照给 Cinder 补出从未见到的底印。',
    coordinates:'Native 7×4 detector, origin (0,0) top-left; rear cell (x,y), direction d maps front (x−2d,y), middle (x−d,y), rear (x,y).',
    shots:[
      shotEntry('MARSH-D0', 'Marsh · 未拔针方向 0 原照', 'marsh', marshStraight, marshStraight.frames[0]),
      shotEntry('CINDER-D0', 'Cinder · 未拔针方向 0 原照', 'cinder', cinderStraight, cinderStraight.frames[0]),
      shotEntry('CINDER-D+1-CELL-3-1', '相别斜照 · Cinder d=+1 · 点原格 (3,1)', 'cinder', cinderOblique, obliqueFrame,
        {x:3, y:1}, {cell:{x:3,y:1}, ray:summarizeRay(canonicalCell)}),
    ],
    comparisons:[
      {
        direction:1,
        clickedCell:{x:3,y:1},
        marsh:summarizeRay(marshAt31),
        cinder:summarizeRay(cinderAt31),
        distinction:'同一斜路：Marsh 的中层没有 (2,1) 实件，(3,1) 是完整空路；Cinder 独有固定中栅 (2,1)，在中层首挡，真的所在层是 middle、位置 (2,1)。',
      },
      {
        direction:-1,
        clickedCell:{x:1,y:1},
        marsh:summarizeRay(marshAt11),
        cinder:summarizeRay(cinderAt11),
        distinction:'反向斜路同样在 Cinder 的固定中栅 (2,1) 首挡（点击原格 (1,1)）；Marsh 仍为空路。',
      },
    ],
    identityCheck:{
      direction0RasterIdentical:arraysEqual(marsh0Raster, cinder0Raster),
      direction0PixelSamples:marsh0Raster.length,
      note:'两份 d=0 原照的 7×4 逐格 RGBA 完全相同：A(2,1)、B(4,2) 的直路都先被两盒共有的原前针 (2,1)、(4,2) 挡住。',
    },
    provenanceRule:'每条原照只记录本盒真实曝光与当时在位针；相别靠 Cinder 自己斜照里首挡的中栅证明，不跨盒补造底印。',
  };
}

// Package captures the operator actually took through the shared page controls.
// Entries are frozen frame snapshots gathered by the discrimination card.
export function buildDossierDocument(entries, now = new Date().toISOString()){
  const marsh = entries.find(entry => entry.cassette === 'marsh' && entry.direction === 0);
  const cinder = entries.find(entry => entry.cassette === 'cinder' && entry.direction === 0);
  const identical = marsh && cinder
    ? arraysEqual(raster(marsh.frame), raster(cinder.frame))
    : null;
  return {
    version:DOSSIER_VERSION,
    kind:'dye-gate-discrimination-dossier',
    generatedAt:now,
    premise:'Marsh 与 Cinder 各一份未拔针方向 0 原照，加一条调到另一方向、点原格读到首挡层与位置的相别记录。',
    shots:entries.map(entry => JSON.parse(JSON.stringify(entry))),
    identityCheck:{
      direction0RasterIdentical:identical,
      note:identical ? '两份方向 0 原照逐格相同。' : '尚缺 Marsh/Cinder 其中一份方向 0 原照，不能下相同结论。',
    },
    provenanceRule:'原照与原格记录均来自本页真实曝光；不得用正照为别盒补底印。',
  };
}
