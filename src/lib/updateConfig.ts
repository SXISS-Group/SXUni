import { compareStableVersions, type UpdateChannel } from "@sx-group/update";
import { Channel, invoke } from "@tauri-apps/api/core";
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
type Check = { message: string; checkedAt?: string; release?: Release; checking?: boolean; downloading?: boolean; ready?: boolean; progress?: [number, number | null] };
let result: Check = { message: "Проверок пока не было" };
let pending: Promise<void> | undefined;
const listeners = new Set<() => void>();
const publish = (next: Check) => { result = next; listeners.forEach(listener => listener()); };
export const releaseCheck = {
  get: () => result,
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  run(channel: UpdateChannel = "stable") {
    if (pending || result.downloading) return pending;
    const preview = channel === "preview";
    publish({ message: "Проверяем GitHub…", checking: true, checkedAt: result.checkedAt });
    pending = invoke<Release | null>("check_release_metadata", { preview }).then(release => {
      const checkedAt = new Date().toISOString();
      if (!release) { result = { checkedAt, message: "Публичный релиз в этом канале пока отсутствует" }; return; }
      const base = preview ? release.tag.replace(/-[0-9A-Za-z.-]+(?:\+[0-9A-Za-z.-]+)?$/, "") : release.tag;
      const comparison = compareStableVersions(base, version);
      if (comparison === undefined) { result = { checkedAt, message: "Формат версии релиза не поддерживается" }; return; }
      result = comparison > 0
        ? { checkedAt, message: `Доступна версия ${release.tag}`, release }
        : { checkedAt, message: "Более новой версии нет" };
    }).catch(error => {
      result = { checkedAt: result.checkedAt, message: `Ошибка проверки: ${String(error)}` };
    }).finally(() => { pending = undefined; listeners.forEach(listener => listener()); });
    return pending;
  },
  async download(channel: UpdateChannel) {
    const release = result.release;
    if (!release || result.downloading || pending) return;
    const progress = new Channel<[number, number | null]>();
    progress.onmessage = (value) => publish({ ...result, progress: value });
    publish({ ...result, message: "Загрузка обновления…", downloading: true, ready: false, progress: undefined });
    try {
      const android = /Android/i.test(navigator.userAgent);
      await invoke(android ? "stage_android_update" : "stage_windows_update",
        { tag: release.tag, preview: channel === "preview", progress });
      publish({ ...result, message: "Пакет загружен. Подтверди установку", downloading: false, ready: true });
    } catch (error) {
      publish({ ...result, message: String(error), downloading: false, ready: false });
    }
  },
  async cancel() {
    try { await invoke("cancel_windows_update"); }
    catch (error) { publish({ ...result, message: String(error) }); }
  },
  async install() {
    if (!result.ready) return;
    try {
      if (/Android/i.test(navigator.userAgent)) {
        const message = window.SXUniNative?.installStagedUpdate?.() ?? "Установщик Android недоступен";
        if (message) throw Error(message);
      } else {
        await invoke("install_windows_update");
      }
    } catch (error) { publish({ ...result, message: String(error) }); }
  },
};
