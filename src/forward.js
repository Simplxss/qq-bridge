// Milky provides a merged-forward summary, not a forward-expansion endpoint.
export function sanitizeForwardId(value) {
  const id=typeof value==='string'?value.trim():'';
  return id.length>0&&id.length<=256&&/^[\w:.\-/=+@]+$/.test(id)?id:'';
}
export function extractForwardIds(segments) {
  if(!Array.isArray(segments))return [];
  return [...new Set(segments.filter(s=>s?.type==='forward').map(s=>sanitizeForwardId(s.data?.id)).filter(Boolean))].slice(0,32);
}
function clean(s,max){return typeof s==='string'?[...s.replace(/[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\ufeff]+/gu,' ').trim()].slice(0,max).join(''):'';}
export function forwardSummary(data){
  const preview=Array.isArray(data?.preview)?data.preview.slice(0,3).map(x=>clean(x,50)).filter(Boolean):[];
  const parts=[clean(data?.title,40),...preview,clean(data?.summary,40)].filter(Boolean);
  return '[转发消息（仅摘要）'+(parts.length?'：'+parts.join(' / '):'')+']';
}
