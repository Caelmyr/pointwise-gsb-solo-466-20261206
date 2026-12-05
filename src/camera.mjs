import {address,box,slope} from './stock.mjs';
import {plane} from './rays.mjs';

export function mount(id='marsh'){
  return {id,direction:0,front:[...box(id).front],everPulled:[],frames:[],events:[]};
}

export function frameAt(state){
  return {cassette:state.id,direction:state.direction,front:[...state.front],rays:plane(state.id,state.direction,state.front)};
}

export function marks(frame){
  return frame.rays.filter(ray=>ray.mark!==null).map(({mark,x,y})=>({mark,x,y}));
}

export function step(state,event){
  if(!event || typeof event!=='object') throw new TypeError('Choose a real camera operation.');
  if(state.events.length>=128) throw new RangeError('Save this roll and start another.');
  let result, entry;
  switch(event.kind){
    case 'aim': {
      const direction=slope(event.direction);
      result={direction};entry={kind:'aim',direction};break;
    }
    case 'peg': {
      const {x,y}=event;
      if(!Number.isInteger(x) || !Number.isInteger(y)) throw new RangeError('Choose an original front pin.');
      const key=address(x,y);
      if(!box(state.id).front.includes(key)) throw new RangeError('Choose an original front pin.');
      const stored=state.front.includes(key);
      const front=stored?state.front.filter(cell=>cell!==key):box(state.id).front.filter(cell=>cell===key || state.front.includes(cell));
      const everPulled=stored && !state.everPulled.includes(key)?[...state.everPulled,key]:state.everPulled;
      result={front,everPulled};entry={kind:'peg',x,y};break;
    }
    case 'expose': {
      if(state.frames.length>=30) throw new RangeError('This photo roll is full.');
      const frame={...frameAt(state),number:state.frames.length+1};
      result={frames:[...state.frames,frame]};entry={kind:'expose'};break;
    }
    default:throw new RangeError('Choose a real camera operation.');
  }
  return {...state,...result,events:[...state.events,entry]};
}
