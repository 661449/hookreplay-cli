export interface ReplayEvent {
  id: string;
  target: string;
  body: string;
  timestamp: number;
  headers: Record<string, string>;
}

export interface ReplayOptions {
  endpoint: string;
  secret: string;
  header: string;
  delayMs: number;
  dryRun: boolean;
}

export interface ReplayResult {
  id: string;
  status: number;
  ok: boolean;
  error?: string;
}
