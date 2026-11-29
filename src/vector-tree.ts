export interface VectorNode { tag: string; attrs: Record<string, string>; children: VectorNode[] }

// Parse the small XML vocabulary emitted by createSvgParts.
export function readVectorTree(svg: string) {
  const root: VectorNode = { tag: 'g', attrs: {}, children: [] }, stack = [root], ids = new Map<string, VectorNode>();
  for (const match of svg.matchAll(/<(\/?)([\w]+)\b([^>]*?)(\/?)>/g)) {
    const [, close, tag, attrsText, empty] = match;
    if (close) { stack.pop(); continue; }
    const attrs = Object.fromEntries([...attrsText.matchAll(/([\w:-]+)="([^"]*)"/g)].map(m => [m[1], m[2]]));
    const node = { tag, attrs, children: [] };
    stack.at(-1)!.children.push(node);
    if (attrs.id) ids.set(attrs.id, node);
    if (!empty) stack.push(node);
  }
  return { root, ids };
}
