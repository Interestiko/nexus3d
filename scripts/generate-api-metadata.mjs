// Generates nexus3d-api.json from the real TypeScript source and public entry points.
// Usage: npm run api:metadata
// Check mode: node scripts/generate-api-metadata.mjs --check
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { API, SignatureKind, SymbolFlags } from 'typescript/unstable/sync';
import { SyntaxKind } from 'typescript/unstable/ast';

const SCRIPT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUT_FILE = 'nexus3d-api.json';

const ENTRY_POINTS = [
  {
    name: 'nexus3d',
    subpath: '.',
    source: 'src/index.ts',
    requiredDependencies: ['three'],
    optionalDependencies: [],
  },
  {
    name: 'nexus3d/physics',
    subpath: './physics',
    source: 'src/physics/index.ts',
    requiredDependencies: ['three', '@dimforge/rapier3d-compat'],
    optionalDependencies: [],
  },
];

const RENDERING_BACKENDS = ['webgpu', 'webgl2'];

function normalizeDoc(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim();
}

function typeText(checker, type) {
  return type === undefined ? 'unknown' : checker.typeToString(type).replace(/\s+/g, ' ').trim();
}

function hasTag(checker, symbol, tagName) {
  return checker.getJsDocTagsOfSymbol(symbol).some((tag) => tag.name === tagName);
}

function collectSourceFiles(root) {
  const map = new Map();
  const walk = (dir, prefix) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const rel = `${prefix}/${entry.name}`;
      if (entry.isDirectory()) walk(resolve(dir, entry.name), rel);
      else if (entry.name.endsWith('.ts')) map.set(rel.toLowerCase(), rel);
    }
  };
  walk(resolve(root, 'src'), 'src');
  return map;
}

function declarationNode(declaration, project) {
  return declaration === undefined ? undefined : declaration.resolve(project);
}

function modifierKinds(node) {
  return Array.isArray(node?.modifiers) ? node.modifiers.map((modifier) => modifier.kind) : [];
}

function unwrapTagSymbol(checker, symbol) {
  return (symbol.flags & SymbolFlags.Alias) !== 0 ? checker.getAliasedSymbol(symbol) : symbol;
}

function kindOf(symbol) {
  if ((symbol.flags & SymbolFlags.Class) !== 0) return 'class';
  if ((symbol.flags & SymbolFlags.Interface) !== 0) return 'interface';
  if ((symbol.flags & SymbolFlags.TypeAlias) !== 0) return 'type';
  if ((symbol.flags & SymbolFlags.Function) !== 0) return 'function';
  if ((symbol.flags & SymbolFlags.Enum) !== 0) return 'enum';
  if ((symbol.flags & SymbolFlags.Variable) !== 0) return 'const';
  return 'unknown';
}

function createGenerator(root) {
  const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
  const sourcePaths = collectSourceFiles(root);
  const api = new API({ cwd: root });
  try {
    const snapshot = api.updateSnapshot({ openProjects: [resolve(root, 'tsconfig.json')] });
    const project = snapshot.getProject(resolve(root, 'tsconfig.json')) ?? snapshot.getProjects()[0];
    if (project === undefined) throw new Error('Could not load tsconfig.json.');
    const { checker, program, emitter } = project;

    function printed(node) {
      return node === undefined ? '' : normalizeDoc(emitter.printNode(node));
    }

    function sourcePath(filePath) {
      const relativePath = relative(root, filePath).split(sep).join('/');
      return sourcePaths.get(relativePath.toLowerCase()) ?? null;
    }

    function typeParametersFromNode(node) {
      const params = Array.isArray(node?.typeParameters) ? node.typeParameters : [];
      return params.map((param) => {
        const constraint = param.constraint === undefined ? undefined : printed(param.constraint);
        return {
          name: printed(param.name),
          ...(constraint !== undefined ? { constraint } : {}),
        };
      });
    }

    function paramInfo(symbol, index, parameters, signature) {
      const declaration = symbol.declarations?.[0] ?? symbol.valueDeclaration;
      const node = declarationNode(declaration, project);
      const isLast = index === parameters.length - 1;
      const rest = Boolean(node?.dotDotDotToken) || (isLast && signature.hasRestParameter);
      const optional =
        (symbol.flags & SymbolFlags.Optional) !== 0 ||
        Boolean(node?.questionToken) ||
        Boolean(node?.initializer);
      const summary = normalizeDoc(checker.getDocumentationCommentOfSymbol(symbol));
      return {
        name: symbol.name,
        type: typeText(checker, checker.getTypeOfSymbol(symbol)),
        optional,
        rest,
        ...(summary.length > 0 ? { summary } : {}),
      };
    }

    function signatureInfo(signature) {
      const typeParameters = signature.getTypeParameters().map((typeParameter) => {
        const symbol = typeParameter.getSymbol();
        const constraint = checker.getConstraintOfTypeParameter(typeParameter);
        return {
          name: symbol?.name ?? 'T',
          ...(constraint !== undefined ? { constraint: typeText(checker, constraint) } : {}),
        };
      });
      const parameters = signature.getParameters();
      const returnType = checker.getReturnTypeOfSignature(signature);
      return {
        ...(typeParameters.length > 0 ? { typeParameters } : {}),
        parameters: parameters.map((parameter, index) =>
          paramInfo(parameter, index, parameters, signature),
        ),
        returns: { type: typeText(checker, returnType) },
      };
    }

    function signaturesOf(type, kind) {
      return type === undefined ? [] : checker.getSignaturesOfType(type, kind).map(signatureInfo);
    }

    function memberInfo(symbol) {
      const declaration = symbol.declarations?.find((entry) => {
        const rel = sourcePath(entry.path);
        return rel !== null;
      });
      if (declaration === undefined) return null;
      const node = declarationNode(declaration, project);
      if (node === undefined) return null;
      const modifiers = modifierKinds(node);
      if (
        modifiers.includes(SyntaxKind.PrivateKeyword) ||
        modifiers.includes(SyntaxKind.ProtectedKeyword)
      ) {
        return null;
      }
      const type = checker.getTypeOfSymbol(symbol);
      const summary = normalizeDoc(checker.getDocumentationCommentOfSymbol(symbol));
      const deprecated = hasTag(checker, symbol, 'deprecated');
      const experimental = hasTag(checker, symbol, 'experimental');
      const isMethod =
        node.kind === SyntaxKind.MethodDeclaration || node.kind === SyntaxKind.MethodSignature;
      if (isMethod) {
        return {
          name: symbol.name,
          kind: 'method',
          summary,
          deprecated,
          experimental,
          signatures: signaturesOf(type, SignatureKind.Call),
        };
      }
      const readonly =
        modifiers.includes(SyntaxKind.ReadonlyKeyword) || node.kind === SyntaxKind.GetAccessor;
      const optional = (symbol.flags & SymbolFlags.Optional) !== 0 || Boolean(node?.questionToken);
      return {
        name: symbol.name,
        kind: 'property',
        type: typeText(checker, type),
        readonly,
        optional,
        summary,
        deprecated,
        experimental,
      };
    }

    function membersOf(type) {
      const members = [];
      for (const symbol of checker.getPropertiesOfType(type)) {
        const member = memberInfo(symbol);
        if (member !== null) members.push(member);
      }
      return members;
    }

    function classConstructors(target) {
      const classDeclaration = target.declarations
        ?.map((declaration) => declarationNode(declaration, project))
        .find((node) => node?.kind === SyntaxKind.ClassDeclaration);
      if (classDeclaration === undefined) return [];
      const members = Array.isArray(classDeclaration.members) ? classDeclaration.members : [];
      const constructorNode = members.find((member) => member.kind === SyntaxKind.Constructor);
      if (constructorNode === undefined) return [];
      const modifiers = modifierKinds(constructorNode);
      if (
        modifiers.includes(SyntaxKind.PrivateKeyword) ||
        modifiers.includes(SyntaxKind.ProtectedKeyword)
      ) {
        return [];
      }
      const signature = checker.getSignatureFromDeclaration(constructorNode);
      return signature === undefined ? [] : [signatureInfo(signature)];
    }

    function exportInfo(exportSymbol, entryPoint) {
      const target = unwrapTagSymbol(checker, exportSymbol);
      const kind = kindOf(target);
      const sourceDeclaration = target.declarations?.find(
        (declaration) => sourcePath(declaration.path) !== null,
      );
      const declaration = declarationNode(sourceDeclaration, project);
      const source = sourceDeclaration === undefined ? null : sourcePath(sourceDeclaration.path);
      const summary = normalizeDoc(checker.getDocumentationCommentOfSymbol(target));
      const deprecated = hasTag(checker, target, 'deprecated');
      const experimental = hasTag(checker, target, 'experimental');
      const typeParameters = typeParametersFromNode(declaration);
      const entry = {
        name: exportSymbol.name,
        kind,
        entryPoint: entryPoint.name,
        summary,
        deprecated,
        experimental,
        source,
        ...(typeParameters.length > 0 ? { typeParameters } : {}),
      };

      if (kind === 'function') {
        entry.signatures = signaturesOf(checker.getTypeOfSymbol(target), SignatureKind.Call);
        return entry;
      }

      if (kind === 'type') {
        entry.type = printed(declaration?.type);
        return entry;
      }

      if (kind === 'interface' || kind === 'class') {
        const declaredType = checker.getDeclaredTypeOfSymbol(target);
        const baseTypes = declaredType.isClassOrInterface()
          ? declaredType.getBaseTypes()?.map((base) => typeText(checker, base)) ?? []
          : [];
        if (baseTypes.length > 0) entry.extends = baseTypes;
        if (kind === 'class') {
          entry.constructors = classConstructors(target);
        }
        entry.members = membersOf(declaredType);
        return entry;
      }

      entry.type = typeText(checker, checker.getTypeOfSymbol(target));
      return entry;
    }

    const exports = [];
    const entryPoints = [];
    for (const entryPoint of ENTRY_POINTS) {
      const sourceFile = program.getSourceFile(resolve(root, entryPoint.source));
      if (sourceFile === undefined) throw new Error(`Missing entry source ${entryPoint.source}.`);
      const moduleSymbol = checker.getSymbolAtLocation(sourceFile);
      if (moduleSymbol === undefined) throw new Error(`Cannot read exports of ${entryPoint.source}.`);
      const exportedSymbols = checker
        .getExportsOfModule(moduleSymbol)
        .slice()
        .sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
      const entryExports = exportedSymbols.map((symbol) => exportInfo(symbol, entryPoint));
      exports.push(...entryExports);
      entryPoints.push({
        name: entryPoint.name,
        subpath: entryPoint.subpath,
        types: pkg.exports?.[entryPoint.subpath]?.types ?? null,
        import: pkg.exports?.[entryPoint.subpath]?.import ?? null,
        source: entryPoint.source,
        requiredDependencies: entryPoint.requiredDependencies,
        optionalDependencies: entryPoint.optionalDependencies,
        renderingBackends: RENDERING_BACKENDS,
        exportCount: entryExports.length,
      });
    }

    const peerDependencies = pkg.peerDependencies ?? {};
    const optionalPeers = Object.entries(pkg.peerDependenciesMeta ?? {})
      .filter(([, value]) => value?.optional === true)
      .map(([name]) => name);
    const peerDependencyRanges = {};
    for (const [name, range] of Object.entries(peerDependencies)) {
      if (!optionalPeers.includes(name)) peerDependencyRanges[name] = range;
    }
    const optionalPeerRanges = {};
    for (const [name, range] of Object.entries(peerDependencies)) {
      if (optionalPeers.includes(name)) optionalPeerRanges[name] = range;
    }
    const typesDependencies = Object.fromEntries(
      Object.entries(pkg.dependencies ?? {}).filter(([name]) => name.startsWith('@types/')),
    );

    return {
      schemaVersion: '1.0',
      generatedFrom: ENTRY_POINTS.map((entryPoint) => entryPoint.source),
      package: {
        name: pkg.name,
        version: pkg.version,
        type: pkg.type,
        license: pkg.license,
      },
      compatibility: {
        moduleFormat: pkg.type === 'module' ? 'esm' : String(pkg.type ?? 'unknown'),
        node: pkg.engines?.node ?? null,
        renderingBackends: RENDERING_BACKENDS,
        backendFallback:
          'WebGL2 is used when backend is "auto" and WebGPU cannot start.',
        peerDependencies: peerDependencyRanges,
        optionalPeerDependencies: optionalPeerRanges,
      },
      dependencies: {
        required: Object.keys(peerDependencyRanges),
        optional: optionalPeers,
        types: typesDependencies,
      },
      entryPoints,
      deprecated: exports.filter((entry) => entry.deprecated).map((entry) => entry.name),
      experimental: exports.filter((entry) => entry.experimental).map((entry) => entry.name),
      exports,
    };
  } finally {
    api.close();
  }
}

export function generateApiMetadata(options = {}) {
  return createGenerator(options.root ?? SCRIPT_ROOT);
}

export function serializeApiMetadata(metadata) {
  return `${JSON.stringify(metadata, null, 2)}\n`;
}

const invokedPath = process.argv[1] === undefined ? null : pathToFileURL(resolve(process.argv[1])).href;
if (invokedPath === import.meta.url) {
  const root = SCRIPT_ROOT;
  const outputPath = resolve(root, OUTPUT_FILE);
  const serialized = serializeApiMetadata(generateApiMetadata({ root }));
  if (process.argv.includes('--check')) {
    let current = null;
    try {
      current = readFileSync(outputPath, 'utf8');
    } catch {
      current = null;
    }
    if (current !== serialized) {
      console.error(`${OUTPUT_FILE} is out of date. Run "npm run api:metadata".`);
      process.exit(1);
    }
    console.log(`${OUTPUT_FILE} matches the public TypeScript API.`);
  } else {
    writeFileSync(outputPath, serialized, 'utf8');
    const metadata = JSON.parse(serialized);
    console.log(`Wrote ${OUTPUT_FILE}: ${metadata.exports.length} exports.`);
  }
}
