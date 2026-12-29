using System.Buffers.Binary;
using System.IO.Pipes;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Wicked.Core.Contracts;
using Wicked.Core.Engine;

namespace Wicked.Core.Ipc;

/// <summary>
/// Local named-pipe control endpoint. The installer must provision
/// WICKED_ALLOWED_CLIENT_SID with one intended interactive user's SID.
/// No pipe is created with a permissive default ACL.
/// </summary>
public sealed class WickedPipeServer(
    IVpnEngine engine,
    WireGuardTunnelEngine wireGuardEngine,
    ExternalLayers externalLayers,
    ILogger<WickedPipeServer> logger) : BackgroundService
{
    public const string PipeName = "WickedVpn.Control.v1";
    private const int MaxMessageBytes = 64 * 1024;
    private const int MaxCommandCharacters = 32;
    private const int MaxProfileIdCharacters = 128;
    private const int MaxCredentialReferenceCharacters = 128;
    // v0.8.5: worst-case connect (stale uninstall+adapter+handshake+provision retry) exceeds 110s; cancelling mid-flight left UI failed while service connected behind it.
    private static readonly TimeSpan RequestTimeout = TimeSpan.FromSeconds(240);
    private static readonly JsonSerializerOptions JsonOptions = CreateJsonOptions();
    private readonly TcpFallbackTunnel _tcpFallback = new();

    private static JsonSerializerOptions CreateJsonOptions()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web)
        {
            MaxDepth = 8,
            UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow
        };
        options.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase));
        return options;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var allowedSidText = Environment.GetEnvironmentVariable("WICKED_ALLOWED_CLIENT_SID");
        if (string.IsNullOrWhiteSpace(allowedSidText))
        {
            logger.LogCritical("WICKED_ALLOWED_CLIENT_SID is missing. IPC endpoint will not start.");
            throw new InvalidOperationException("The installer must configure WICKED_ALLOWED_CLIENT_SID before starting Wicked Core.");
        }

        SecurityIdentifier allowedSid;
        try
        {
            allowedSid = new SecurityIdentifier(allowedSidText);
        }
        catch (ArgumentException)
        {
            logger.LogCritical("WICKED_ALLOWED_CLIENT_SID is invalid. IPC endpoint will not start.");
            throw new InvalidOperationException("WICKED_ALLOWED_CLIENT_SID must contain a valid Windows SID.");
        }

        // Reject broad built-in principals. A typo or unsafe installer setting
        // must not silently grant every local user access to the control pipe.
        if (IsBroadPrincipal(allowedSid))
        {
            logger.LogCritical("WICKED_ALLOWED_CLIENT_SID identifies a broad Windows principal. IPC endpoint will not start.");
            throw new InvalidOperationException("WICKED_ALLOWED_CLIENT_SID must identify one intended user, not a broad Windows group.");
        }

        var security = new PipeSecurity();
        security.SetAccessRuleProtection(isProtected: true, preserveInheritance: false);
        security.AddAccessRule(new PipeAccessRule(
            allowedSid,
            PipeAccessRights.ReadWrite,
            AccessControlType.Allow));
        security.AddAccessRule(new PipeAccessRule(
            new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null),
            PipeAccessRights.FullControl,
            AccessControlType.Allow));

        logger.LogInformation("Wicked VPN control pipe is starting with an explicit client SID ACL.");

        // Several instances: one long connect must not block status polling.
        const int workerCount = 4;
        var workers = Enumerable.Range(0, workerCount)
            .Select(_ => RunWorkerAsync(security, workerCount, stoppingToken))
            .ToArray();
        await Task.WhenAll(workers);
    }

    private async Task RunWorkerAsync(PipeSecurity security, int maxInstances, CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            await using var pipe = NamedPipeServerStreamAcl.Create(
                PipeName,
                PipeDirection.InOut,
                maxNumberOfServerInstances: maxInstances,
                PipeTransmissionMode.Byte,
                PipeOptions.Asynchronous,
                inBufferSize: 4096,
                outBufferSize: 4096,
                security);

            // A permitted local client must not be able to occupy the only pipe
            // instance indefinitely without sending a request.
            using var acceptCts = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
            acceptCts.CancelAfter(TimeSpan.FromSeconds(15));
            try
            {
                await pipe.WaitForConnectionAsync(acceptCts.Token);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (OperationCanceledException)
            {
                logger.LogDebug("Wicked VPN IPC connection attempt expired before a client connected.");
                continue;
            }

            using var requestCts = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
            requestCts.CancelAfter(RequestTimeout);
            try
            {
                await HandleClientAsync(pipe, requestCts.Token);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (OperationCanceledException)
            {
                logger.LogWarning("Wicked VPN IPC request exceeded its time limit.");
            }
            catch (Exception ex)
            {
                // Do not log request payloads, credential references, or user data.
                logger.LogWarning("Wicked VPN IPC request failed: {ExceptionType}", ex.GetType().Name);
            }
        }
    }

    // Fixed path only — never caller-supplied. LAN-endpoint peer config
    // written by the elevated home setup script; public-endpoint file is
    // the fallback. Contents hold a private key: read in-service only.
    private static string ReadHomePeerConfig()
    {
        var dir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),
            "WickedVPN", "HomeServer");
        foreach (var name in new[] { "wicked-home-peer-lan.conf", "wicked-home-peer.conf" })
        {
            var path = Path.Combine(dir, name);
            if (File.Exists(path))
            {
                var text = File.ReadAllText(path);
                if (text.Length is > 0 and <= WireGuardConfig.MaxConfigCharacters) return text;
            }
        }
        throw new FileNotFoundException("Home peer config not found — run home setup first.");
    }

    private static bool IsBroadPrincipal(SecurityIdentifier sid) =>
        sid.IsWellKnown(WellKnownSidType.WorldSid) ||
        sid.IsWellKnown(WellKnownSidType.AuthenticatedUserSid) ||
        sid.IsWellKnown(WellKnownSidType.BuiltinUsersSid) ||
        sid.IsWellKnown(WellKnownSidType.InteractiveSid) ||
        sid.IsWellKnown(WellKnownSidType.BuiltinGuestsSid) ||
        sid.IsWellKnown(WellKnownSidType.BuiltinAdministratorsSid) ||
        sid.IsWellKnown(WellKnownSidType.LocalServiceSid) ||
        sid.IsWellKnown(WellKnownSidType.NetworkServiceSid) ||
        sid.IsWellKnown(WellKnownSidType.AnonymousSid);

    private static bool ContainsControlCharacters(string value)
    {
        foreach (var character in value)
            if (char.IsControl(character))
                return true;
        return false;
    }

    private static void EnsureNoDuplicateProperties(JsonElement element)
    {
        if (element.ValueKind == JsonValueKind.Object)
        {
            var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var property in element.EnumerateObject())
            {
                if (!names.Add(property.Name))
                    throw new InvalidDataException("IPC JSON contains a duplicate property.");
                EnsureNoDuplicateProperties(property.Value);
            }
        }
        else if (element.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in element.EnumerateArray())
                EnsureNoDuplicateProperties(item);
        }
    }

    private async Task HandleClientAsync(NamedPipeServerStream pipe, CancellationToken cancellationToken)
    {
        var header = new byte[sizeof(int)];
        await pipe.ReadExactlyAsync(header, cancellationToken);
        var length = BinaryPrimitives.ReadInt32LittleEndian(header);
        if (length is <= 0 or > MaxMessageBytes)
            throw new InvalidDataException("IPC message size is invalid.");

        var payload = new byte[length];
        await pipe.ReadExactlyAsync(payload, cancellationToken);
        using var document = JsonDocument.Parse(payload, new JsonDocumentOptions
        {
            MaxDepth = 8,
            CommentHandling = JsonCommentHandling.Disallow,
            AllowTrailingCommas = false
        });
        if (document.RootElement.ValueKind != JsonValueKind.Object)
            throw new InvalidDataException("IPC request must be a JSON object.");
        EnsureNoDuplicateProperties(document.RootElement);
        var request = JsonSerializer.Deserialize<IpcRequest>(payload, JsonOptions)
            ?? throw new InvalidDataException("IPC request is empty.");

        if (string.IsNullOrWhiteSpace(request.Command) ||
            request.Command.Length > MaxCommandCharacters ||
            ContainsControlCharacters(request.Command))
            throw new InvalidDataException("IPC command is invalid.");

        IpcResponse response;
        switch (request.Command)
        {
            case "status":
                var wgStatus = await wireGuardEngine.RefreshStatusAsync(cancellationToken);
                response = new IpcResponse(true, "status",
                    wgStatus.Phase is ConnectionPhase.Connected or ConnectionPhase.Faulted
                        ? wgStatus : engine.Status);
                break;

            case "connect":
                if (string.IsNullOrWhiteSpace(request.ProfileId) ||
                    request.ProfileId.Length > MaxProfileIdCharacters ||
                    ContainsControlCharacters(request.ProfileId) ||
                    string.IsNullOrWhiteSpace(request.AccessKeyReference) ||
                    request.AccessKeyReference.Length > MaxCredentialReferenceCharacters ||
                    ContainsControlCharacters(request.AccessKeyReference))
                {
                    response = new IpcResponse(false, "connect", engine.Status, "INVALID_REQUEST");
                    break;
                }

                try
                {
                    await engine.ConnectAsync(
                        new ConnectRequest(request.ProfileId, request.AccessKeyReference, request.ConsentNoKillSwitch),
                        cancellationToken);
                    response = new IpcResponse(true, "connect", engine.Status);
                }
                catch (ArgumentException)
                {
                    response = new IpcResponse(false, "connect", engine.Status, "INVALID_CONNECT_REQUEST");
                }
                catch (InvalidOperationException)
                {
                    response = new IpcResponse(false, "connect", engine.Status, "ENGINE_NOT_READY");
                }
                catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
                {
                    throw;
                }
                catch (Exception)
                {
                    response = new IpcResponse(false, "connect", engine.Status, "VPN_ENGINE_CONNECT_FAILED");
                }
                break;

            case "connect-wireguard":
                if (string.IsNullOrWhiteSpace(request.ProfileId) ||
                    request.ProfileId.Length > MaxProfileIdCharacters ||
                    ContainsControlCharacters(request.ProfileId) ||
                    string.IsNullOrWhiteSpace(request.WireGuardConfig) ||
                    request.WireGuardConfig.Length > WireGuardConfig.MaxConfigCharacters)
                {
                    response = new IpcResponse(false, "connect-wireguard", engine.Status, "INVALID_REQUEST");
                    break;
                }

                try
                {
                    // Config text contains a private key: pass it straight
                    // to the engine, never log or reflect it. Engines
                    // without a WireGuard path (including the currently
                    // registered VpnHood engine) reject with ENGINE_NOT_READY.
                    await wireGuardEngine.ConnectWireGuardAsync(
                        new WireGuardConnectRequest(request.ProfileId, request.WireGuardConfig, request.EnableKillSwitch),
                        cancellationToken);
                    response = new IpcResponse(true, "connect-wireguard", wireGuardEngine.Status);
                }
                catch (ArgumentException ex)
                {
                    // Validator detail is secret-free (never echoes values).
                    response = new IpcResponse(false, "connect-wireguard", engine.Status,
                        "INVALID_WIREGUARD_CONFIG", ex.Message);
                }
                catch (WireGuardHandshakeException ex)
                {
                    response = new IpcResponse(false, "connect-wireguard", wireGuardEngine.Status, "HANDSHAKE_TIMEOUT", SafeDetail(ex));
                }
                catch (InvalidOperationException ex)
                {
                    // v0.8.5: detail was dropped entirely here — adapter
                    // diagnostics never reached the UI on this path.
                    response = new IpcResponse(false, "connect-wireguard", wireGuardEngine.Status,
                        wireGuardEngine.Status.SafeErrorCode ?? "WIREGUARD_CONNECT_FAILED", SafeDetail(ex));
                }
                catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
                {
                    throw;
                }
                catch (Exception)
                {
                    response = new IpcResponse(false, "connect-wireguard", engine.Status, "WIREGUARD_CONNECT_FAILED");
                }
                break;

            case "home-start":
                if (string.IsNullOrWhiteSpace(request.WireGuardConfig) ||
                    request.WireGuardConfig.Length > Engine.WireGuardConfig.MaxConfigCharacters)
                {
                    response = new IpcResponse(false, "home-start", wireGuardEngine.Status, "INVALID_REQUEST");
                    break;
                }
                try
                {
                    await wireGuardEngine.StartHomeServerAsync(request.WireGuardConfig, cancellationToken);
                    response = new IpcResponse(true, "home-start", wireGuardEngine.Status);
                }
                catch (ArgumentException)
                {
                    response = new IpcResponse(false, "home-start", wireGuardEngine.Status, "INVALID_WIREGUARD_CONFIG");
                }
                catch (Exception ex)
                {
                    response = new IpcResponse(false, "home-start", wireGuardEngine.Status, "HOME_START_FAILED", SafeDetail(ex));
                }
                break;

            case "home-stop":
                try
                {
                    await wireGuardEngine.StopHomeServerAsync(cancellationToken);
                    response = new IpcResponse(true, "home-stop", wireGuardEngine.Status);
                }
                catch (Exception)
                {
                    response = new IpcResponse(false, "home-stop", wireGuardEngine.Status, "HOME_STOP_FAILED");
                }
                break;

            case "disconnect":
                try
                {
                    // v0.8.5: always disconnect, even if this process
                    // restarted and phase says Disconnected — the tunnel
                    // service persists and must not run invisibly.
                    try { await wireGuardEngine.DisconnectAsync(cancellationToken); } catch { }
                    try { await engine.DisconnectAsync(cancellationToken); } catch { }
                    externalLayers.StopTor(); externalLayers.StopOpenVpn();
                    await externalLayers.StopAmneziaAsync(cancellationToken);
                    await externalLayers.WarpDisconnectAsync(cancellationToken);
                    foreach (var pk in new[] { "shadowsocks", "xray", "hysteria", "wstunnel", "chisel", "dnscrypt" })
                        externalLayers.StopProxy(pk);
                    _tcpFallback.Stop();
                    try { await externalLayers.NativeDisconnectAsync("ikev2", cancellationToken); } catch { }
                    try { await externalLayers.NativeDisconnectAsync("sstp", cancellationToken); } catch { }
                    try { SystemProxy.Disable(); } catch { }
                    response = new IpcResponse(true, "disconnect", wireGuardEngine.Status);
                }
                catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
                {
                    throw;
                }
                catch (Exception)
                {
                    response = new IpcResponse(false, "disconnect", engine.Status, "VPN_ENGINE_DISCONNECT_FAILED");
                }
                break;

            case "warp-status":
                // Official-client detection only; never bundles/resells WARP.
                var warpState = await externalLayers.WarpStatusAsync(cancellationToken);
                response = new IpcResponse(true, "warp-status", engine.Status, null, warpState);
                break;

            case "tor-start":
                var torStart = externalLayers.StartTor();
                response = new IpcResponse(torStart is "starting" or "ready", "tor-start",
                    engine.Status, torStart == "not-bundled" ? "TOR_NOT_BUNDLED" : null,
                    $"{torStart}:{externalLayers.TorBootstrapPercent}");
                break;

            case "tor-stop":
                response = new IpcResponse(true, "tor-stop", engine.Status, null,
                    $"{externalLayers.StopTor()}:0");
                break;

            case "warp-connect":
                var warpConnect = await externalLayers.WarpConnectAsync(cancellationToken);
                response = new IpcResponse(warpConnect == "connected", "warp-connect", engine.Status,
                    warpConnect == "not-installed" ? "WARP_NOT_INSTALLED" : null, warpConnect);
                break;

            case "warp-disconnect":
                var warpDisconnect = await externalLayers.WarpDisconnectAsync(cancellationToken);
                response = new IpcResponse(warpDisconnect == "disconnected", "warp-disconnect", engine.Status,
                    warpDisconnect == "not-installed" ? "WARP_NOT_INSTALLED" : null, warpDisconnect);
                break;

            case "tor-start-bridges":
                var torBridges = externalLayers.StartTor(request.LayerConfig);
                response = new IpcResponse(torBridges is "starting" or "ready", "tor-start-bridges",
                    engine.Status, torBridges == "not-bundled" ? "TOR_NOT_BUNDLED" :
                    torBridges == "faulted" ? "TOR_BRIDGE_INVALID" : null,
                    $"{torBridges}:{externalLayers.TorBootstrapPercent}");
                break;

            case "apps-detect":
                response = new IpcResponse(true, "apps-detect", engine.Status, null,
                    ExternalLayers.DetectApps());
                break;

            case "engines-status":
                response = new IpcResponse(true, "engines-status", engine.Status, null,
                    ExternalLayers.EnginesStatus());
                break;

            case "tor-status":
                response = new IpcResponse(true, "tor-status", engine.Status, null,
                    $"{externalLayers.TorStatus()}:{externalLayers.TorBootstrapPercent}");
                break;

            case "openvpn-start":
                var ovpnStart = externalLayers.StartOpenVpn(request.LayerConfig);
                response = new IpcResponse(ovpnStart is "starting" or "ready", "openvpn-start",
                    engine.Status, ovpnStart == "not-bundled" ? "OPENVPN_NOT_BUNDLED" :
                    ovpnStart == "invalid" ? "OPENVPN_CONFIG_INVALID" : null, ovpnStart);
                break;
            case "openvpn-status":
                response = new IpcResponse(true, "openvpn-status", engine.Status, null,
                    externalLayers.OpenVpnStatus());
                break;
            case "openvpn-stop":
                response = new IpcResponse(true, "openvpn-stop", engine.Status, null,
                    externalLayers.StopOpenVpn());
                break;
            case "amnezia-start":
                var awgStart = await externalLayers.StartAmneziaAsync(request.LayerConfig, cancellationToken);
                response = new IpcResponse(awgStart is "starting" or "ready", "amnezia-start",
                    engine.Status, awgStart == "not-bundled" ? "AMNEZIA_NOT_BUNDLED" :
                    awgStart == "invalid" ? "AMNEZIA_CONFIG_INVALID" : null, awgStart);
                break;
            case "amnezia-status":
                response = new IpcResponse(true, "amnezia-status", engine.Status, null,
                    await externalLayers.AmneziaStatusAsync(cancellationToken));
                break;
            case "amnezia-stop":
                response = new IpcResponse(true, "amnezia-stop", engine.Status, null,
                    await externalLayers.StopAmneziaAsync(cancellationToken));
                break;
            case "native-connect":
                var nativeConnect = await externalLayers.NativeConnectAsync(request.LayerConfig, cancellationToken);
                response = new IpcResponse(nativeConnect == "connected", "native-connect",
                    engine.Status, nativeConnect == "invalid" ? "NATIVE_INVALID" : null, nativeConnect);
                break;
            case "native-status":
                response = new IpcResponse(true, "native-status", engine.Status, null,
                    await externalLayers.NativeStatusAsync(request.LayerConfig, cancellationToken));
                break;
            case "native-disconnect":
                var nativeDisc = await externalLayers.NativeDisconnectAsync(request.LayerConfig, cancellationToken);
                response = new IpcResponse(nativeDisc == "disconnected", "native-disconnect",
                    engine.Status, null, nativeDisc);
                break;

            case "vpnhood-provision":
                // Access key from the user's OWN VpnHood SERVER -> DPAPI
                // vault. Never logged/echoed; shape-checked like the UI.
                var vhKey = (request.LayerConfig ?? string.Empty).Trim();
                if (vhKey.Length is < 40 or > 4096 ||
                    !System.Text.RegularExpressions.Regex.IsMatch(vhKey, @"^(vh:)?[A-Za-z0-9+/=_\-.]+$"))
                {
                    response = new IpcResponse(false, "vpnhood-provision", engine.Status,
                        "VPNHOOD_KEY_INVALID", "invalid");
                    break;
                }
                try
                {
                    Engine.DpapiAccessKeyProvider.Provision(vhKey.AsSpan());
                    response = new IpcResponse(true, "vpnhood-provision", engine.Status, null, "provisioned");
                }
                catch (Exception)
                {
                    response = new IpcResponse(false, "vpnhood-provision", engine.Status,
                        "VPNHOOD_PROVISION_FAILED", "faulted");
                }
                break;
            case "vpnhood-status":
                response = new IpcResponse(true, "vpnhood-status", engine.Status, null,
                    engine.Status.Phase.ToString().ToLowerInvariant());
                break;

            case "proxy-start":
                // v0.5.5 proxy engines (shadowsocks/xray/hysteria). The URI
                // holds credentials: pass straight to the engine, never
                // log or reflect it. Ready = local SOCKS5 answers.
                var proxyStart = await externalLayers.StartProxyAsync(request.LayerConfig, cancellationToken);
                response = new IpcResponse(proxyStart is "starting" or "ready", "proxy-start",
                    engine.Status, proxyStart == "not-bundled" ? "PROXY_NOT_BUNDLED" :
                    proxyStart == "invalid" ? "PROXY_LINK_INVALID" : null, proxyStart);
                break;
            case "proxy-status":
                var proxyStatus = await externalLayers.ProxyStatusAsync(request.LayerConfig, cancellationToken);
                response = new IpcResponse(true, "proxy-status", engine.Status, null, proxyStatus);
                break;
            case "proxy-stop":
                response = new IpcResponse(true, "proxy-stop", engine.Status, null,
                    externalLayers.StopProxy(request.LayerConfig));
                break;

            case "system-proxy":
                // v0.5.7: layerConfig JSON {action:on|off|status,port,kind}.
                // Only local Wicked ports; original settings restored on off.
                var sp = "invalid";
                try {
                    using var doc = JsonDocument.Parse(request.LayerConfig ?? "{}");
                    var action = doc.RootElement.GetProperty("action").GetString();
                    sp = action switch {
                        "on" => SystemProxy.Enable(doc.RootElement.GetProperty("port").GetInt32(),
                            doc.RootElement.GetProperty("kind").GetString() ?? ""),
                        "off" => SystemProxy.Disable(),
                        "status" => SystemProxy.Status(),
                        _ => "invalid" };
                } catch { sp = "invalid"; }
                response = new IpcResponse(sp is "on" or "off" || sp.StartsWith("on:"),
                    "system-proxy", engine.Status, sp is "invalid" or "failed" ? "SYSTEM_PROXY_FAILED" : null, sp);
                break;
            case "split-apply":
                // v0.5.7 split-tunnel per-app: validate rules + consent.
                // WFP per-app enforcement is experimental/proof-gated like
                // the kill switch: without consent, refuse; with consent,
                // rules are validated and reported as staged, never claimed
                // enforced until Windows proof passes.
                var split = "invalid";
                try {
                    using var doc = JsonDocument.Parse(request.LayerConfig ?? "{}");
                    var consent = doc.RootElement.TryGetProperty("consent", out var c) && c.GetBoolean();
                    var rules = doc.RootElement.GetProperty("rules");
                    var count = 0; var valid = rules.ValueKind == JsonValueKind.Array && rules.GetArrayLength() <= 50;
                    if (valid) foreach (var r in rules.EnumerateArray()) {
                        var app = r.GetProperty("app").GetString() ?? "";
                        var mode = r.GetProperty("mode").GetString() ?? "";
                        if (!app.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ||
                            !app.Contains(":\\") || mode is not ("tunnel" or "bypass" or "block")) { valid = false; break; }
                        count++;
                    }
                    split = !valid ? "invalid" : !consent ? "consent-required" : $"staged:{count}";
                } catch { split = "invalid"; }
                response = new IpcResponse(split.StartsWith("staged"), "split-apply", engine.Status,
                    split == "invalid" ? "SPLIT_RULES_INVALID" : split == "consent-required" ? "CONSENT_REQUIRED" : null, split);
                break;
            case "simple-status":
                // Kind only — config/key never leaves the service.
                var savedKind = SimpleTunnelVault.SavedKind();
                response = new IpcResponse(true, "simple-status", engine.Status, null,
                    savedKind ?? "none");
                break;
            case "simple-save":
                // layerConfig JSON {kind,config}; config holds secrets:
                // straight into the DPAPI vault, never logged/echoed.
                try {
                    using var doc = JsonDocument.Parse(request.LayerConfig ?? "{}");
                    var kind = doc.RootElement.GetProperty("kind").GetString() ?? "";
                    var cfg = doc.RootElement.GetProperty("config").GetString() ?? "";
                    SimpleTunnelVault.Save(kind, cfg);
                    response = new IpcResponse(true, "simple-save", engine.Status, null, kind);
                } catch {
                    response = new IpcResponse(false, "simple-save", engine.Status, "SIMPLE_SAVE_FAILED");
                }
                break;
            case "simple-forget":
                try {
                    SimpleTunnelVault.Forget();
                    response = new IpcResponse(true, "simple-forget", engine.Status, null, "forgotten");
                } catch {
                    response = new IpcResponse(false, "simple-forget", engine.Status, "SIMPLE_FORGET_FAILED");
                }
                break;
            case "simple-connect":
                // Big CONNECT auto path: decrypt saved tunnel in-service
                // and dispatch to the real engine for its kind.
                var saved = SimpleTunnelVault.Load();
                if (saved is null)
                {
                    response = new IpcResponse(false, "simple-connect", engine.Status, "NO_SAVED_TUNNEL", "none");
                    break;
                }
                var killOptIn = false;
                try { if (!string.IsNullOrWhiteSpace(request.LayerConfig)) {
                    using var kd = JsonDocument.Parse(request.LayerConfig);
                    killOptIn = kd.RootElement.TryGetProperty("killSwitch", out var kv) && kv.GetBoolean(); } } catch { }
                try {
                    var (kind, cfg) = saved.Value;
                    string detail;
                    if (kind == "wireguard" || kind == "home-wireguard")
                    {
                        var conf = kind == "home-wireguard" ? ReadHomePeerConfig() : cfg;
                        await wireGuardEngine.ConnectWireGuardAsync(
                            new WireGuardConnectRequest("simple-tunnel", conf, killOptIn), cancellationToken);
                        detail = kind;
                    }
                    else if (kind == "openvpn") detail = externalLayers.StartOpenVpn(cfg);
                    else if (kind == "amnezia") detail = await externalLayers.StartAmneziaAsync(cfg, cancellationToken);
                    else if (kind.StartsWith("proxy:", StringComparison.Ordinal))
                        detail = await externalLayers.StartProxyAsync(
                            JsonSerializer.Serialize(new { kind = kind[6..], uri = cfg }), cancellationToken);
                    else if (kind == "tor") detail = externalLayers.StartTor();
                    else if (kind == "warp") detail = await externalLayers.WarpConnectAsync(cancellationToken);
                    else if (kind == "vpnhood")
                    {
                        if (!request.ConsentNoKillSwitch)
                        {
                            response = new IpcResponse(false, "simple-connect", engine.Status, "CONSENT_REQUIRED", kind);
                            break;
                        }
                        await engine.ConnectAsync(new ConnectRequest("vpnhood-own",
                            "vault:VpnHoodAccessKey", true), cancellationToken);
                        detail = kind;
                    }
                    else detail = "invalid";
                    // v0.6.1: never false-success. Poll non-engine kinds
                    // until ready/connected or a terminal state.
                    for (var i = 0; i < 30 && detail is "starting" or "connecting" or "unknown"; i++)
                    {
                        await Task.Delay(1000, cancellationToken);
                        detail = kind switch
                        {
                            "tor" => externalLayers.TorStatus(),
                            "openvpn" => externalLayers.OpenVpnStatus(),
                            "amnezia" => await externalLayers.AmneziaStatusAsync(cancellationToken),
                            "warp" => await externalLayers.WarpStatusAsync(cancellationToken),
                            _ when kind.StartsWith("proxy:", StringComparison.Ordinal) =>
                                await externalLayers.ProxyStatusAsync(kind[6..], cancellationToken),
                            _ => detail,
                        };
                    }
                    var ok = detail is "ready" or "connected" or "wireguard"
                        or "home-wireguard" or "vpnhood";
                    response = new IpcResponse(ok, "simple-connect",
                        kind.Contains("wireguard") ? wireGuardEngine.Status : engine.Status,
                        ok ? null : "SIMPLE_CONNECT_FAILED", detail);
                } catch (WireGuardHandshakeException) {
                    response = new IpcResponse(false, "simple-connect", wireGuardEngine.Status, "HANDSHAKE_TIMEOUT",
                        "Server did not answer (handshake timeout). Tunnel removed — retry.");
                } catch (Exception ex) {
                    response = new IpcResponse(false, "simple-connect", engine.Status, "SIMPLE_CONNECT_FAILED", SafeDetail(ex));
                }
                break;
            case "account-status":
                // Whether an account is vaulted — never the number itself.
                response = new IpcResponse(true, "account-status", engine.Status, null,
                    SimpleTunnelVault.LoadAccount() is null ? "none" : "saved");
                break;
            case "provision-connect":
                // v0.6.2: CONNECT auto-provisions from John's Wicked server.
                // LayerConfig JSON {accountNumber?, backendUrl?}: account is
                // vaulted DPAPI on first use; keypair is generated in-service;
                // only the public key leaves the PC. No manual config file.
                try {
                    string? account = null; string? backendUrl = null; var provisionKillOptIn = false;
                    var connOptions = ConnectionOptions.None;
                    if (!string.IsNullOrWhiteSpace(request.LayerConfig)) {
                        using var doc = JsonDocument.Parse(request.LayerConfig);
                        if (doc.RootElement.TryGetProperty("accountNumber", out var a))
                            account = a.GetString();
                        if (doc.RootElement.TryGetProperty("backendUrl", out var b))
                            backendUrl = b.GetString();
                        if (doc.RootElement.TryGetProperty("killSwitch", out var k))
                            provisionKillOptIn = k.GetBoolean();
                        bool Opt(string name) =>
                            doc.RootElement.TryGetProperty(name, out var v) &&
                            v.ValueKind == JsonValueKind.True;
                        connOptions = new ConnectionOptions(
                            Opt("tcpFallback"), Opt("adBlockDns"),
                            Opt("allowLan"), Opt("compatMtu"));
                    }
                    var digits = new string((account ?? "").Where(char.IsDigit).ToArray());
                    var suppliedAccount = digits.Length == 16;
                    if (!suppliedAccount) digits = SimpleTunnelVault.LoadAccount() ?? "";
                    if (digits.Length != 16)
                        throw new WickedProvisioner.ProvisionException("ACCOUNT_REQUIRED",
                            "No Wicked account on this PC yet — tap CONNECT and one is created automatically.");
                    var config = await WickedProvisioner.ProvisionConfigAsync(
                        digits, backendUrl, cancellationToken);
                    // v0.8.7 Advanced options (all OFF default): rewrite
                    // DNS/MTU/AllowedIPs/Endpoint in-service. TCP mode
                    // starts the wstunnel relay first; if it cannot start
                    // the exact error surfaces and nothing connects.
                    var originalConfig = config;
                    if (connOptions.TcpFallback && provisionKillOptIn)
                        throw new WickedProvisioner.ProvisionException("TCP_KILL_SWITCH_CONFLICT",
                            "TCP 443 mode and the kill switch cannot run together yet — turn one off in Advanced/Security, then retry.");
                    config = connOptions.Apply(config);
                    WireGuardConfig.ParseAndValidate(config);
                    if (connOptions.TcpFallback)
                    {
                        var host = new Uri(string.IsNullOrWhiteSpace(backendUrl)
                            ? WickedProvisioner.DefaultBackendUrl : backendUrl).Host;
                        var epMatch = System.Text.RegularExpressions.Regex.Match(originalConfig,
                            @"^Endpoint\s*=\s*[0-9.]+:(\d+)",
                            System.Text.RegularExpressions.RegexOptions.Multiline);
                        _tcpFallback.Start(host,
                            epMatch.Success ? int.Parse(epMatch.Groups[1].Value) : 51820);
                    }
                    else _tcpFallback.Stop();
                    try { await externalLayers.NativeDisconnectAsync("ikev2", cancellationToken); } catch { }
                    try { await externalLayers.NativeDisconnectAsync("sstp", cancellationToken); } catch { }
                    try { SystemProxy.Disable(); } catch { }
                    // v0.8.5: vault only after the backend accepted it —
                    // a bad supplied number must not replace the good one.
                    if (suppliedAccount) SimpleTunnelVault.SaveAccount(digits);
                    // Vault the ORIGINAL config; options apply per-connect
                    // so a later plain connect never dials the TCP relay.
                    SimpleTunnelVault.Save("wireguard", originalConfig);
                    // Peer applies on the server's 10s sync; one handshake
                    // retry covers that window instead of failing John.
                    try {
                        await wireGuardEngine.ConnectWireGuardAsync(
                            new WireGuardConnectRequest("wicked-server", config, provisionKillOptIn), cancellationToken);
                    } catch (WireGuardHandshakeException) {
                        await Task.Delay(12000, cancellationToken);
                        await wireGuardEngine.ConnectWireGuardAsync(
                            new WireGuardConnectRequest("wicked-server", config, provisionKillOptIn), cancellationToken);
                    }
                    response = new IpcResponse(true, "provision-connect",
                        wireGuardEngine.Status, null, "wireguard");
                } catch (WickedProvisioner.ProvisionException ex) {
                    response = new IpcResponse(false, "provision-connect",
                        wireGuardEngine.Status, ex.Code, ex.Message);
                } catch (WireGuardHandshakeException) {
                    _tcpFallback.Stop();
                    try { await externalLayers.NativeDisconnectAsync("ikev2", cancellationToken); } catch { }
                    try { await externalLayers.NativeDisconnectAsync("sstp", cancellationToken); } catch { }
                    try { SystemProxy.Disable(); } catch { }
                    response = new IpcResponse(false, "provision-connect",
                        wireGuardEngine.Status, "HANDSHAKE_TIMEOUT",
                        connOptions.TcpFallback
                            ? "TCP 443 mode: tunnel handshake timed out through the relay. Relay log: " + _tcpFallback.LogTail
                            : "Server did not answer (handshake timeout, UDP 51820). Disconnect any other VPN (e.g. Mullvad), check internet, then retry. If it persists, the server cloud firewall likely blocks UDP 51820 (IONOS default: TCP 22/80/443/8443/8447 only — add an inbound UDP 51820 rule in the panel). On a network that blocks UDP, turn on TCP 443 mode in Advanced (needs the v0.8.7 server update).");
                } catch (Exception ex) {
                    // v0.7.6: exact reason, sanitized — never generic.
                    response = new IpcResponse(false, "provision-connect",
                        wireGuardEngine.Status, "PROVISION_FAILED",
                        SafeDetail(ex));
                }
                break;
            case "simple-disconnect":
                // v0.6.1: stop non-engine kinds too (Tor/proxy/WARP/OpenVPN/
                // Amnezia) so CONNECT always has a real stop path.
                try {
                    // Stop EVERYTHING, WireGuard included — DISCONNECT must
                    // never leave a tunnel running behind a cleared UI.
                    // v0.8.5: always disconnect, even if this process
                    // restarted and phase says Disconnected — the tunnel
                    // service persists and must not run invisibly.
                    try { await wireGuardEngine.DisconnectAsync(cancellationToken); } catch { }
                    try { await engine.DisconnectAsync(cancellationToken); } catch { }
                    externalLayers.StopTor(); externalLayers.StopOpenVpn();
                    await externalLayers.StopAmneziaAsync(cancellationToken);
                    await externalLayers.WarpDisconnectAsync(cancellationToken);
                    foreach (var pk in new[] { "shadowsocks", "xray", "hysteria", "wstunnel", "chisel", "dnscrypt" })
                        externalLayers.StopProxy(pk);
                    _tcpFallback.Stop();
                    try { await externalLayers.NativeDisconnectAsync("ikev2", cancellationToken); } catch { }
                    try { await externalLayers.NativeDisconnectAsync("sstp", cancellationToken); } catch { }
                    try { SystemProxy.Disable(); } catch { }
                    response = new IpcResponse(true, "simple-disconnect", engine.Status, null, "stopped");
                } catch {
                    response = new IpcResponse(false, "simple-disconnect", engine.Status, "SIMPLE_DISCONNECT_FAILED");
                }
                break;
            case "home-peer-connect":
                // After the elevated home setup script: read the peer
                // config from its fixed ProgramData path in-service
                // (private key never crosses to the UI) and connect.
                try {
                    await wireGuardEngine.ConnectWireGuardAsync(
                        new WireGuardConnectRequest("home-peer", ReadHomePeerConfig(), false),
                        cancellationToken);
                    response = new IpcResponse(true, "home-peer-connect", wireGuardEngine.Status, null, "home-wireguard");
                } catch (WireGuardHandshakeException) {
                    response = new IpcResponse(false, "home-peer-connect", wireGuardEngine.Status, "HANDSHAKE_TIMEOUT");
                } catch (Exception) {
                    response = new IpcResponse(false, "home-peer-connect", wireGuardEngine.Status, "HOME_PEER_CONNECT_FAILED");
                }
                break;
            case "vpnhood-provision-file":
                // Elevated VpnHood home script writes the generated key to
                // a fixed admin-only file; service provisions it into the
                // DPAPI vault and deletes the file. Key never shown to UI.
                try {
                    var keyPath = Path.Combine(
                        Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),
                        "WickedVPN", "HomeServer", "vpnhood-access-key.txt");
                    var keyText = File.ReadAllText(keyPath).Trim();
                    var match = System.Text.RegularExpressions.Regex.Match(keyText, @"vh:[A-Za-z0-9+/=_\-.]+");
                    if (!match.Success) throw new InvalidDataException("No access key in file.");
                    Engine.DpapiAccessKeyProvider.Provision(match.Value.AsSpan());
                    File.Delete(keyPath);
                    response = new IpcResponse(true, "vpnhood-provision-file", engine.Status, null, "provisioned");
                } catch (Exception) {
                    response = new IpcResponse(false, "vpnhood-provision-file", engine.Status, "VPNHOOD_PROVISION_FAILED");
                }
                break;
            case "kill-switch-status":
                var ksStatus = await wireGuardEngine.KillSwitchStatusAsync(cancellationToken);
                response = new IpcResponse(true, "kill-switch-status", wireGuardEngine.Status, null,
                    $"{ksStatus.State}:{ksStatus.FilterCount}");
                break;
            case "kill-switch-remove":
                try {
                    var ksRemoved = await wireGuardEngine.RemoveKillSwitchAsync(cancellationToken);
                    response = new IpcResponse(ksRemoved.State == KillSwitchState.NotInstalled,
                        "kill-switch-remove", wireGuardEngine.Status,
                        ksRemoved.State == KillSwitchState.NotInstalled ? null : "KILLSWITCH_REMOVE_UNVERIFIED",
                        $"{ksRemoved.State}:{ksRemoved.FilterCount}");
                } catch (Exception) {
                    response = new IpcResponse(false, "kill-switch-remove", wireGuardEngine.Status, "KILLSWITCH_REMOVE_FAILED");
                }
                break;
            default:
                // Never reflect attacker-controlled command text into the response.
                response = new IpcResponse(false, "unknown", engine.Status, "UNKNOWN_COMMAND");
                break;
        }

        var bytes = JsonSerializer.SerializeToUtf8Bytes(response, JsonOptions);
        if (bytes.Length > MaxMessageBytes)
            throw new InvalidDataException("IPC response exceeds the maximum supported size.");

        var responseHeader = new byte[sizeof(int)];
        BinaryPrimitives.WriteInt32LittleEndian(responseHeader, bytes.Length);
        await pipe.WriteAsync(responseHeader, cancellationToken);
        await pipe.WriteAsync(bytes, cancellationToken);
        await pipe.FlushAsync(cancellationToken);
    }

    // Exact failure reason for the UI, sanitized: strip anything that
    // looks like a key, account number, or config line. Never generic.
    private static string SafeDetail(Exception ex)
    {
        var msg = ex.Message ?? ex.GetType().Name;
        msg = System.Text.RegularExpressions.Regex.Replace(msg, "[A-Za-z0-9+/]{40,}={0,2}", "[redacted]");
        msg = System.Text.RegularExpressions.Regex.Replace(msg, @"\d[\d ]{11,}\d", "[redacted]");
        if (msg.Length > 4000) msg = msg[..4000]; // v0.8.5: 240 cut off the WireGuard log tail — the exact reason John needs
        return string.IsNullOrWhiteSpace(msg) ? ex.GetType().Name : msg;
    }
}
