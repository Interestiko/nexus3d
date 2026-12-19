const GENERAL_HELP = `Nexus3D command-line tool

Usage:
  nexus3d <command> [options]
  nexus3d help [command...]

Commands:
  doctor                     Check Node.js, the Nexus3D install, peers, configuration, and build command
  inspect [project]          Show project, engine, configuration, and import usage
  inspect api                Show public API exports and capability catalogs
  inspect scene <file>       Show a scene document hierarchy and validation report
  validate [project]         Validate project configuration, imports, scenes, assets, and peers
  validate scene <file>      Validate a scene document (JSON), or "-" for stdin
  build [--dry-run]          Run the configured build command
  benchmark [options]        Run browser performance scenarios and report bottlenecks and suggestions
  qa [options]               Run rendering, backend, shader, and visual regression tests and write a report
  mcp [--list]               Run the Model Context Protocol server over stdio for AI clients, or list its tools and resources
  generate scene <file>      Write a scene document template; use "-" or --stdout for stdout
  version                    Print the Nexus3D version

Global options:
  --json                     Print one structured JSON result to stdout
  --project <dir>            Use <dir> as the project root (default: current directory)
  -h, --help                 Show help for a command
  -v, --version              Print the Nexus3D version

Exit codes:
  0  Success
  1  Validation or command failure; diagnostics contain the errors
  2  Invalid command-line usage

Run "nexus3d help <command>" for command details. Documentation: docs/CLI.md
`;

const HELP_TOPICS: Readonly<Record<string, string>> = {
  '': GENERAL_HELP,
  help: GENERAL_HELP,
  version: `Usage: nexus3d version

Prints the Nexus3D package version. Use --json for a structured result.
`,
  doctor: `Usage: nexus3d doctor [--json] [--project <dir>]

Checks the development environment and project configuration:
Node.js version, package.json, the Nexus3D engine install and build files,
API metadata, peer dependencies, source imports, nexus3d.config.json, and
the build command. Exits 1 when a check fails with an error diagnostic.
`,
  inspect: `Usage: nexus3d inspect [project] [--json] [--project <dir>]
       nexus3d inspect api [options]
       nexus3d inspect scene <file|->

Inspects the project, the public API, or a scene document.
Run "nexus3d help inspect api" or "nexus3d help inspect scene" for details.
`,
  'inspect project': `Usage: nexus3d inspect [project] [--json] [--project <dir>]

Shows the project package, Nexus3D engine, configuration, peer dependencies,
source import usage, and configured scene and asset paths.
`,
  'inspect api': `Usage: nexus3d inspect api [options]

Options:
  --entry <name|subpath>     Limit to an entry point, for example nexus3d or nexus3d/physics
  --kind <kind>              Limit to one export kind: class, interface, type, function, const, enum
  --search <text>            Limit to exports whose name or summary contains the text
  --detailed                 Include members and signatures in human-readable output
  --json                     Include full matching export entries in JSON output

Reads nexus3d-api.json from the project's installed nexus3d package, or from
the CLI package when the project has no engine install. Shows compatibility,
entry points, static capability catalogs, and matching public exports.
`,
  'inspect scene': `Usage: nexus3d inspect scene <file|-> [--json] [--project <dir>]

Reads a versioned SceneDocument JSON file (or stdin with "-"), validates it
with the engine's scene validator, and prints its camera, light, object, LOD,
particle, instance, resource, and dependency summary. Exits 1 when the
document has validation errors. Warnings do not fail the command.
`,
  validate: `Usage: nexus3d validate [project] [--json] [--project <dir>]
       nexus3d validate scene <file|-> [--json]

Validates a project or a scene document.
Run "nexus3d help validate project" or "nexus3d help validate scene" for details.
`,
  'validate project': `Usage: nexus3d validate [project] [--json] [--project <dir>]

Validates:
- package.json and the installed Nexus3D engine and API metadata version
- nexus3d.config.json structure and relative paths
- configured entry, source paths, and imports from nexus3d against nexus3d-api.json
- required and optional peer dependencies
- configured scene documents with the engine scene validator
- configured assets: glTF/GLB structure and external buffers/images, and image headers

Exits 1 when any error diagnostic is found. Warnings do not fail validation.
`,
  'validate scene': `Usage: nexus3d validate scene <file|-> [--json] [--project <dir>]

Validates a scene document JSON file (or stdin with "-") with the engine's
own scene validator. Reports every issue with its engine issue code, path,
message, and hint. Exits 1 when the document is invalid.
`,
  build: `Usage: nexus3d build [--dry-run] [--json] [--project <dir>]

Runs the configured build command. The command comes from
build.command in nexus3d.config.json, or defaults to "npm run build" when
package.json has a build script. --dry-run prints the resolved command
without running it. JSON output includes the command, exit code, stdout,
and stderr. Exits 1 when the build command fails.
`,
  benchmark: `Usage: nexus3d benchmark [options] [--json] [--project <dir>]

Runs browser performance scenarios through the engine performance API and
reports measured metrics, bottlenecks, and suggestions for each scenario.

Options:
  --scenario <name|all>      Scenario to run. Default: all
  --frames <1..600>          Measured frames per scenario. Default: 60
  --warmup <0..120>          Warm-up frames per scenario. Default: 10
  --backend <auto|webgpu|webgl2>  Requested backend. Default: auto
  --gpu-timing               Request GPU timestamp queries
  --list                     List scenarios without launching a browser

The command needs a built Nexus3D engine with dist/benchmark-harness.js,
the three peer, Playwright (@playwright/test or playwright), and Chrome or
Playwright Chromium. Without them it exits 1 with CLI_BENCHMARK_UNAVAILABLE.
A scenario or page failure exits 1 with CLI_BENCHMARK_FAILED.
`,
  qa: `Usage: nexus3d qa [options] [--json] [--project <dir>]

Runs automated rendering, backend, shader, and visual regression tests in
Chrome or Playwright Chromium and writes a structured JSON report.

Options:
  --suite <rendering|backend|shader|visual|all>  Suite to run. Default: all
  --backend <auto|webgpu|webgl2>  Requested backend. Default: auto
  --references <dir>         Reference image directory. Default: engine qa/references
  --update-references        Write new reference images instead of comparing
  --report <file>            Report file path. Default: qa-report.json
  --list                     List suites, tests, and visual cases without a browser

The command needs a built Nexus3D engine with dist/qa-harness.js, the three
peer, Playwright (@playwright/test or playwright), and Chrome or Playwright
Chromium. Without them it exits 1 with CLI_QA_UNAVAILABLE. A failed test exits
1 with CLI_QA_FAILED. A missing reference image skips the test with a
CLI_QA_REFERENCE_MISSING warning. Every run writes the structured report.
`,
  mcp: `Usage: nexus3d mcp [--list] [--json] [--project <dir>]

Runs a Model Context Protocol (MCP) server over stdio so AI clients can use
Nexus3D tools and resources. Without --list the process reads newline-delimited
JSON-RPC 2.0 messages from stdin and writes one JSON response per line to
stdout, then exits 0 when stdin closes. stdout carries protocol messages only;
never print other output there.

Supported MCP protocol versions: 2025-06-18 (latest), 2025-03-26, 2024-11-05.
Methods: initialize, ping, tools/list, tools/call, resources/list,
resources/read. Notifications such as notifications/initialized are accepted
with no response.

Options:
  --list                     Print server info, tools, and resources as a normal
                             CLI result (human text, or JSON with --json)
  --project <dir>            Project root that bounds file paths in tools

Tools: nexus3d_get_api, nexus3d_get_capabilities, nexus3d_inspect_scene,
nexus3d_validate_scene, nexus3d_get_diagnostics, nexus3d_get_performance,
nexus3d_get_asset_registry, nexus3d_generate_scene_template, and
nexus3d_apply_scene_changes (preview by default; writes only with write: true).

Resources: nexus3d://docs/api, docs/guide, catalog/materials, docs/shaders,
docs/scene-schema, docs/errors, docs/mcp, docs/cli, docs/qa, docs/limitations,
docs/performance, docs/recipes, and docs/game-integration.

The server uses the project's installed Nexus3D engine or API metadata, or the
CLI package when the project has no engine install. It needs no extra
dependencies. See docs/MCP.md for client configuration and examples.
`,
  generate: `Usage: nexus3d generate scene <file|-> [options]

Generates a scene document template. Run "nexus3d help generate scene".
`,
  'generate scene': `Usage: nexus3d generate scene <file|-> [options]

Options:
  --template <minimal|lit>   Template name. Default: minimal
  --name <name>              Scene name. Default: Nexus3D Scene
  --force                    Overwrite an existing file
  --stdout                   Print the document instead of writing a file;
                             "-" as <file> does the same
  --json                     Print a structured result that includes the document

The generated document uses scene schema version 1, supported material
presets, lights, a camera, and built-in geometry, and is validated with the
engine scene validator before it is written.
`,
};

function normalizeTopic(topic: string): string {
  return topic.trim().replace(/\s+/g, ' ');
}

/** Returns general help text. */
export function generalHelp(): string {
  return GENERAL_HELP;
}

/**
 * Resolves help for command topic tokens. Returns null when the topic is unknown.
 */
export function commandHelp(tokens: readonly string[]): { readonly topic: string; readonly text: string } | null {
  const words = tokens.filter((token) => !token.startsWith('-'));
  const single = normalizeTopic(words[0] ?? '');
  if (single.length === 0) return { topic: '', text: GENERAL_HELP };
  const pair = normalizeTopic(`${words[0] ?? ''} ${words[1] ?? ''}`);
  if (words.length >= 2 && HELP_TOPICS[pair] !== undefined) {
    return { topic: pair, text: HELP_TOPICS[pair] ?? GENERAL_HELP };
  }
  if (HELP_TOPICS[single] !== undefined) {
    return { topic: single, text: HELP_TOPICS[single] ?? GENERAL_HELP };
  }
  return null;
}

