import {mount,step} from './camera.mjs';
const version='dye-gate-v1';

export function save(state){
  return JSON.stringify({version,cassette:state.id,actions:state.events},null,2)+'\n';
}

export function reopen(text){
  const doc=JSON.parse(text);
  if(doc?.version!==version || !Array.isArray(doc.actions) || doc.actions.length>128){
    throw new RangeError('Choose an intact Dye Gate roll.');
  }
  return doc.actions.reduce(step,mount(doc.cassette));
}
