export const width=7;
export const height=4;
export const directions=Object.freeze([-1,0,1]);
export const boxIds=Object.freeze(['marsh','cinder']);
export const inField=(x,y)=>Number.isInteger(x) && Number.isInteger(y) && x>=0 && x<width && y>=0 && y<height;
export const address=(x,y)=>`${x}:${y}`;
const posts=Object.freeze(['0:0','2:1','4:2','6:3']);
const standard=Object.freeze(['3:1','3:2','5:0','1:3']);
const base=Object.freeze({'2:1':'A','4:2':'B'});
const boxes=Object.freeze({
  marsh:Object.freeze({label:'Marsh',front:posts,middle:standard,rear:base}),
  cinder:Object.freeze({label:'Cinder',front:posts,middle:Object.freeze([...standard,'2:1']),rear:base}),
});

export function box(id){
  if(!boxIds.includes(id)) throw new RangeError('Choose a real cassette.');
  return boxes[id];
}

export function slope(value){
  if(!directions.includes(value)) throw new RangeError('Choose a marked lens direction.');
  return value;
}
