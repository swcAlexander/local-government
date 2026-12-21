type Rect = Pick<DOMRect, 'left' | 'right' | 'top' | 'width' | 'height'>;
type Relation = { key: string; childKey: string; child: Rect; parent: Rect };
type Line = { key: string; path: string; width: number };
type Segment = { x: number; from: number; to: number; start: number; startY: number; horizontalEnd: number };

export function relationshipLines(relations: Relation[], list: Rect, board: Rect): Line[] {
  const childKeys = Array.from(new Set(relations.map((relation) => relation.childKey)));
  const segments = new Map<string, Segment[]>();
  const lines: Line[] = [];

  for (const { key, childKey, child, parent } of relations) {
    const twoColumns = list.width > child.width * 1.5;
    const index = childKeys.indexOf(childKey);
    const corridor = twoColumns
      ? (list.left + list.right) / 2 + (index - (childKeys.length - 1) / 2) * Math.min(6, 24 / Math.max(1, childKeys.length - 1))
      : child.right + 6 + (index + 1) * (12 / (childKeys.length + 1));
    const childX = (child.left + child.right) / 2 < corridor ? child.right : child.left;
    const parentX = (parent.left + parent.right) / 2 < corridor ? parent.right : parent.left;
    const x1 = childX - board.left;
    const y1 = child.top + child.height / 3 - board.top;
    const x2 = parentX - board.left;
    const y2 = parent.top + parent.height * 2 / 3 - board.top;
    const x = corridor - board.left;
    const radius = Math.min(8, Math.abs(x - x1), Math.abs(x2 - x), Math.abs(y2 - y1) / 2);
    const horizontal = Math.sign(x - x1);
    const vertical = Math.sign(y2 - y1);
    const destination = Math.sign(x2 - x);
    const path = radius
      ? `M ${x1} ${y1} H ${x - horizontal * radius} Q ${x} ${y1} ${x} ${y1 + vertical * radius} V ${y2 - vertical * radius} Q ${x} ${y2} ${x + destination * radius} ${y2} H ${x2}`
      : `M ${x1} ${y1} H ${x} H ${x2}`;
    lines.push({ key, path, width: 3 });
    const group = segments.get(childKey) ?? [];
    group.push({
      x, from: Math.min(y1 + vertical * radius, y2 - vertical * radius),
      to: Math.max(y1 + vertical * radius, y2 - vertical * radius),
      start: x1, startY: y1, horizontalEnd: x - horizontal * radius,
    });
    segments.set(childKey, group);
  }

  segments.forEach((group, childKey) => {
    if (group.length < 2) return;
    const first = group[0];
    const horizontalEnd = first.start < first.x
      ? Math.min(...group.map((segment) => segment.horizontalEnd))
      : Math.max(...group.map((segment) => segment.horizontalEnd));
    lines.push({ key: `${childKey}:shared-start`, path: `M ${first.start} ${first.startY} H ${horizontalEnd}`, width: 4.5 });
    const points = Array.from(new Set(group.flatMap(({ from, to }) => [from, to]))).sort((a, b) => a - b);
    for (let index = 0; index < points.length - 1; index++) {
      const from = points[index];
      const to = points[index + 1];
      if (group.filter((segment) => segment.from <= from && segment.to >= to).length > 1 && to > from) {
        lines.push({ key: `${childKey}:shared-${index}`, path: `M ${first.x} ${from} V ${to}`, width: 4.5 });
      }
    }
  });
  return lines;
}
