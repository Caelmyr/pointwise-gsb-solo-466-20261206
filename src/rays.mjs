import {address,box,height,inField,slope,width} from './stock.mjs';

export function readRay(fixture, direction, installed, x,y){
  if(!inField(x,y)) throw new RangeError('Choose a detector cell.');
  slope(direction);
  const original=box(fixture);
  const front=x-2*direction;
  const middle=x-direction;
  const origin={x,y,front,middle};
  if(!inField(front,y) || !inField(middle,y)) return {...origin,hit:'edge',at:null,mark:null};
  if(installed.includes(address(front,y))) return {...origin,hit:'front',at:front,mark:null};
  if(original.middle.includes(address(middle,y))) return {...origin,hit:'middle',at:middle,mark:null};
  const mark=original.rear[address(x,y)]??null;
  return {...origin,hit:mark?'rear':'empty',at:mark?x:null,mark};
}

export function plane(fixture,direction,installed){
  return Array.from({length:width*height},(_,i)=>readRay(fixture,direction,installed,i%width,Math.floor(i/width)));
}
