const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const activityBatchWindow = 5 * 60 * 1000;
const metrics = ['people','participants','stories','memories','books'];
const activityKinds = [
  ['memory','記録'], ['story','語り'], ['event','年表'],
  ['person','人物登録'], ['participant','参加'], ['book','BOOK完成'],
];

function generationDepth(graph, cutoff) {
  const levels = new Map(graph.people.filter(person => Date.parse(person.at) <= cutoff)
    .map(person => [person.id,1]));
  const children = new Map([...levels.keys()].map(id => [id,new Set()]));
  const indegree = new Map([...levels.keys()].map(id => [id,0]));
  for (const {parent,child,at} of graph.links) {
    if (!levels.has(parent) || !levels.has(child) || Date.parse(at) > cutoff || children.get(parent).has(child)) continue;
    children.get(parent).add(child);
    indegree.set(child,indegree.get(child) + 1);
  }
  const queue = [...indegree].filter(([,degree]) => degree === 0).map(([id]) => id);
  let maxDepth = 0;
  for (let index = 0; index < queue.length; index++) {
    const id = queue[index];
    maxDepth = Math.max(maxDepth,levels.get(id));
    for (const child of children.get(id)) {
      levels.set(child,Math.max(levels.get(child),levels.get(id) + 1));
      const remaining = indegree.get(child) - 1;
      indegree.set(child,remaining);
      if (remaining === 0) queue.push(child);
    }
  }
  return queue.length === levels.size ? maxDepth : null;
}

function groupActivity(news) {
  const result = [];
  const latestByActor = new Map();
  for (const entry of news) {
    const batchKey = entry.actor_person_id && ['person','memory'].includes(entry.kind)
      ? [entry.kind,entry.actor_person_id].join(':') : null;
    const batch = batchKey && latestByActor.get(batchKey);
    if (batch && Date.parse(batch.at) - Date.parse(entry.at) <= activityBatchWindow) {
      batch.entries.push(entry);
      batch.count++;
      batch.unread ||= entry.unread;
      continue;
    }
    const group = {...entry,count:1,entries:[entry]};
    result.push(group);
    if (batchKey) latestByActor.set(batchKey,group);
  }
  return result;
}

export function familyHomeGrowth(snapshot) {
  if (!snapshot) return {stats:null,news:[],status:'error'};
  const asOf = Date.parse(snapshot.asOf);
  const graph = snapshot.graph;
  const total = generationDepth(graph,asOf);
  const older = generationDepth(graph,asOf - THIRTY_DAYS_MS);
  const stats = Object.fromEntries(metrics.map(key => [key,snapshot.stats[key] || {total:0,increase:0}]));
  stats.generations = {total,increase:total !== null && older !== null ? Math.max(0,total - older) : 0};
  const counts = new Map();
  for (const entry of snapshot.news) counts.set(entry.kind,(counts.get(entry.kind) || 0) + 1);
  const activity = activityKinds.flatMap(([kind,label]) =>
    counts.has(kind) ? [{ label,count:counts.get(kind) }] : []);
  const other = activity.slice(2).reduce((total,item) => total + item.count,0);
  const summary = activity.slice(0,2);
  if (other) summary.push({ label:'ほか',count:other });
  return {stats,summary,news:groupActivity(snapshot.news.slice(0,5)),status:'ready'};
}
