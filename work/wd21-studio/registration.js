// Sampling is done within each individual cell. No tile can draw its neighbour.
const registration=(()=>{
 const w=1152,h=2144,zero=()=>({x:0,y:0,s:100,r:0})
 function split(bitmap,smart,delta=0){
  const c=size(w,h),g=c.getContext('2d',{willReadFrequently:true})
  g.drawImage(bitmap,0,0,w,h)
  const d=g.getImageData(0,0,w,h).data
  // Prefer seams with a coherent colour jump over many columns or rows.
  function edge(target,pad,vertical,start,end){
   const b=Math.round(target)
   if(!smart)return b
   let best=b,limit=0
   for(let n=b-pad;n<=b+pad;n++){
    let sum=0
    for(let j=start;j<end;j+=2){
     const a=(vertical?j*w+n:n*w+j)*4,t=a-(vertical?4:w*4)
     sum+=Math.min(140,(Math.abs(d[a]-d[t])+Math.abs(d[a+1]-d[t+1])+Math.abs(d[a+2]-d[t+2]))/3+Math.abs(d[a+3]-d[t+3]))
    }
    const score=sum*2/(end-start)-Math.abs(n-b)*.62+(n===b?8:0)
    if(score>limit){limit=score;best=n}
   }
   return best
  }
  const top=delta?576+delta:edge(576,54,false,0,w)
  const xs=[0,1,2,3,4].map(i=>i&&i<4?edge(288*i,22,true,top,h):288*i)
  const ys=Array.from({length:8},(_,i)=>i===7?h:i===0?top:edge(top+(h-top)*i/7,20,false,0,w))
  const boxes=[[0,0,576,top],[576,0,576,top]]
  for(let i=0;i<28;i++){
   const x=i%4,y=i>>2
   boxes.push([xs[x],ys[y],xs[x+1]-xs[x],ys[y+1]-ys[y]])
  }
  const frames=boxes.map(([x,y,a,b])=>{
   const tile=size(a,b);tile.getContext('2d').putImageData(g.getImageData(x,y,a,b),0,0);return tile
  })
  return {boxes,frames,top,src:c}
 }
 function transform(cv,img,t){
  const g=cv.getContext('2d'),w=cv.width,h=cv.height
  g.save();g.translate(w/2+t.x,h/2+t.y);g.rotate(t.r*Math.PI/180);g.scale(t.s/100,t.s/100)
  g.imageSmoothingQuality='low';g.drawImage(img,-w/2,-h/2,w,h);g.restore()
  return cv
 }
 const luminance=a=>Float32Array.from(a,c=>(c>>11)*2.25+(c>>5&63)*2.5+(c&31)*.86)
 // Compare the stable outer band of the face, bypassing most eyes and mouth.
 function match(frame,ref){
  const target=luminance(ref),source=luminance(pixels(transform(size(72,56),frame,zero()),ref)),samples=[]
  for(let y=1;y<55;y+=2)for(let x=1;x<71;x+=2)if(x<13||x>=59||y<10||y>=48)samples.push(y*72+x)
  function value(x,y,s,r){
   const a=r*Math.PI/180,co=Math.cos(a)*100/s,sn=Math.sin(a)*100/s
   let e=0
   for(const i of samples){
    const dx=i%72-35.5-x,dy=(i/72|0)-27.5-y
    const xx=Math.round(35.5+co*dx+sn*dy),yy=Math.round(27.5-sn*dx+co*dy)
    e+=xx>=0&&xx<72&&yy>=0&&yy<56?Math.min(80,Math.abs(target[i]-source[yy*72+xx])):24
   }
   return e/samples.length+.42*(Math.abs(x)+Math.abs(y))+.13*Math.abs(s-100)+.19*Math.abs(r)
  }
  const initial=value(0,0,100,0)
  let best=initial,t=zero()
  function test(x,y,s,r){
   const err=value(x,y,s,r)
   if(err<best){best=err;t={x,y,s,r}}
  }
  if(initial>2){
   for(let y=-6;y<=6;y++)for(let x=-6;x<=6;x++)test(x,y,100,0)
   const center=t
   for(let y=center.y-1;y<=center.y+1;y++)for(let x=center.x-1;x<=center.x+1;x++)
    for(let s=90;s<=110;s+=2)for(let r=-4;r<=4;r+=2)test(x,y,s,r)
  }
  // Reject speculative adjustments when the hair or the pose itself changed.
  if(best>initial*.91||initial-best<1.25||best>30){t=zero();best=initial}
  return {t,best,initial}
 }
 function compose(frame,ref,t){
  const cv=artLab.frame(ref,72)
  transform(cv,frame,t)
  return pixels(cv,ref)
 }
 function soften(out,ref){
  for(let j=0;j<out.length;j++){
   const x=j%72,y=j/72|0,m=Math.min(x,71-x,y,55-y)
   if(m<3)out[j]=mix(ref[j],out[j],m*11)
  }
  return out
 }
 return {split,zero,transform,match,compose,soften}
})()