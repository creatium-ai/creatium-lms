// Electron test doubles record prompts for assertions in the Playwright process.
declare namespace Electron {
  interface Dialog {
    questions?: unknown[];
    names?: string[];
    messages?: string[];
    cancel?: boolean;
    opened?: boolean;
  }
}

interface Window {
  automaticFullscreen?: Promise<boolean>;
}
