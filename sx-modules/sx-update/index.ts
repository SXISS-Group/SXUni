export type UpdateChannel = "stable" | "preview";
export interface UpdatePreferences { automaticCheck: boolean; channel: UpdateChannel }
export interface ReleaseMetadata {
  version: string;
  channel: UpdateChannel;
  publishedAt: string;
  changes: string;
  assets: readonly { platform: string; architecture: string; url: string; sha256?: string; signature?: string }[];
}
export type Verification = "pending" | "verified" | "failed";
export interface UpdateError { stage: "check" | "download" | "integrity" | "signature" | "compatibility"; message: string }
export type UpdateStatus =
  | { state: "unavailable"; reason: string }
  | { state: "idle" }
  | { state: "checking" }
  | { state: "up-to-date"; checkedAt: string }
  | { state: "available"; release: ReleaseMetadata; checkedAt: string }
  | { state: "downloading"; received: number; total?: number }
  | { state: "verifying"; integrity: Verification; signature: Verification }
  | { state: "failed"; error: UpdateError };
export interface UpdateService {
  currentVersion(): string;
  check(channel: UpdateChannel, trigger: "automatic" | "manual", signal?: AbortSignal): Promise<UpdateStatus>;
}
export function unavailable(reason: string): UpdateStatus { return { state: "unavailable", reason }; }
