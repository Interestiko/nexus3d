import { runAiWorkflow } from '../docs/examples/ai-workflow.js';
import type { AiWorkflowResult } from '../docs/examples/ai-workflow.js';

interface AiWorkflowFixtureHandle {
  ready: boolean;
  error: string | null;
  result: AiWorkflowResult | null;
}

declare global {
  interface Window {
    __aiWorkflowFixture?: AiWorkflowFixtureHandle;
  }
}

const handle: AiWorkflowFixtureHandle = { ready: false, error: null, result: null };
window.__aiWorkflowFixture = handle;

void runAiWorkflow('#stage')
  .then((result) => {
    handle.result = result;
    handle.ready = true;
  })
  .catch((error: unknown) => {
    handle.error = error instanceof Error ? error.message : String(error);
    console.error(error);
  });
