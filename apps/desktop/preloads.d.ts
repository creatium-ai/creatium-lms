// Each local window receives only its own preload. Remote pages receive none.
interface DesktopSite {
  address: string;
  name: string;
  host: string;
}

interface ReminderOptions {
  enabled: boolean;
  assigned: boolean;
  upcoming: boolean;
  overdue: boolean;
  quiet: boolean;
  start: string;
  end: string;
}

interface Window {
  bar?: {
    subscribe(update: (state: object) => void, focus: () => void): Promise<void>;
    back(): Promise<void>;
    forward(): Promise<void>;
    reload(): Promise<void>;
    find(): Promise<void>;
    switch(): Promise<void>;
    today(): Promise<void>;
    settings(): Promise<void>;
  };
  settingsPane?: {
    read(): Promise<{ pane: string; mac: boolean; multiple: boolean; name?: string }>;
    open(pane: string): Promise<void>;
  };
  desktop?: {
    mac: boolean;
    name(): Promise<string>;
    connect(address: string): Promise<string | null>;
    addresses(): Promise<DesktopSite[]>;
  };
  notice?: {
    read(): Promise<{ name: string; title: string; body: string; action: string; later: boolean }>;
    open(later?: boolean): Promise<void>;
    size(height: number): Promise<void>;
  };
  preferences?: {
    read(): Promise<{
      startup: boolean;
      supported: boolean;
      addresses: (DesktopSite & {
        devices: Record<string, boolean> | undefined;
        toolDevices: Record<string, Record<string, boolean>> | undefined;
      })[];
    }>;
    device(address: string, device: string, tool?: string): Promise<void>;
    startup(value: boolean): Promise<void>;
    add(): Promise<void>;
    remove(address: string): Promise<void>;
    notifications(address: string): Promise<void>;
  };
  today?: {
    size(height: number): Promise<void>;
    list(): Promise<{
      name: string;
      rows?:
        | {
            key: string;
            title: string;
            cover?: string;
            due: number;
            started: boolean;
            reminder: number | null;
          }[]
        | null;
      highlight?: string;
    }>;
    open(key: string): Promise<boolean>;
    remind(key: string, at: number): Promise<boolean>;
    remove(key: string): Promise<void>;
    onRefresh(refresh: () => void): void;
  };
  reminders?: {
    read(): Promise<{ name: string; options: ReminderOptions }>;
    save(options: ReminderOptions): Promise<string | null>;
  };
  calendar?: {
    link(action: string): Promise<string>;
    event(fields: { start: string; end: string; day: string; weeks: number }): Promise<string>;
  };
  quick?: {
    reset(callback: (name: string | null) => void): void;
    find(words: string): Promise<
      | {
          offline?: boolean;
          rows?: { title: string; course?: string; kind?: string; cover?: string }[];
        }
      | null
      | undefined
    >;
    visit(index: number): Promise<'refresh' | 'offline' | undefined>;
    signIn(): Promise<void>;
    dismiss(): Promise<void>;
  };
  binding?: {
    read(): Promise<{ key: string | null; mac: boolean; issue: string }>;
    save(key: string | null): Promise<string | null>;
  };
}
