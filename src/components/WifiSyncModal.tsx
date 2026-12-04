import { UI } from "@sx-group/design-system";
import React, { useEffect, useRef, useState } from "react";
import {
  Wifi,
  X,
  RefreshCw,
  Download,
  Upload,
  GitMerge,
  FileDown,
  FileUp,
  ShieldCheck,
  Radio,
} from "lucide-react";
import { BootstrapState, PeerDevice } from "../types";
import { SxApi } from "../lib/api";
import { Haptics } from "../lib/haptics";
import { SpringModal } from "./SpringModal";

interface Props {
  localIp: string;
  syncPort: number;
  onClose?: () => void;
  inline?: boolean;
  deviceName?: string;
  onStateReplaced: (next: BootstrapState) => void;
}

type NearbyPeer = PeerDevice & { trustedId?: string };
type PendingExchange = {
  ip: string;
  port: number;
  mode: "pull" | "push" | "merge";
  trustedId?: string;
};

export const WifiSyncModal: React.FC<Props> = ({
  localIp,
  syncPort,
  onClose,
  inline = false,
  deviceName,
  onStateReplaced,
}) => {
  const [trusted, setTrusted] = useState<[string, string, number][]>([]);
  const [history, setHistory] = useState<[number, string, string][]>([]);
  const [incoming, setIncoming] = useState<[string, string][]>([]);
  const refreshTrust = async () => {
    const [known, granted, entries] = await Promise.all([SxApi.listKnownPeers(), SxApi.listLanTrust(), SxApi.listLanHistory()]);
    setHistory(entries);
    setTrusted(known); setIncoming(granted);
  };
  const [requestTrust, setRequestTrust] = useState(false);
  const [allowTrust, setAllowTrust] = useState(false);
  const [qr, setQr] = useState("");
  const [scope, setScope] = useState(["schedule", "notes", "settings"]);
  const [pin, setPin] = useState("");
  const [incomingCode, setIncomingCode] = useState("");
  const [pending, setPending] = useState<PendingExchange | null>(null);
  const transfer = useRef<string | null>(null);
  const [progress, setProgress] = useState<[number, number | null] | null>(null);
  const [transferring, setTransferring] = useState(false);
  const [certificate, setCertificate] = useState("");
  const [localCertificate, setLocalCertificate] = useState("");
  const [peers, setPeers] = useState<NearbyPeer[]>([]);
  const [lanIps, setLanIps] = useState<string[]>([localIp]);
  const [scanning, setScanning] = useState(false);
  const [manualIp, setManualIp] = useState("");
  const [status, setStatus] = useState("");
  const [approval, setApproval] = useState<"receive" | "replace" | null>(null);

  const scanPeers = async () => {
    Haptics.light();
    setScanning(true);
    setStatus("Ищем устройства SXUni в Wi-Fi сети (UDP Broadcast + mDNS)...");
    try {
      const [ips, found] = await Promise.all([
        SxApi.getLanIps().catch(() => [localIp]),
        SxApi.discoverLanPeers(),
      ]);
      if (ips.length > 0) setLanIps(ips);
      setPeers(found.map(([peer, id]) => ({ ...peer, trustedId: id ?? undefined })));
      setStatus(
        found.length > 0
          ? `Найдено устройств: ${found.length}! Выбирай действие ниже.`
          : "Автопоиск никого не увидел. Открой SXUni на втором устройстве в той же Wi-Fi сети (отключи VPN на время синка) или введи его IP ниже и нажми «Ping»."
      );
    } catch (e) {
      setStatus(`Ошибка сканирования: ${String(e)}`);
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    scanPeers();
    void refreshTrust().catch((error) => setStatus(String(error)));
    return () => {
      void SxApi.setLanSyncPin("").catch(() => {});
      if (transfer.current) void SxApi.stopLanTransfer(transfer.current).catch(() => {});
    };
  }, []);

  const allowIncoming = async () => {
    try {
      const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
      const issued = await SxApi.setLanSyncPin(code, allowTrust);
      setIncomingCode(code);
      if (!issued) throw new Error("Сервер TLS недоступен");
      setLocalCertificate(issued);
      setStatus("Разрешена одна передача в течение двух минут.");
    } catch (error) {
      setStatus(String(error));
    }
  };

  const handlePingManual = async () => {
    if (!manualIp.trim()) return;
    Haptics.light();
    setStatus(`Проверяем связь с ${manualIp.trim()}:${syncPort}...`);
    try {
      if (!certificate.trim()) {
        setPending({ ip: manualIp.trim(), port: syncPort, mode: "merge" });
        setStatus("Вставь сертификат и код, полученные с другого устройства.");
        return;
      }
      const device = await SxApi.pingPeer(manualIp.trim(), syncPort, certificate);
      setPeers((prev) =>
        prev.some((p) => p.ip === device.ip) ? prev : [device, ...prev]
      );
      setStatus(`Найдено устройство: ${device.device_name} (группа ${device.group_name})!`);
      Haptics.success();
    } catch (e) {
      setStatus(`Нет ответа: ${String(e)}. Проверь, что оба устройства в одной Wi-Fi сети и без VPN.`);
    }
  };

  const executeSync = async (
    peer: Pick<NearbyPeer, "ip" | "port" | "trustedId">,
    mode: "pull" | "push" | "merge"
  ) => {
    if (!peer.ip.trim()) return;
    setPending({ ip: peer.ip, port: peer.port, mode, trustedId: peer.trustedId });
  };

  const confirmSync = async (approved = false) => {
    if (!pending || transferring || !scope.length) return;
    const { ip: targetIp, port: targetPort, mode, trustedId } = pending;
    if (!trustedId && (!/^\d{6}$/.test(pin) || !certificate.trim())) {
      setStatus("Введи шестизначный код второго устройства.");
      return;
    }
    if (!approved && mode === "pull" && scope.includes("schedule")) { setApproval("replace"); return; }
    Haptics.medium();
    const id = crypto.randomUUID();
    transfer.current = id;
    setProgress(null);
    setTransferring(true);
    setStatus(`Синхронизация (${mode}) с ${targetIp}...`);
    try {
      const nextState = await SxApi.syncWithPeer(
        targetIp.trim(),
        targetPort,
        pin,
        certificate,
        mode,
        scope.join(","),
        id,
        setProgress,
        trustedId,
        requestTrust,
      );
      void refreshTrust().catch(() => {});
      onStateReplaced(nextState);
      setPending(null);
      setPin("");
      Haptics.success();
      setStatus("Выбранные данные синхронизированы.");
    } catch (err) {
      setStatus(`Ошибка: ${String(err)}`);
    } finally {
      transfer.current = null;
      setTransferring(false);
    }
  };

  const handleExportSxuniFile = async () => {
    Haptics.medium();
    const jsonStr = await SxApi.exportBackup();
    const blob = new Blob([jsonStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `profile-backup-${new Date().toISOString().slice(0, 10)}.sxuni`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus("Локальный профиль экспортирован в файл .sxuni");
  };

  const handleImportSxuniFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
    merge: boolean
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const raw = await file.text();
    try {
      const nextState = await SxApi.importBackup(raw, merge);
      onStateReplaced(nextState);
      Haptics.success();
      setStatus(`Профиль из ${file.name} успешно загружен!`);
    } catch (err) {
      setStatus(`Ошибка чтения файла .sxuni: ${String(err)}`);
    }
  };

  const primaryIp = lanIps[0] || localIp;
  useEffect(() => {
    if (!incomingCode || !localCertificate) { setQr(""); return; }
    let active = true;
    const payload = JSON.stringify({ sxuni: 1, ip: primaryIp, port: syncPort, pin: incomingCode, certificate: localCertificate });
    import("qrcode").then(({ default: qrCode }) => qrCode.toDataURL(payload, { width: 280, margin: 3 })).then((value) => {
      if (active) setQr(value);
    }).catch(() => { if (active) setQr(""); });
    const timer = window.setTimeout(() => {
      setIncomingCode("");
      setLocalCertificate("");
      setQr("");
    }, 120_000);
    return () => { active = false; window.clearTimeout(timer); };
  }, [incomingCode, localCertificate, primaryIp, syncPort]);

  const readQr = async (file: File) => {
    const bitmap = await createImageBitmap(file);
    try {
      const canvas = document.createElement("canvas");
      const factor = Math.min(1, 1500 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * factor));
      canvas.height = Math.max(1, Math.round(bitmap.height * factor));
      const context = canvas.getContext("2d");
      if (!context) throw Error("Изображение недоступно");
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      const { default: jsQR } = await import("jsqr");
      const code = jsQR(pixels.data, pixels.width, pixels.height);
      const data = JSON.parse(code?.data ?? "null");
      if (data?.sxuni !== 1 || typeof data.ip !== "string" || data.ip.length > 45
        || data.port !== syncPort || !/^\d{6}$/.test(data.pin)
        || typeof data.certificate !== "string" || data.certificate.length > 4096) {
        throw Error("Не распознан код сопряжения SXUni");
      }
      setCertificate(data.certificate);
      setPin(data.pin);
      setPending({ ip: data.ip, port: data.port, mode: "merge" });
    } finally { bitmap.close(); }
  };

  const content = (
      <div className={inline ? "space-y-4 sx-reveal" : "sx-overlay-surface rounded-card w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto"}>
        <div className="flex items-center justify-between border-b border-borderSubtle pb-3">
          <div className="flex items-center gap-2">
            <Wifi className="w-5 h-5 text-accent" />
            <h3 className="text-sm sm:text-base font-extrabold">
              Синхронизация устройств
            </h3>
          </div>
          {!inline && <button aria-label="Закрыть синхронизацию"
            onClick={() => {
              Haptics.light();
              onClose?.();
            }}
            className="liquid-pill p-1.5 rounded-full text-textMuted hover:text-textPrimary active:scale-90 transition"
          >
            <X className="w-4 h-4" />
          </button>}
        </div>

        <div className="grid md:grid-cols-3 gap-3 liquid-pill rounded-2xl p-4">
          <div className="md:col-span-2 space-y-2">
            <div className="text-xs font-bold text-accent uppercase tracking-wider flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              Это устройство в Wi-Fi сети
            </div>
            {deviceName && <p className="text-sm font-bold">{deviceName}</p>}
            <details className="sx-disclosure"><summary>Сетевые параметры</summary>
            <div className="flex flex-wrap items-center gap-1.5">
              {lanIps.map((ip, idx) => (
                <span
                  key={ip}
                  className={`px-2.5 py-1 rounded-full font-mono text-xs font-bold ${
                    idx === 0
                      ? "bg-accent/20 text-accent border border-accent/40"
                      : "bg-bgCard text-textMuted border border-borderSubtle"
                  }`}
                >
                  {ip}:{syncPort}
                </span>
              ))}
            </div></details>
            <button type="button" onClick={() => setApproval("receive")} className="sx-action">
              Разрешить входящий обмен
            </button>
            {localCertificate && (
              <div className="space-y-2">
                <p className="text-sm">Код <strong className="font-mono tracking-widest">{incomingCode}</strong></p>
                <label className="block text-xs">
                  Передай этот сертификат напрямую со второго экрана или через доверенный канал
                  <textarea readOnly value={localCertificate} onFocus={(event) => event.target.select()} className="sx-field block w-full" />
                </label>
                <button className="sx-action" onClick={async () => {
                  try {
                    await SxApi.setLanSyncPin("");
                    setIncomingCode("");
                    setLocalCertificate("");
                    setStatus("Входящий обмен закрыт.");
                  } catch (error) {
                    setStatus(String(error));
                  }
                }}>Отозвать разрешение</button>
              </div>
            )}
            <p className="text-[11px] text-textMuted">
              Если включён VPN — поставь его на паузу на 5 секунд, чтобы ПК и телефон видели друг друга в домашнем Wi-Fi.
            </p>
          </div>

          <div className="flex flex-col items-center justify-center bg-bgCard border border-borderSubtle rounded-2xl p-3">

            <span className="text-[10px] font-mono text-textMuted text-center break-all">
              {primaryIp}:{syncPort}
            </span>
            {qr && <img src={qr} width={280} height={280} alt="Одноразовый QR-код сопряжения" />}
            <label className="text-sm">Считать QR с изображения
              <UI.FilePicker className="block max-w-full" accept="image/*" disabled={transferring}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void readQr(file).catch((error) => setStatus(String(error)));
                }} />
            </label>
          </div>
        </div>

        <section className="sx-surface p-3 space-y-2">
          <h4 className="font-bold">Доверенные устройства</h4>
          <label className="block text-sm"><UI.Checkbox checked={allowTrust} disabled={!!incomingCode} onChange={(event) => setAllowTrust(event.target.checked)} /> Разрешить повторное подключение по следующему PIN</label>
          <button type="button" className="sx-action" onClick={async () => { try { await SxApi.revokeLanTrust(); await refreshTrust(); setStatus("Доступ входящих устройств отозван"); } catch (error) { setStatus(String(error)); } }}>Отозвать входящий доступ</button>
          {incoming.map(([id, label]) => <div key={id} className="flex items-center flex-wrap gap-2">
            <span>Входящий доступ · {label}</span>
            <button type="button" className="sx-action" onClick={async () => {
              try { await SxApi.revokeLanTrust(id); await refreshTrust(); } catch (error) { setStatus(String(error)); }
            }}>Отозвать</button>
          </div>)}
          {trusted.map(([id, ip, port]) => {
            const nearby = peers.find((peer) => peer.trustedId === id);
            return <div key={id} className="flex flex-wrap gap-2">
            <button type="button" className="sx-action" disabled={transferring} onClick={() =>
              setPending({ ip: nearby?.ip ?? ip, port: nearby?.port ?? port, mode: "merge", trustedId: id })
            }>{nearby?.ip ?? ip}</button>
            <button type="button" className="sx-action" disabled={transferring} onClick={async () => {
              try {
                await SxApi.forgetKnownPeer(id);
                setPeers((current) => current.map((peer) => peer.trustedId === id ? { ...peer, trustedId: undefined } : peer));
                setPending((current) => current?.trustedId === id ? null : current);
                await refreshTrust();
              } catch (error) { setStatus(String(error)); }
            }}>Забыть</button>
          </div>;
          })}
        </section>
        <details className="sx-surface p-3">
          <summary className="font-bold">История обмена</summary>
          {history.length ? <ul className="mt-2 space-y-2">{history.map(([at, action], index) =>
            <li key={at + "-" + index}>{action === "push" ? "Отправлено" : action === "merge" ? "Объединено" : "Получено"} · {new Date(at).toLocaleString("ru")}</li>
          )}</ul> : <p className="text-sm text-textMuted">Завершённых обменов пока нет</p>}
        </details>
        {pending && (
          <form onSubmit={(event) => { event.preventDefault(); void confirmSync(); }} className="sx-surface space-y-3 p-4" aria-label="Сопряжение">
            <h4 className="font-bold">Сопряжение с {pending.ip}</h4>
            {!pending.trustedId && <>
            <label className="block text-sm">
              Шестизначный код с другого устройства
              <input autoFocus required value={pin} inputMode="numeric" pattern="[0-9]{6}"
                onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
                className="sx-field block w-full font-mono" />
            </label>
            <label className="block text-sm">
              Сертификат другого устройства
              <textarea required value={certificate} maxLength={4096}
                onChange={(event) => setCertificate(event.target.value)} className="sx-field block w-full" />
            </label>
            <label className="text-sm"><UI.Checkbox checked={requestTrust} onChange={(event) => setRequestTrust(event.target.checked)} /> Доверять этому устройству</label>
            </>}
            <fieldset disabled={transferring} className="flex flex-wrap gap-3">
              <legend>Данные для обмена</legend>
              {([["schedule", "Расписание и парсеры"], ["notes", "Заметки и дедлайны"], ["settings", "Настройки и темы"]] as const).map(([id, label]) => (
                <label key={id}><UI.Checkbox checked={scope.includes(id)}
                  onChange={(event) => setScope((current) => event.target.checked ? [...current, id] : current.filter((value) => value !== id))} /> {label}</label>
              ))}
            </fieldset>
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={transferring || !scope.length} className="sx-action">{transferring ? "Передача…" : "Подтвердить обмен"}</button>
              <button type="button" className="sx-action" onClick={() => {
                if (transfer.current) void SxApi.stopLanTransfer(transfer.current).catch((error) => setStatus(String(error)));
                else { setPending(null); setPin(""); }
              }}>{transferring ? "Остановить обмен" : "Отмена"}</button>
            </div>
            {transferring && <div>
              <progress aria-label="Передача данных" max={progress?.[1] || undefined} value={progress?.[1] ? progress[0] : undefined} />
              {progress && <span className="text-sm">
                {" "}{Math.round(progress[0] / 1024)} КиБ
                {pending.mode === "push" && progress[0] === progress[1] && " · ждём подтверждения"}
              </span>}
            </div>}
            <p role="status" className="text-sm">{status}</p>
          </form>
        )}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-textMuted uppercase">
              Устройства рядом ({peers.length})
            </span>
            <button
              onClick={scanPeers}
              disabled={scanning}
              className="liquid-pill px-3 py-1 rounded-full text-xs font-semibold flex items-center gap-1.5 hover:border-accent active:scale-95 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanning ? "animate-spin" : ""}`} />
              Сканировать сеть
            </button>
          </div>

          {peers.length > 0 && (
            <div className="space-y-2">
              {peers.map((peer) => (
                <div
                  key={peer.ip}
                  className="p-3 rounded-2xl liquid-pill flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <div className="text-sm font-bold">{peer.device_name}</div>
                    {peer.trustedId && <div className="text-xs text-textMuted">Сертификат подтверждён</div>}
                    <div className="text-xs text-textMuted font-mono">
                      {peer.ip}:{peer.port} • Группа: {peer.group_name}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => executeSync(peer, "pull")}
                      className="px-2.5 py-1.5 rounded-full bg-accent text-black text-xs font-bold flex items-center gap-1 active:scale-95 transition"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Забрать
                    </button>
                    <button
                      onClick={() => executeSync(peer, "push")}
                      className="px-2.5 py-1.5 rounded-full bg-bgCard border border-borderSubtle text-xs font-semibold flex items-center gap-1 active:scale-95 transition"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Отправить
                    </button>
                    <button
                      onClick={() => executeSync(peer, "merge")}
                      className="px-2.5 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-1 active:scale-95 transition"
                    >
                      <GitMerge className="w-3.5 h-3.5" />
                      Merge
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="p-3 rounded-2xl liquid-pill space-y-2">
            <div className="flex items-center gap-2">
              <input
                value={manualIp}
                onChange={(e) => setManualIp(e.target.value)}
                placeholder="Введи IP второго устройства (например: 192.168.1.45)"
                className="flex-1 bg-bgCard border border-borderSubtle rounded-xl px-3 py-2 text-xs font-mono"
              />
              <button
                onClick={handlePingManual}
                className="px-3 py-2 rounded-xl bg-accent/20 border border-accent/40 text-accent text-xs font-bold flex items-center gap-1 shrink-0 active:scale-95 transition"
              >
                <Radio className="w-3.5 h-3.5" />
                Ping
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => executeSync({ ip: manualIp, port: syncPort }, "pull")}
                className="px-3 py-1.5 rounded-full bg-accent text-black text-xs font-bold flex items-center gap-1 active:scale-95 transition"
              >
                <Download className="w-3.5 h-3.5" />
                Забрать с IP
              </button>
              <button
                onClick={() => executeSync({ ip: manualIp, port: syncPort }, "push")}
                className="px-3 py-1.5 rounded-full bg-bgCard border border-borderSubtle text-xs font-semibold flex items-center gap-1 active:scale-95 transition"
              >
                <Upload className="w-3.5 h-3.5" />
                Отправить на IP
              </button>
              <button
                onClick={() => executeSync({ ip: manualIp, port: syncPort }, "merge")}
                className="px-3 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-1 active:scale-95 transition"
              >
                <GitMerge className="w-3.5 h-3.5" />
                Умное слияние
              </button>
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-borderSubtle flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-textMuted">
            Резервная копия профиля и заметок в файл{" "}
            <span className="font-mono text-textPrimary">.sxuni</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleExportSxuniFile}
              className="liquid-pill px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 hover:border-accent active:scale-95 transition"
            >
              <FileDown className="w-3.5 h-3.5 text-accent" />
              Экспорт
            </button>
            <label className="cursor-pointer liquid-pill px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 hover:border-accent active:scale-95 transition">
              <FileUp className="w-3.5 h-3.5 text-emerald-400" />
              Импорт
              <UI.FilePicker
                accept=".sxuni,.json"
                onChange={(e) => handleImportSxuniFile(e, true)}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {status && (
          <div className="p-2.5 rounded-xl bg-accent/10 border border-accent/30 text-xs text-accent font-medium">
            {status}
          </div>
        )}
      </div>
  );
  return <>
    {inline ? content : <SpringModal origin="top-right" onClose={() => onClose?.()}>{content}</SpringModal>}
    {approval && <UI.ConfirmDialog
      title={approval === "receive" ? "Разрешить входящую передачу?" : "Заменить локальное расписание?"}
      onClose={() => setApproval(null)}
      actions={[
        { label: "Отмена", run: () => setApproval(null) },
        { label: "Продолжить", run: () => {
          setApproval(null);
          if (approval === "receive") void allowIncoming();
          else void confirmSync(true);
        } },
      ]}>
      {approval === "receive" ? "Профиль и расписание могут измениться при получении данных." : "Для объединения локального и полученного расписания выбери слияние."}
    </UI.ConfirmDialog>}
  </>;
};
