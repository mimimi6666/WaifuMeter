// Key the original tiles before scaling. Never resample an already-keyed result.
const matte=(()=>{
 const keys={green:[0,255,0],pink:[255,0,255]}
 const paint=(c,col)=>{c.fillStyle='rgb('+col.join(',')+')';c.fillRect(0,0,c.canvas.width,c.canvas.height)}
 function cut(src,mode='auto',tol=52,gaps='smart'){
  const w=src.width,h=src.height,n=w*h,cv=size(w,h),c=cv.getContext('2d',{willReadFrequently:true})
  c.drawImage(src,0,0)
  const im=c.getImageData(0,0,w,h),d=im.data,edge=[],bins=new Map()
  let clear=0,removed=0,holes=0,fringe=0
  for(let p=3;p<d.length;p+=4)if(!d[p])clear++
  const report=()=>{
   const key=removed?mode:null
   const desc=key?(key==='green'?'綠幕':key==='pink'?'洋紅幕':'邊緣底色')+' · 已移除 '+(100*removed/n).toFixed(1)+'%'+(holes?'，含 '+holes+' 處空隙':''):
    clear?'保留透明背景':mode==='none'?'保留原圖背景':'未找到符合的幕色'
   return {cv,n:removed,clear:clear+removed,key,desc,holes,fringe}
  }
  if(mode==='none')return report()
  for(let x=0;x<w;x++)edge.push(x,w*(h-1)+x)
  for(let y=1;y<h-1;y++)edge.push(y*w,y*w+w-1)
  tol=Math.max(0,Math.min(115,tol))
  const dist=(p,k)=>Math.max(Math.abs(d[p]-k[0]),Math.abs(d[p+1]-k[1]),Math.abs(d[p+2]-k[2]))
  // Estimate the real screen colour to accommodate shifted and compressed keys.
  // Auto mode requires saturated perimeter evidence even at high tolerance.
  const sample=Math.min(80,Math.max(42,tol))
  if(mode==='auto'){
   // A green costume cropped by one edge of a white or transparent sheet
   // is not a screen. Require some evidence along a second side as well.
   const count=(k,inset=0)=>{
    const top=(inset+1)*w,bottom=(h-inset-1)*w
    const sides=[0,0,0,0]
    for(const i of edge)if(d[i*4+3]>180&&dist(i*4,k)<=sample)
     sides[i<top?0:i>=bottom?1:i%w===inset?3:2]++
    const total=sides[0]+sides[1]+sides[2]+sides[3]
    return total-Math.max(...sides)>=.012*edge.length?total:0
   }
   let a=count(keys.green),b=count(keys.pink)
   if(Math.max(a,b)<.09*edge.length){
    // A thin outline on a generated sheet can hide the entire outer ring.
    // Require a broad, saturated screen on multiple inset edges to reseed.
    const maxInset=Math.floor(.04*Math.min(w,h))
    for(let r=2;r<=maxInset;r+=2){
     edge.length=0
     for(let x=r;x<w-r;x++)edge.push(r*w+x,(h-r-1)*w+x)
     for(let y=r+1;y<h-r-1;y++)edge.push(y*w+r,y*w+w-r-1)
     a=count(keys.green,r);b=count(keys.pink,r)
     if(Math.max(a,b)>.35*edge.length)break
    }
    if(Math.max(a,b)<=.35*edge.length)return report()
   }
   mode=a>=b?'green':'pink'
  }
  const chroma=mode==='green'||mode==='pink'
  let key=keys[mode]
  // A separator or outline may be close to the key but tinted. Once
  // the perimeter has identified a screen hue, count a sparse sample
  // of the interior too, so a thin coloured border cannot dominate it.
  const samples=chroma?edge.slice():edge
  if(chroma)for(let y=2;y<h;y+=4)for(let x=2;x<w;x+=4)samples.push(y*w+x)
  for(const i of samples){
   const p=i*4
   if(d[p+3]<180||chroma&&dist(p,key)>sample)continue
   const k=(d[p]>>4)*256+(d[p+1]>>4)*16+(d[p+2]>>4)
   const a=bins.get(k)||[0,0,0,0]
   a[3]++
   for(let j=0;j<3;j++)a[j]+=d[p+j]
   bins.set(k,a)
  }
  const peak=[...bins.values()].sort((a,b)=>b[3]-a[3])[0]
  if(peak&&(!chroma||peak[3]>.04*edge.length))key=peak.slice(0,3).map(u=>Math.round(u/peak[3]))
  if(!key)return report()
  // 0 = subject, 1 = near key, 2 = close match, 3 = already transparent,
  // 4 = visited / deliberately kept, 5 = outside, 6 = removed inner gap.
  const mask=new Uint8Array(n),q=new Uint32Array(n)
  const strict=Math.min(26,tol)
  for(let i=0;i<n;i++){
   const p=i*4
   if(!d[p+3])mask[i]=3
   else {
    const v=dist(p,key)
    if(v<=tol)mask[i]=v<=strict?2:1
   }
  }
  let end=0,strong=0
  function add(i){
   const a=mask[i]
   if(a===0||a>=4)return
   if(a===2)strong++
   mask[i]=4
   q[end++]=i
  }
  function flood(){
   for(let a=0;a<end;a++){
    const i=q[a],x=i%w
    if(x)add(i-1)
    if(x<w-1)add(i+1)
    if(i>=w)add(i-w)
    if(i<n-w)add(i+w)
   }
  }
  function erase(label){
   const start=removed
   for(let a=0;a<end;a++){
    const i=q[a],p=i*4+3
    mask[i]=label
    if(d[p]){removed++;d[p]=0}
   }
   if(label===6&&removed>start)holes++
  }
  for(const i of edge)add(i)
  flood();erase(5)
  const reach=Math.round(Math.min(w,h)*.14)
  function hairGap(){
   // Consider only screen-coloured gaps near the silhouette. Avoid compact
   // ornaments and interior clothing near the same hue as the background.
   if(strong<end*.18&&end>n*.00008)return false
   let l=w,r=0,t=h,b=0,il,ir,it,ib
   for(let a=0;a<end;a++){
    const i=q[a],x=i%w,y=(i/w)|0
    if(x<l){l=x;il=i}
    if(x>=r){r=x;ir=i}
    if(y<t){t=y;it=i}
    if(y>=b){b=y;ib=i}
   }
   const dx=r-l+1,dy=b-t+1
   if(end<n*.013&&Math.max(dx,dy)<1.7*Math.min(dx,dy)&&end>.7*dx*dy)return false
   // Broken hair contours produce tiny isolated chips of weaker chroma.
   // Use a short search for those; do not erase them deep inside a costume.
   const limit=strong>=end*.18?reach:Math.min(reach,Math.round(.035*Math.min(w,h)))
   if(Math.min(l,t,w-1-r,h-1-b)<=limit*.55)return true
   for(let s=1;s<=limit;s++){
    if(s<=l&&mask[il-s]===5||s<w-r&&mask[ir+s]===5||
       s<=t&&mask[it-s*w]===5||s<h-b&&mask[ib+s*w]===5)return true
   }
   return false
  }
  if(gaps===true||gaps==='smart'&&chroma){
   for(let i=0;i<n;i++)if(mask[i]===1||mask[i]===2){
    end=strong=0;add(i);flood()
    if(gaps===true||hairGap())erase(6)
   }
  }
  if(!removed)return report()
  if(chroma){
   // At hard edges, adjacent untouched foreground is often the best guess for
   // the colour hidden by antialiasing. Project mixed colours onto the FG/key
   // line. Follow the narrow chroma fringe of a resampled edge.
   // Stop extending at flat areas of solid colour or unrelated foreground.
   const green=mode==='green'
   const excess=p=>green?d[p+1]-Math.max(d[p],d[p+2]):Math.min(d[p],d[p+2])-d[p+1]
   const span=green?key[1]-Math.max(key[0],key[2]):Math.min(key[0],key[2])-key[1]
   const width=new Uint8Array(n),steps=[-1,1,-w,w]
   end=0
   for(let i=0;i<n;i++){
    if(mask[i]||excess(4*i)<20)continue
    const x=i%w
    if(!(x&&mask[i-1]>=5||x<w-1&&mask[i+1]>=5||mask[i-w]>=5||mask[i+w]>=5))continue
    width[i]=1;q[end++]=i
   }
   const radius=Math.min(7,Math.max(2,Math.ceil(Math.min(w,h)/100)))
   function extend(i,depth){
    if(!mask[i]&&!width[i]&&excess(4*i)>=20){width[i]=depth;q[end++]=i}
   }
   for(let k=0;k<end;k++){
    const i=q[k],x=i%w,depth=width[i]+1
    if(depth>radius)break
    if(x)extend(i-1,depth)
    if(x<w-1)extend(i+1,depth)
    if(i>=w)extend(i-w,depth)
    if(i<n-w)extend(i+w,depth)
   }
   for(let k=0;k<end;k++){
    const i=q[k],p=4*i,x=i%w
    // A flat 2x2 patch can be the very corner of coloured fabric.
    // Test it before unmixing so the corner cannot start an erosion.
    const similar=j=>!mask[j]&&d[4*j+3]&&Math.abs(d[p]-d[4*j])+Math.abs(d[p+1]-d[4*j+1])+Math.abs(d[p+2]-d[4*j+2])<9
    if((x&&similar(i-1)||x<w-1&&similar(i+1))&&(similar(i-w)||similar(i+w)))continue
    let err=20*20,u=0,solid=false
    for(const step of steps){
     for(let dist=1;dist<=radius+1;dist++){
      const j=i+step*dist
      if(j<0||j>=n||mask[j]||step===1&&x+dist>=w||step===-1&&x<dist)break
      if(width[j])continue
      const f=4*j
      if(excess(f)>20){
       if(Math.max(Math.abs(d[p]-d[f]),Math.abs(d[p+1]-d[f+1]),Math.abs(d[p+2]-d[f+2]))<16)solid=true
       break
      }
      const kr=key[0]-d[f],kg=key[1]-d[f+1],kb=key[2]-d[f+2]
      const r=d[p]-d[f],g=d[p+1]-d[f+1],b=d[p+2]-d[f+2]
      const v=(r*kr+g*kg+b*kb)/(kr*kr+kg*kg+kb*kb)
      if(v>.055&&v<.96){
       const e=(r-v*kr)**2+(g-v*kg)**2+(b-v*kb)**2
       if(e<err){err=e;u=v}
      }
      break
     }
    }
    if(solid)continue
    if(!u){
     // A stand-alone thin strand can have no uncontaminated neighbour.
     if(excess(p)<(width[i]===1?40:55))continue
     u=Math.min(.95,excess(p)/span)
    }
    for(let j=0;j<3;j++)d[p+j]=(d[p+j]-u*key[j])/(1-u)
    d[p+3]*=1-u
    fringe++
   }
   // Anti-aliased edges of two nearby strands can meet before either
   // reaches the exact key. Reduce isolated, high-chroma seams near
   // a cut, excluding retained shapes and solid patches of colour.
   if(gaps==='smart'||gaps===true){
    const near=Math.max(3,2*radius)
    for(let i=0;i<n;i++){
     const p=i*4
     if(mask[i]||d[p+3]===0||excess(p)<80)continue
     const x=i%w
     let found=false
     for(let t=1;t<=near;t++){
      if((x>=t&&mask[i-t]>=5)||(x+t<w&&mask[i+t]>=5)||mask[i-t*w]>=5||mask[i+t*w]>=5){found=true;break}
     }
     if(!found)continue
     let same=0
     for(const j of steps){
      const f=(i+j)*4
      if(d[f+3]&&Math.abs(d[p]-d[f])+Math.abs(d[p+1]-d[f+1])+Math.abs(d[p+2]-d[f+2])<14)same++
     }
     if(same>=2)continue
     const u=Math.min(.95,excess(p)/span)*Math.min(1,tol/46)
     for(let j=0;j<3;j++)d[p+j]=(d[p+j]-u*key[j])/(1-u)
     d[p+3]*=1-u
     fringe++
    }
   }
  }
  c.putImageData(im,0,0)
  return report()
 }
 function layer(cv){
  const d=cv.getContext('2d').getImageData(0,0,256,256).data
  const alpha=new Uint8Array(65536),fg=new Uint16Array(65536)
  let opaque=true
  for(let i=0;i<65536;i++){
   const p=i*4
   alpha[i]=d[p+3];fg[i]=enc(d[p],d[p+1],d[p+2])
   if(alpha[i]<255)opaque=false
  }
  return opaque?null:{alpha,fg}
 }
 function flatten(l,bg){
  return Uint16Array.from(l.fg,(c,i)=>mix(bg,c,Math.round(l.alpha[i]*32/255)))
 }
 function actor(k){
  const l=model.layers?.[k]
  const mask=l?null:Int32Array.from(model.body[k])
  if(mask)matchPaper(mask,model.theme[0],-1)
  const cv=size(256,256),g=cv.getContext('2d'),im=g.createImageData(256,256),p=new Uint32Array(im.data.buffer)
  for(let i=0;i<p.length;i++){
   const x=i%256,y=i>>8
   if(x>=102&&x<174&&y>=87&&y<143)p[i]=lookup[model.body[k][i]]
   else if(l){p[i]=lookup[l.fg[i]];im.data[i*4+3]=l.alpha[i]}
   else if(mask[i]!==-1)p[i]=lookup[model.body[k][i]]
  }
  g.putImageData(im,0,0);return cv
 }
 function home(){
  const cv=size(480,320),g=cv.getContext('2d')
  g.fillStyle=hex(model.theme[0]);g.fillRect(0,0,480,320)
  g.drawImage(artLab.frame(model.body[0],256),188,0,320,320)
  homeLayer=pixels(cv,model.theme[0])
 }
 function mark(){
  const cv=size(60,40),g=cv.getContext('2d')
  g.imageSmoothingQuality='high';g.drawImage(actor(0),40,27,204,136,0,0,60,40)
  writeMark(cv)
 }
 return {keys,paint,cut,layer,flatten,actor,home,mark}
})()