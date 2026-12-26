export {};

type ServiceResponse = {
  success: boolean;
  command: string;
  status: {
    phase: "disconnected" | "connecting" | "connected" | "disconnecting" | "faulted";
    profileId: string | null;
    updatedAt: string;
    safeErrorCode: string | null;
    rxBytes?: number | null; txBytes?: number | null; lastHandshakeAt?: string | null; endpoint?: string | null; killSwitchActive?: boolean;
  };
  errorCode: string | null;
  detail?: string | null;
};

declare global {
  interface Window {
    wickedDesktop?: {
      status: () => Promise<{
        success: boolean;
        command: string;
        status: {
          phase: "disconnected" | "connecting" | "connected" | "disconnecting" | "faulted";
          profileId: string | null;
          updatedAt: string;
          safeErrorCode: string | null;
        };
        errorCode: string | null;
      }>;
      connect: (profileId: string) => Promise<ServiceResponse>;
      disconnect: () => Promise<ServiceResponse>;
      probe?: (host: string, port: number) => Promise<{ ok: boolean; ms?: number; error?: string }>;
      setTray?: (enabled: boolean) => Promise<{ ok: boolean; error?: string }>;
      setLaunchOnStartup?: (enabled: boolean, startMinimized?: boolean) => Promise<{ ok: boolean; openAtLogin?: boolean; error?: string }>;
      setNotifications?: (enabled: boolean) => Promise<{ ok: boolean; error?: string }>;
      notify?: (title: string, body: string) => Promise<{ ok: boolean; error?: string }>;
      connectWireGuard?: (config: string, enableKillSwitch?: boolean) => Promise<ServiceResponse>;
      killSwitchStatus?: () => Promise<ServiceResponse>;
      killSwitchRemove?: () => Promise<ServiceResponse>;
      homeStart?: (serverConf: string) => Promise<ServiceResponse>;
      homeStop?: () => Promise<ServiceResponse>;
      warpStatus?: () => Promise<ServiceResponse>;
      torStart?: () => Promise<ServiceResponse>;
      torStop?: () => Promise<ServiceResponse>;
      torStatus?: () => Promise<ServiceResponse>;
      warpConnect?: () => Promise<ServiceResponse>;
      warpDisconnect?: () => Promise<ServiceResponse>;
      warpWgConnect?: (killSwitch?: boolean) => Promise<ServiceResponse>;
      torStartBridges?: (bridges: string) => Promise<ServiceResponse>;
      appsDetect?: () => Promise<ServiceResponse>;
      enginesStatus?: () => Promise<ServiceResponse>;
      openVpnStart?: (config: string) => Promise<ServiceResponse>;
      openVpnStatus?: () => Promise<ServiceResponse>;
      openVpnStop?: () => Promise<ServiceResponse>;
      amneziaStart?: (config: string) => Promise<ServiceResponse>;
      amneziaStatus?: () => Promise<ServiceResponse>;
      amneziaStop?: () => Promise<ServiceResponse>;
      nativeConnect?: (json: string) => Promise<ServiceResponse>;
      nativeStatus?: (kind: string) => Promise<ServiceResponse>;
      nativeDisconnect?: (kind: string) => Promise<ServiceResponse>;
      proxyStart?: (kind: string, uri: string) => Promise<ServiceResponse>;
      proxyStatus?: (kind: string) => Promise<ServiceResponse>;
      proxyStop?: (kind: string) => Promise<ServiceResponse>;
      systemProxy?: (action: string, port: number, kind: string) => Promise<ServiceResponse>;
      splitApply?: (json: string) => Promise<ServiceResponse>;
      vpnhoodProvision?: (key: string) => Promise<ServiceResponse>;
      vpnhoodConnect?: (consent: boolean) => Promise<ServiceResponse>;
      vpnhoodStatus?: () => Promise<ServiceResponse>;
      homeSetup?: (kind: string, consent: boolean) => Promise<ServiceResponse>;
      homePeerConnect?: () => Promise<ServiceResponse>;
      vpnhoodProvisionFile?: () => Promise<ServiceResponse>;
      simpleStatus?: () => Promise<ServiceResponse>;
      simpleDisconnect?: () => Promise<ServiceResponse>;
      simpleSave?: (kind: string, config: string) => Promise<ServiceResponse>;
      simpleConnect?: (consent: boolean, killSwitch?: boolean) => Promise<ServiceResponse>;
      simpleForget?: () => Promise<ServiceResponse>;
      provisionConnect?: (accountNumber: string, backendUrl: string, killSwitch?: boolean, options?: Record<string, boolean>) => Promise<ServiceResponse>;
      accountStatus?: () => Promise<ServiceResponse>;
    };
  }
}
