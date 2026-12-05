import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {box,width,height,inField,slope} from '../src/stock.mjs';
import {plane,readRay} from '../src/rays.mjs';
import {frameAt,marks,mount,step} from '../src/camera.mjs';
import {raster,raysCsv} from '../src/records.mjs';
import {save,reopen} from '../src/archive.mjs';

const aim=(state,direction)=>step(state,{kind:'aim',direction});
const pin=(state,x,y)=>step(state,{kind:'peg',x,y});
const expose=state=>step(state,{kind:'expose'});
const quick=(id='marsh')=>expose(pin(pin(mount(id),2,1),4,2));
const ray=(id,d,x,y)=>readRay(id,d,box(id).front,x,y);
const photo=id=>frameAt(mount(id));
const source=relative=>readFile(new URL('../'+relative,import.meta.url),'utf8');

test('stock | two cassettes share front pins and original rear marks',()=>{
  assert.deepEqual(box('marsh').front,box('cinder').front);assert.deepEqual(box('marsh').rear,box('cinder').rear);
});
test('stock | only Cinder bears the hidden middle pin',()=>{
  assert.deepEqual(box('cinder').middle.filter(cell=>!box('marsh').middle.includes(cell)),['2:1']);
});
test('stock | every stock pin is a distinct interior address',()=>{
  for(const id of ['marsh','cinder'])for(const layer of ['front','middle']){
    const cells=box(id)[layer];assert.equal(new Set(cells).size,cells.length);
    assert.ok(cells.every(cell=>inField(...cell.split(':').map(Number))));
  }
});
test('stock | detector dimensions and exact signed directions stay fixed',()=>{
  assert.deepEqual([width,height],[7,4]);assert.deepEqual([-1,0,1].map(slope),[-1,0,1]);assert.throws(()=>slope(2));
});
test('stock | no unmounted or inherited object keys count as cassettes',()=>{
  assert.throws(()=>box('toString'),RangeError);assert.throws(()=>mount('other'),RangeError);
});

test('rays | a slanted rear ray visits different middle and front addresses',()=>{
  assert.deepEqual(ray('marsh',1,2,1),{x:2,y:1,front:0,middle:1,hit:'rear',at:2,mark:'A'});
});
test('rays | the clear and hidden pin rays separate at one oblique address',()=>{
  assert.equal(ray('marsh',1,3,1).hit,'empty');assert.equal(ray('cinder',1,3,1).hit,'middle');assert.equal(ray('cinder',1,3,1).at,2);
});
test('rays | leaving the glass and crossing an empty ray are distinct',()=>{
  assert.equal(ray('marsh',1,0,1).hit,'edge');assert.equal(ray('marsh',1,3,1).hit,'empty');assert.throws(()=>ray('marsh',0,7,1));
});
test('rays | first front hit wins over any middle screen or rear mark',()=>{
  assert.equal(ray('cinder',0,2,1).hit,'front');assert.equal(ray('cinder',0,2,1).mark,null);
});
test('rays | detector enumeration is row major in fixed rear coordinates',()=>{
  const frame=plane('marsh',-1,box('marsh').front);
  assert.equal(frame.length,28);assert.deepEqual(frame.slice(6,8).map(({x,y})=>[x,y]),[[6,0],[0,1]]);
});

test('camera | removing both actual front pins gives two rear marks only in Marsh',()=>{
  assert.deepEqual(marks(quick().frames[0]),[{mark:'A',x:2,y:1},{mark:'B',x:4,y:2}]);
  assert.deepEqual(marks(quick('cinder').frames[0]),[{mark:'B',x:4,y:2}]);
});
test('camera | opposite real steered shots expose complementary marks without pulling',()=>{
  const first=expose(aim(mount(),1));const second=expose(aim(first,-1));
  assert.deepEqual(second.frames.map(frame=>marks(frame).map(mark=>mark.mark)),[['A'],['B']]);assert.equal(second.everPulled.length,0);
});
test('camera | remounting a pulled pin preserves original completed photographs',()=>{
  const saved=quick();const changed=pin(saved,2,1);assert.equal(changed.frames[0].rays[9].mark,'A');assert.equal(frameAt(changed).rays[9].hit,'front');
});
test('camera | two removals of the same real pin count once on a roll',()=>{
  const next=pin(pin(pin(mount(),2,1),2,1),2,1);assert.deepEqual(next.everPulled,['2:1']);assert.ok(!next.front.includes('2:1'));
});
test('camera | no side or middle object can be changed by a front pin operation',()=>{
  const initial=mount('cinder');assert.throws(()=>pin(initial,3,1),RangeError);assert.deepEqual(initial.front,box('cinder').front);
});

test('records | the original straight native raster contains no hidden pin signal',()=>{
  assert.deepEqual(raster(photo('marsh')),raster(photo('cinder')));
});
test('records | the native image uses four numeric samples for each real cell',()=>{
  const pixels=raster(frameAt(aim(mount('cinder'),1)));assert.equal(pixels.length,112);
  assert.deepEqual([...pixels.slice(9*4,10*4)],[250,224,158,255]);assert.deepEqual([...pixels.slice(10*4,11*4)],[108,177,163,255]);
});
test('records | empty and edge are serialised separately in the native CSV',()=>{
  const csv=raysCsv(frameAt(aim(mount(),1)));assert.match(csv,/^0,1,-2,-1,edge,,$/m);assert.match(csv,/^3,1,1,2,empty,,$/m);
});
test('records | true first coordinates stay independent of receiver coordinates',()=>{
  const csv=raysCsv(frameAt(aim(mount('cinder'),1)));assert.match(csv,/^3,1,1,2,middle,2,$/m);
});
test('records | no frame row moves a rear marker to a separate layer coordinate',()=>{
  assert.match(raysCsv(frameAt(aim(mount(),1))),/^2,1,0,1,rear,2,A$/m);
});

test('archive | a saved one-photo roll opens and can gather the second real direction',()=>{
  const saved=expose(aim(mount(),1));const reloaded=reopen(save(saved));const done=expose(aim(reloaded,-1));
  assert.deepEqual(reloaded,saved);assert.deepEqual(done.frames.map(frame=>marks(frame)[0].mark),['A','B']);
});
test('archive | derived fake native image cells cannot override replay',()=>{
  const doc=JSON.parse(save(quick('cinder')));doc.frames=[quick('marsh').frames[0]];
  assert.deepEqual(marks(reopen(JSON.stringify(doc)).frames[0]).map(mark=>mark.mark),['B']);
});
test('archive | mixed or non-stock physical finger operations are rejected',()=>{
  const doc=JSON.parse(save(mount()));doc.actions=[{kind:'peg',x:3,y:1}];assert.throws(()=>reopen(JSON.stringify(doc)),RangeError);
});
test('archive | the current installed pins and direction survive an unfinished roll',()=>{
  const staged=aim(pin(mount('cinder'),2,1),-1);assert.deepEqual(reopen(save(staged)),staged);
});
test('archive | machine record version and roll limits are validated',()=>{
  assert.throws(()=>reopen('{"version":"other","actions":[]}'),RangeError);
  const doc=JSON.parse(save(mount()));doc.actions=Array(129).fill({kind:'aim',direction:0});assert.throws(()=>reopen(JSON.stringify(doc)),RangeError);
});

test('panel | normal page connects to the camera workbench',async()=>{
  assert.match(await source('index.html'),/type="module" src="src\/panel.mjs"/);assert.match(await source('index.html'),/id="detector"/);
});
test('panel | real controls dispatch physical exposures and pins',async()=>{
  const ui=await source('src/panel.mjs');assert.match(ui,/act\(\{kind:'peg',x,y\}\)/);assert.match(ui,/getElementById/);assert.match(ui,/act\(\{kind:'expose'\}\)/);
});
test('panel | current displayed rays feed the exported native image',async()=>{
  const ui=await source('src/panel.mjs');assert.match(ui,/ImageData\(raster\(frame\),width,height\)/);assert.match(ui,/canvas\.toBlob/);
});
test('panel | current inspection can visibly name the actual collision layer',async()=>{
  const ui=await source('src/panel.mjs');assert.match(ui,/Middle screen/);assert.match(ui,/Outside the frame/);
});
test('panel | native captured data and local portable replay are actionable',async()=>{
  const ui=await source('src/panel.mjs');assert.match(ui,/raysCsv\(activeFrame\(\)\)/);assert.match(ui,/state=reopen\(await file.text\(\)\)/);
});
