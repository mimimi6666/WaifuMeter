// Lossless horizontal changes against a full reference frame for each family.
// Keep the HTML small and only materialize the requested preview in the browser.
const assert=require('node:assert/strict')
module.exports=function pack({frames,names,recipes}){
 const index={},chunks=[],bases=new Map()
 let offset=0
 function append(b){chunks.push(b);offset+=b.length}
 assert.equal(names.length,frames.length)
 function family(n){return n.startsWith('gen-')?'gen':n.startsWith('W')?'power':'meter'}
 for(let i=0;i<names.length;i++){
  const name=names[i],src=frames[i],f=family(name)
  assert(!index[name]&&Buffer.isBuffer(src)&&src.length===307200)
  if(!bases.has(f)){
   bases.set(f,{off:offset,data:src})
   append(src)
  }
  const {off,data}=bases.get(f),start=offset
  // Include a few unchanged words where that avoids writing another header.
  for(let p=0;p<src.length;){
   if(src.readUInt16LE(p)===data.readUInt16LE(p)){p+=2;continue}
   const first=p
   p+=2
   while(p<src.length&&p-first<120000){
    if(src.readUInt16LE(p)===data.readUInt16LE(p)&&src.subarray(p,p+8).equals(data.subarray(p,p+8)))break
    p+=2
   }
   const h=Buffer.alloc(6)
   h.writeUInt32LE(first/2);h.writeUInt16LE((p-first)/2,4)
   append(h);append(src.subarray(first,p))
  }
  index[name]=[off/2,start/2,offset/2]
 }
 const payload=Buffer.concat(chunks)
 console.log('LCD scenes',names.length,'frames /',payload.length,'bytes')
 return {payload,spec:{index,recipes,length:offset}}
}