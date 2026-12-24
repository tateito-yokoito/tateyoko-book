// Only the horizontal rail jumps. Coordinates are in board or type units.
// Group close stems so a pair of strokes never becomes two little humps.
export function railJumps(y,left,right,stems,rails,unit) {
  const spans=[];
  for(const {x,half=0} of stems.slice().sort((a,b)=>a.x-b.x)){
    const prev=spans.at(-1);
    if(prev && x-half-prev.end<unit*1.7)prev.end=Math.max(prev.end,x+half);
    else spans.push({start:x-half,end:x+half});
  }
  return spans.map(({start,end},i)=>{
    const x=(start+end)/2;
    const radius=Math.min((end-start)/2+unit,x-left-.06*unit,right-x-.06*unit,
      x-(spans[i-1]?.end??-Infinity)-.85*unit,(spans[i+1]?.start??Infinity)-x-.85*unit);
    const room=rails.reduce((r,h)=>h.y<y && h.x1<x+radius && h.x2>x-radius
      ? Math.min(r,(y-h.y)*.64):r,unit);
    return {x,radius:Math.max(0,radius),rise:Math.min(room,radius)};
  });
}
export function jumpPath({x,radius,rise},y,dir=1) {
  return 'M '+(x-dir*radius)+' '+y+' A '+radius+' '+rise+' 0 0 '+(dir>0?1:0)+' '+(x+dir*radius)+' '+y;
}
