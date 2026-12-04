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

export function compareStableVersions(left: string, right: string): number | undefined {
  const parse = (value: string) => {
    const match = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:\+[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*)?$/.exec(value);
    return match?.slice(1).map(part => BigInt(part));
  };
  const a = parse(left);
  const b = parse(right);
  if (!a || !b) return undefined;
  for (let index = 0; index < 3; index++) {
    if (a[index] !== b[index]) return a[index] > b[index] ? 1 : -1;
  }
  return 0;
}
