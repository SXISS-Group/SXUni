import { unavailable } from "@sx-group/update";
import { version } from "../../package.json";

export const appUpdateConfig = {
  version,
  channel: "stable",
  releasesUrl: "https://github.com/SXISS-Group/SXUni/releases",
  latestApi: "https://api.github.com/repos/SXISS-Group/SXUni/releases/latest",
  status: unavailable("Источник обновлений пока не подключён"),
} as const;
