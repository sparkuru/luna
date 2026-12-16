import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const inventory = new URL('./check-ui-legacy.json', import.meta.url);
const native = new Set(['button', 'input', 'select', 'textarea', 'dialog', 'progress', 'meter', 'details', 'summary']);
const allowed = new Set([
  'node:crypto', '@noble/hashes/scrypt.js', '@noble/hashes/sha2.js',
  'react', 'react-dom', 'react-dom/client', 'lucide-react', '@capacitor/core',
  '@tanstack/react-router', '@tanstack/react-query', 'clsx', 'tailwind-merge',
  '@mantine/core', '@mantine/hooks', '@mantine/dates', 'dayjs',
]);

function allowedImport(name) {
  if (name.startsWith('.')) return !/(^|\/)ui(\/|$)|\/(form|month-picker)(\.[jt]sx?)?$/.test(name);
  return allowed.has(name) || name.startsWith('@shared/') ||
    /^@mantine\/(core|dates)\/styles(\.layer)?\.css$/.test(name) ||
    name.startsWith('dayjs/locale/');
}

// Fingerprint each opening tag or import separately. Moving a control to a
// different file or adding another identical copy requires a new review.
export function inspect(file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const findings = [];
  const legacy = new Set();
  const containers = new Set(['Box', 'Group', 'Stack', 'Flex', 'Grid', 'Text', 'Paper',
    'Container', 'Center', 'Card', 'SimpleGrid', 'Space', 'Title', 'BackgroundImage']);
  const unstyled = new Set(['UnstyledButton', 'HeadlessMantineProvider']);
  const factories = new Set(['createElement', 'React.createElement']);
  const printer = ts.createPrinter({ removeComments: true });
  function report(node, reason) {
    const text = printer.printNode(ts.EmitHint.Unspecified, node, tree);
    const hash = createHash('sha256').update(text).digest('hex').slice(0, 16);
    const line = tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1;
    findings.push({ line, key: reason + ' ' + hash });
  }
  for (const node of tree.statements) {
    if (!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node)) continue;
    const name = node.moduleSpecifier?.text;
    if (!name) continue;
    const blocked = !allowedImport(name);
    if (blocked) report(node, 'import ' + name);
    const bindings = node.importClause?.namedBindings;
    if (bindings && ts.isNamespaceImport(bindings) && name === 'react') {
      factories.add(bindings.name.text + '.createElement');
    }
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    for (const item of bindings.elements) {
      const original = (item.propertyName ?? item.name).text;
      if (name === '@mantine/core' && unstyled.has(original)) {
        unstyled.add(item.name.text);
        report(item, original);
      }
      if (blocked) legacy.add(item.name.text);
      if (original === 'createElement' && name === 'react') factories.add(item.name.text);
      if (name === '@mantine/core' && containers.has(original)) containers.add(item.name.text);
    }
  }
  // JSX attributes and createElement props share the same control rules.
  function* properties(nodes) {
    for (const prop of nodes) {
      if (ts.isJsxSpreadAttribute(prop) || ts.isSpreadAssignment(prop)) {
        if (ts.isObjectLiteralExpression(prop.expression)) yield* properties(prop.expression.properties);
        continue;
      }
      const value = prop.initializer;
      const literal = value && ts.isJsxExpression(value) ? value.expression : value;
      yield [prop.name?.text, literal?.text];
    }
  }
  function inspectControl(node, tag, props) {
    const name = tag.split('.').at(-1);
    const link = tag === 'a' && props.some(([key]) => key === 'href');
    const clickable = props.some(([key, value]) =>
      /^on(Click|DoubleClick|PointerUp|PointerDown|MouseUp|MouseDown|TouchEnd|TouchStart)(Capture)?$/.test(key) ||
      (key === 'role' && /^(button|switch|checkbox|radio|tab|combobox)$/.test(value)));
    if (native.has(tag) || legacy.has(tag) || unstyled.has(name)) report(node, tag);
    else if (containers.has(name) && props.some(([key, value]) => key === 'component' && native.has(value))) {
      report(node, 'native component ' + tag);
    } else if (clickable && ((/^[a-z]/.test(tag) && !tag.includes('.') && !link) || containers.has(name))) {
      report(node, 'interactive ' + tag);
    }
    if (props.some(([key]) => key === 'unstyled')) report(node, 'unstyled');
  }
  function visit(node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      inspectControl(node, node.tagName.getText(tree), [...properties(node.attributes.properties)]);
    }
    if (ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)) {
      if (node.name.text === 'unstyled') report(node, 'unstyled');
    }
    if (ts.isCallExpression(node)) {
      const first = node.arguments[0];
      const fn = node.expression.getText(tree);
      if (first && ts.isStringLiteralLike(first) && (fn === 'import' || fn === 'require') && !allowedImport(first.text)) {
        report(node, 'import ' + first.text);
      }
      if (first && factories.has(fn)) {
        const props = node.arguments[1];
        const tag = ts.isStringLiteralLike(first) ? first.text : first.getText(tree);
        inspectControl(node, tag, props && ts.isObjectLiteralExpression(props) ? [...properties(props.properties)] : []);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return findings;
}

export function compare(current, previous) {
  const errors = [];
  const retained = {};
  for (const [file, findings] of Object.entries(current)) {
    const permits = [...(previous[file] ?? [])];
    for (const { key, line } of findings) {
      const index = permits.indexOf(key);
      if (index < 0) errors.push(file + ':' + line + ' — ' + key);
      else {
        permits.splice(index, 1);
        (retained[file] ??= []).push(key);
      }
    }
    retained[file]?.sort();
  }
  return { errors, retained };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const previous = JSON.parse(readFileSync(inventory, 'utf8'));
  const current = {};
  for (const dir of ['src/renderer', 'src/shared']) {
    for (const name of readdirSync(dir, { recursive: true }).sort()) {
      if (!/\.[jt]sx?$/.test(name) || /\.(test|d)\.ts$/.test(name)) continue;
      const file = dir + '/' + name;
      current[file] = inspect(file, readFileSync(file, 'utf8'));
    }
  }
  const { errors, retained } = compare(current, previous);
  if (errors.length) {
    console.error('Use styled Mantine controls (DESIGN.md):\n' + errors.join('\n'));
    process.exitCode = 1;
  } else if (JSON.stringify(previous) !== JSON.stringify(retained)) {
    if (process.argv.includes('--prune')) writeFileSync(inventory, JSON.stringify(retained, null, 2) + '\n');
    else {
      console.error('Remove unused UI exceptions with node scripts/check-ui.mjs --prune');
      process.exitCode = 1;
    }
  }
}
