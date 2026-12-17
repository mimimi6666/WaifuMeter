// UI preferences never participate in a skin, undo snapshot or measurement.
const preferences=(()=>{
 const device=$('modelSelect'),language=$('langSelect')
 const choices=['zh-Hant','zh-Hans','en']
 const dict={...wmUI,...wmActions,...wmLab,...wmMeter}, parts={...wmActionParts,...wmLabParts}
 const keys=Object.keys(parts).filter(Boolean).sort((a,b)=>b.length-a.length)
 const fragments=new RegExp(keys.map(k=>k.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g,'\\$&')).join('|'),'gu')
 const original=new WeakMap(),attrs=['title','aria-label','placeholder','alt']
 const han=/[\u3400-\u9fff]/
 let index=-1
 function translate(s){
  if(index<0||!han.test(s))return s
  const trimmed=s.trim(),pair=dict[trimmed]||parts[trimmed]
  if(pair)return s.replace(trimmed,()=>pair[index])
  return s.replace(fragments,k=>parts[k][index])
 }
 // Save a keyed source per node, even where the code refreshes the same
 // status during an animation. Always translate from the original phrase.
 function local(node,attr){
  const value=attr?node.getAttribute(attr):node.data
  if(value==null)return
  const before=original.get(node),prior=before?.[attr]
  const source=prior&&value===prior.shown?prior.source:value
  if(prior&&prior.source!==source&&!han.test(source))delete before[attr]
  if(!han.test(source))return
  const shown=translate(source)
  const memo=before||Object.create(null)
  memo[attr]={source,shown}
  original.set(node,memo)
  if(value!==shown){
   if(attr)node.setAttribute(attr,shown)
   else node.data=shown
  }
 }
 function visit(node){
  if(node.nodeType===3){local(node,'');return}
  if(node.nodeType!==1||node.matches('script,style,svg,canvas,[translate=no]')){
   if(node.nodeName==='CANVAS')local(node,'aria-label')
   return
  }
  for(const a of attrs)if(node.hasAttribute(a))local(node,a)
  for(const child of node.childNodes)visit(child)
 }
 // Include generated picker items and notices, never the embedded binary assets.
 const observer=new MutationObserver(list=>{
  for(const m of list){
   if(!m.target.isConnected||m.target.parentElement?.closest('script,style,[translate=no]'))continue
   if(m.type==='childList'){for(const n of m.addedNodes)if(n.isConnected)visit(n)}
   else if(m.type==='attributes')local(m.target,m.attributeName)
   else local(m.target,'')
  }
 })
 const root='WaifuMeter.WD19.'
 function restore(el){
  try{
   const value=localStorage.getItem(root+el.id)
   if(Array.from(el.options).some(o=>o.value===value))el.value=value
  }catch{} // Local files or private windows may disable site storage.
 }
 function remember(el){try{localStorage.setItem(root+el.id,el.value)}catch{}}
 function updateModel(){
  const id=device.value
  // The model badge is painted from the same choice as the bezel.
  const title=['主題編輯器','主题编辑器','Theme Editor'][index+1]
  document.title='WaifuMeter · '+id+' '+title+' · WD23'
  $('bezelModel').textContent=id
  if(model)refresh()
  document.documentElement.dataset.model=id
 }
 function render(){
  index=choices.indexOf(language.value)-1
  document.documentElement.lang=choices[index+1]
  observer.disconnect()
  updateModel()
  visit(document.body)
  observer.observe(document.body,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:attrs})
 }
 function init(){
  restore(device);restore(language)
  device.onchange=()=>{remember(device);updateModel()}
  language.onchange=()=>{remember(language);render()}
  render()
 }
 return {init,translate,get model(){return device.value},get lang(){return language.value}}
})()