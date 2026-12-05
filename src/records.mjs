const color=Object.freeze({
  edge:[72,77,84,255],empty:[24,40,47,255],front:[232,143,82,255],middle:[108,177,163,255],A:[250,224,158,255],B:[183,183,246,255],
});

export function raster(frame){
  const pixels=new Uint8ClampedArray(frame.rays.length*4);
  for(const [i,ray] of frame.rays.entries()){
    pixels.set(color[ray.mark??ray.hit],i*4);
  }
  return pixels;
}

export function raysCsv(frame){
  const rows=frame.rays.map(({x,y,front,middle,hit,at,mark})=>[x,y,front,middle,hit,at??'',mark??'']);
  return 'x,y,front_x,middle_x,hit,hit_x,mark\n'+rows.map(row=>row.join(',')+'\n').join('');
}
