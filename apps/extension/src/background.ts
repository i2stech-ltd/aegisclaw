interface CompanionRuntime {
  openOptionsPage(): void;
  onInstalled: { addListener(callback: () => void): void };
}

interface BackgroundScope {
  readonly chrome?: { readonly runtime: CompanionRuntime };
  readonly browser?: { readonly runtime: CompanionRuntime };
}

const scope = globalThis as BackgroundScope;
const runtime = scope.browser?.runtime ?? scope.chrome?.runtime;

if (runtime !== undefined) {
  runtime.onInstalled.addListener(() => {
    runtime.openOptionsPage();
  });
}
