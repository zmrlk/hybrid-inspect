import { parse } from 'svelte/compiler';

const properties = new Set(['font-family', 'font-size', 'color', 'background', 'border-radius', 'box-shadow']);
const rawColor = /#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{4}|[\da-f]{3})(?![\w-])|\b(?:rgb|hsl)a?\s*\(/gi;

/** Walk the Svelte syntax tree so comments, CSS selectors and component names are not declarations. */
function visit(tree: unknown, inspect: (node: Record<string, unknown>) => void) {
  if (!tree || typeof tree !== 'object') return;
  if ('type' in tree) inspect(tree as Record<string, unknown>);
  for (const child of Object.values(tree)) visit(child, inspect);
}

export function screenStyleCounts(source: string): Record<string, number> {
  const counts: Record<string, number> = {};
  const add = (rule: string, count = 1) => { counts[rule] = (counts[rule] ?? 0) + count; };
  const ast = parse(source, { modern: true });
  let hasFileButton = false;
  visit(ast.fragment, node => { if (node.type === 'Component' && node.name === 'Button') hasFileButton = true; });
  visit(ast, node => {
    if (node.type === 'RegularElement' && (node.name === 'button' || node.name === 'input')) {
      const tag = source.slice(Number(node.start), Number(node.end)).split('>')[0];
      const hiddenFile = node.name === 'input' && hasFileButton && /\stype=["']file["']/.test(tag) && /\shidden(?:\s|$)/.test(tag);
      add(hiddenFile ? 'hidden-file-input' : 'native-' + node.name);
    }
    if (node.type === 'Declaration' && typeof node.property === 'string' && properties.has(node.property.toLowerCase())) {
      add(node.property.toLowerCase());
    }
    let value: unknown;
    if (node.type === 'Declaration' || node.type === 'Literal') value = node.value;
    if (node.type === 'Text') value = node.data;
    if (node.type === 'TemplateElement') value = (node.value as { raw: string }).raw;
    if (typeof value === 'string') {
      const colors = value.match(rawColor);
      if (colors) add('raw-color', colors.length);
    }
  });
  return counts;
}
