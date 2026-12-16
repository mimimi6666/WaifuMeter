// Theme recipes are reconstructed from three sets of output frames of the Rust renderer.
// Preserve native warning colours and channel inks that are independent of the theme.
function brush(t,r){
 if(typeof r==='number')return r
 const [i,j,n,mode]=r
 if(j===undefined)return t[i]
 const value=r=>r<6?t[r]:r===6?mix(t[0],t[2],23):r===7?mix(t[4],t[3],7):r
 const a=value(i),b=value(j)
 if(!mode)return mix(a,b,n)
 // scope_ui::blend565 uses the high endpoint of each quantization bin.
 if(mode===3){
  const ch=(v,k,m,s)=>(((v<<k|m)*(255-n)+255*n)>>s)
  return ch(a>>11,3,7,11)<<11|ch(a>>5&63,2,3,10)<<5|ch(a&31,3,7,11)
 }
 const chan=(a,b)=>mode===1?a+Math.trunc((b-a)*n/15):(a*(4-n)+b*n)>>2
 return chan(a>>11,b>>11)<<11|chan(a>>5&63,b>>5&63)<<5|chan(a&31,b&31)
}
const onMeter=m=>m===0||m===7||m===8
// WD17 compact buttons use the same rounded span as the firmware.
const inset=y=>[6,4,3,2,1,1][Math.min(y-207,242-y)]||0
function hold(x,y){
 const l=inset(y)
 return y>=207&&y<243&&x>=431+l&&x<467-l
}
function portrait(x,y){
 return y<255&&x>=263&&(y>=34||x>=310&&x<412)&&!hold(x,y)
}
function watermark(m,x,y,mark){
 if(m===2||m===3)return shade(mark,x-154,y-144)
 const u=(x-275)>>1,v=(y-176)>>1
 return (mark[v*30+(u>>1)]>>((u&1)*4))&15
}