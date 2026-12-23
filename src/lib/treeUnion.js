// Keep older databases usable during staged rollout. The demo stores only local samples.
export const supportsUnionDetails=client=>client?.localFamilyDemo || import.meta.env?.VITE_TREE_UNION_SCHEMA==='true';

// Orders belong to each person. The database stores spouses in sorted ID order.
export function unionDraft(row,anchorId) {
  const first=row.person_a_id===anchorId;
  return {kind:row.union_kind || 'marriage',end:row.spouse_end_reason || null,
    anchor:(first?row.union_order_a:row.union_order_b)??null,
    other:(first?row.union_order_b:row.union_order_a)??null};
}
export function unionFields(value,anchorFirst) {
  if(!value || typeof value==='string') return {spouse_end_reason:value||null};
  return {union_kind:value.kind,spouse_end_reason:value.end,
    union_order_a:anchorFirst?value.anchor:value.other,union_order_b:anchorFirst?value.other:value.anchor};
}
export function unionMark(row,leftId,show=true) {
  if (!show) return {kind:'neutral',label:'',slash:false};
  const {kind,end,anchor,other}=unionDraft(row,leftId);
  const order=n=>n?String(n):'';
  // Keep a dash on the unspecified side. Never infer an order from position or age.
  const sequence=anchor||other ? (order(anchor)||'–')+'｜'+(order(other)||'–') : '';
  return {kind,slash:end==='divorced'||end==='separated',label:[end==='widowed'?'死別':'',sequence].filter(Boolean).join(' '),sequence};
}
