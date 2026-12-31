// The branches of a map are opened one by one; a path is "0", "0.1", "0.1.0"...
export function branchPaths(node, path) {
  if (!node.needs?.length) return [];
  return [path, ...node.needs.flatMap((need, index) => branchPaths(need, `${path}.${index}`))];
}

export function toggleBranch(open, path) {
  const next = new Set(open);
  if (!next.has(path)) return next.add(path);
  // What is under a closed branch closes too, so it can be thought through again.
  for (const other of open) if (other === path || other.startsWith(`${path}.`)) next.delete(other);
  return next;
}
