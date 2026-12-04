import { compareStableVersions } from "@sx-group/update";
import { invoke } from "@tauri-apps/api/core";
import { version } from "../../package.json";
import project from "../../release-config.json";

const slug = `${project.github_organization}/${project.github_repository}`;
const repository = `https://github.com/${slug}`;

export const appUpdateConfig = {
  version,
  channel: "stable",
  ...project,
  repository,
  releasesUrl: `${repository}/releases`,
  issuesUrl: `${repository}/issues/new/choose`,
} as const;

type Release = { tag: string; notes: string; assets: { name: string; size: number }[] };
type Check = { message: string; checkedAt?: string; release?: Release };
let result: Check = { message: "Проверок пока не было" };
let pending: Promise<void> | undefined;
const listeners = new Set<() => void>();
export const releaseCheck = {
  get: () => result,
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  run() {
    if (pending) return pending;
    result = { ...result, message: "Проверяем GitHub…" };
    listeners.forEach(listener => listener());
    pending = invoke<Release | null>("check_release_metadata").then(release => {
      const checkedAt = new Date().toISOString();
      if (!release) { result = { checkedAt, message: "Публичный стабильный релиз пока отсутствует" }; return; }
      const comparison = compareStableVersions(release.tag, version);
      if (comparison === undefined) { result = { checkedAt, message: "Формат версии релиза не поддерживается" }; return; }
      result = comparison > 0
        ? { checkedAt, message: `Доступна версия ${release.tag}`, release }
        : { checkedAt, message: "Более новой стабильной версии нет" };
    }).catch(error => {
      result = { checkedAt: result.checkedAt, message: `Ошибка проверки: ${String(error)}` };
    }).finally(() => { pending = undefined; listeners.forEach(listener => listener()); });
    return pending;
  },
};
