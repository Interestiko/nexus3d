import { createNexus, diagnoseError } from 'nexus3d';
import type {
  CapabilitiesApi,
  CapabilitiesSnapshot,
  Capability,
  CapabilityStatus,
  DeviceLimitsSnapshot,
  DiagnosticCategory,
  DiagnosticCode,
  DiagnosticContext,
  DiagnosticSeverity,
  DiagnosticSubsystem,
  DiagnosticsApi,
  DiagnosticsSnapshot,
  Nexus,
  NexusDiagnostic,
} from 'nexus3d';

export interface EngineInspection {
  readonly snapshot: CapabilitiesSnapshot;
  readonly report: DiagnosticsSnapshot;
  readonly lastError: NexusDiagnostic | null;
}

export async function inspectEngine(canvas: HTMLCanvasElement | string): Promise<EngineInspection> {
  const nx: Nexus = await createNexus({ canvas, backend: 'auto' });
  const capabilities: CapabilitiesApi = nx.capabilities;
  const diagnostics: DiagnosticsApi = nx.diagnostics;

  const snapshot: CapabilitiesSnapshot = capabilities.snapshot();
  const webgpuStatus: CapabilityStatus = snapshot.backends.webgpu.status;
  const firstRestriction: Capability | undefined = snapshot.restrictions[0];
  const limits: DeviceLimitsSnapshot = snapshot.deviceLimits;
  const textureLimit = limits.limits['MAX_TEXTURE_SIZE'];
  console.log('WebGPU:', webgpuStatus, '| restriction:', firstRestriction?.detail ?? 'none');
  console.log('Backend:', snapshot.backend, '| limits source:', limits.source, textureLimit ?? 'n/a');

  const context: DiagnosticContext = { backend: nx.backend };
  let lastError: NexusDiagnostic | null = null;
  try {
    nx.scenes.create({ name: 'Inspection' });
    nx.renderFrame(0); // Throws NO_ACTIVE_CAMERA until the active scene has a camera.
  } catch (error) {
    lastError = diagnoseError(error, context);
    const explained: NexusDiagnostic = diagnostics.explain(error, context);
    const code: DiagnosticCode = lastError.code;
    const category: DiagnosticCategory = lastError.category;
    const subsystem: DiagnosticSubsystem = lastError.subsystem;
    const severity: DiagnosticSeverity = lastError.severity;
    console.log(
      `${lastError.id} ${code} [${severity}] ${category}/${subsystem}: ${lastError.summary}`,
      explained.solutions,
    );
  }

  const scene = nx.scenes.active;
  scene?.cameras.add();
  nx.renderFrame(0);

  const report: DiagnosticsSnapshot = diagnostics.snapshot();
  const history: readonly NexusDiagnostic[] = diagnostics.history();
  console.log('Stored diagnostics:', report.counts.total, history.length);
  diagnostics.clear();
  return { snapshot, report, lastError };
}
