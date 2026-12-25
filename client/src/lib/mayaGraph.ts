export type GraphNode = { id: number; size: number; fixed?: boolean };
export type GraphLink = { sourceId: number; targetId: number };
export type Point = { x: number; y: number };

/** Places linked things near each other and keeps the rest apart. The same map always gets the same layout. */
export function layoutGraph(nodes: GraphNode[], links: GraphLink[], width: number, height: number): Map<number, Point> {
  const centre = { x: width / 2, y: height / 2 };
  const points = nodes.map((node, index) => {
    // A golden-angle spiral spreads the starting points evenly without randomness.
    const angle = index * 2.39996;
    const distance = node.fixed ? 0 : (.25 + .75 * Math.sqrt(index / Math.max(1, nodes.length))) * .45;
    return { ...node, x: centre.x + Math.cos(angle) * distance * width, y: centre.y + Math.sin(angle) * distance * height };
  });
  const at = new Map(points.map((point) => [point.id, point]));
  const springs = links.flatMap((link) => { const [a, b] = [at.get(link.sourceId), at.get(link.targetId)]; return a && b ? [[a, b] as const] : []; });
  // The limit keeps a small map together instead of stretching it to the edges.
  const ideal = Math.min(105, Math.sqrt((width * height) / Math.max(4, points.length)) * .72);
  for (let round = 0; round < 260; round += 1) {
    const heat = Math.max(.02, 1 - round / 260) * ideal * .3;
    const push = points.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i < points.length; i += 1) for (let j = i + 1; j < points.length; j += 1) {
      const [dx, dy] = [points[i].x - points[j].x || .1, (points[i].y - points[j].y || .1) * 1.35];
      const force = (ideal * ideal) / (dx * dx + dy * dy);
      push[i].x += dx * force; push[i].y += dy * force; push[j].x -= dx * force; push[j].y -= dy * force;
    }
    for (const [a, b] of springs) {
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const force = Math.hypot(dx, dy) / ideal;
      const [i, j] = [points.indexOf(a), points.indexOf(b)];
      push[i].x += dx * force; push[i].y += dy * force; push[j].x -= dx * force; push[j].y -= dy * force;
    }
    points.forEach((point, index) => {
      if (point.fixed) return;
      const move = push[index];
      move.x += (centre.x - point.x) * .12; move.y += (centre.y - point.y) * .12;
      const length = Math.hypot(move.x, move.y) || 1;
      point.x += (move.x / length) * Math.min(length, heat); point.y += (move.y / length) * Math.min(length, heat);
      // Leaves room for the label under each circle.
      point.x = Math.max(58, Math.min(width - 58, point.x)); point.y = Math.max(point.size + 6, Math.min(height - point.size - 22, point.y));
    });
  }
  // Forces alone can leave neighbours touching, so nudge any overlapping pair apart. Labels need more room above and below.
  for (let round = 0; round < 120; round += 1) for (let i = 0; i < points.length; i += 1) for (let j = i + 1; j < points.length; j += 1) {
    const [a, b] = [points[i], points[j]];
    const [dx, dy] = [b.x - a.x || .1, b.y - a.y || .1];
    const distance = Math.hypot(dx, dy);
    const overlap = a.size + b.size + 8 + 14 * Math.abs(dy / distance) - distance;
    if (overlap <= 0) continue;
    for (const [point, way] of [[a, -1], [b, 1]] as const) {
      if (point.fixed) continue;
      const share = overlap * (a.fixed || b.fixed ? 1 : .5) * way;
      point.x = Math.max(58, Math.min(width - 58, point.x + (dx / distance) * share)); point.y = Math.max(point.size + 6, Math.min(height - point.size - 22, point.y + (dy / distance) * share));
    }
  }
  return new Map(points.map(({ id, x, y }) => [id, { x, y }]));
}
