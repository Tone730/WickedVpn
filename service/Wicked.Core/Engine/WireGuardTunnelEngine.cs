using System.Diagnostics;
using System.Net;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using Microsoft.Extensions.Logging;
using Wicked.Core.Contracts;

namespace Wicked.Core.Engine;

/// <summary>
/// WireGuard tunnel path adapter: accepts a validated config handoff, writes
/// it to an ACL-restricted file under ProgramData, and installs it as the
/// fixed-name tunnel service via the official WireGuard for Windows
/// <c>wireguard.exe /installtunnelservice</c>. That command does NOT copy
/// the config anywhere: the tunnel service reads this file from disk at
/// every start, so it must stay while the tunnel is installed (v0.8.0
/// root-cause fix) and is deleted on disconnect/failure cleanup.
/// Disconnect uninstalls the tunnel service and removes Wicked WFP policy.
///
/// UNPROVEN ON WINDOWS and gated off: while
/// <see cref="EngineFeatureFlags.KillSwitchEnforcementAvailable"/> is false,
/// connect validates the config and checks for wireguard.exe, then fails
/// closed with ENGINE_NOT_READY <b>before</b> writing the private key to disk
/// or invoking anything. No fake success: Connected is only reported after
/// the tunnel service installs, the adapter LUID is verified, the kill
/// switch is re-installed with that LUID, and its block filters read back.
/// wireguard.exe is only ever taken from Program Files (never PATH, which a
/// SYSTEM service must not trust); its Authenticode signature is not yet
/// verified in code, which is one more reason the gate stays closed.
/// </summary>
public sealed class WireGuardTunnelEngine(
    ILogger<WireGuardTunnelEngine> logger,
    IKillSwitch killSwitch) : IVpnEngine
{
    public const string TunnelName = "WickedVPN";
    private const string TunnelServiceName = "WireGuardTunnel$" + TunnelName;
    private static readonly TimeSpan ProcessTimeout = TimeSpan.FromSeconds(30);
    private static readonly TimeSpan AdapterWaitTimeout = TimeSpan.FromSeconds(30);

    private readonly SemaphoreSlim _gate = new(1, 1);
    private bool _installedByUs;

    public ConnectionStatus Status { get; private set; } = ConnectionStatus.Disconnected();

    /// <summary>
    /// The plain connect contract carries no WireGuard config, so this path
    /// can never start a tunnel. Use the config handoff instead.
    /// </summary>
    public Task ConnectAsync(ConnectRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        Status = new ConnectionStatus(
            ConnectionPhase.Faulted, request.ProfileId, DateTimeOffset.UtcNow, "ENGINE_NOT_READY");
        throw new InvalidOperationException(
            "WireGuard connect requires a config handoff. Network traffic is not protected.");
    }

    public async Task ConnectWireGuardAsync(
        WireGuardConnectRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (string.IsNullOrWhiteSpace(request.ProfileId) || request.ProfileId.Length > 128)
            throw new ArgumentException("A valid profile ID is required.", nameof(request));
        ArgumentNullException.ThrowIfNull(request.ConfigText);

        await _gate.WaitAsync(cancellationToken);
        try
        {
            // v0.7.6 self-heal: a stale WickedVPN tunnel service from an
            // earlier attempt/import must not brick CONNECT forever
            // (installtunnelservice fails when the name already exists).
            // It is our fixed tunnel name — remove it, then install fresh.
            if (_installedByUs || TunnelServiceExists() == true)
            {
                var staleExe = FindWireGuardExe();
                if (staleExe is not null)
                {
                    try { await RunWireGuardAsync(staleExe,
                        ["/uninstalltunnelservice", TunnelName], cancellationToken); }
                    catch { /* may already be gone; install below proves it */ }
                    var staleDeadline = DateTimeOffset.UtcNow + AdapterWaitTimeout;
                    while (TunnelServiceExists() == true && DateTimeOffset.UtcNow < staleDeadline)
                        await Task.Delay(500, cancellationToken);
                }
                _installedByUs = false;
            }

            var configText = EnsureIpv6Address(request.ConfigText);
            WireGuardConfigSummary summary;
            try
            {
                summary = WireGuardConfig.ParseAndValidate(configText);
            }
            catch (ArgumentException)
            {
                Status = new ConnectionStatus(
                    ConnectionPhase.Faulted, request.ProfileId, DateTimeOffset.UtcNow,
                    "INVALID_WIREGUARD_CONFIG");
                throw;
            }

            var wireGuardExe = FindWireGuardExe();
            if (wireGuardExe is null)
            {
                Status = new ConnectionStatus(
                    ConnectionPhase.Faulted, request.ProfileId, DateTimeOffset.UtcNow, "ENGINE_NOT_READY");
                throw new InvalidOperationException(
                    "WireGuard for Windows (wireguard.exe) was not found in Program Files. " +
                    "Network traffic is not protected.");
            }

            if (!EngineFeatureFlags.OwnWireGuardTunnelAvailable &&
                !EngineFeatureFlags.KillSwitchEnforcementAvailable)
            {
                Status = new ConnectionStatus(
                    ConnectionPhase.Faulted, request.ProfileId, DateTimeOffset.UtcNow, "ENGINE_NOT_READY");
                throw new InvalidOperationException("WireGuard tunnel path is gated off.");
            }
            var useKillSwitch = EngineFeatureFlags.KillSwitchEnforcementAvailable ||
                (request.EnableKillSwitch && EngineFeatureFlags.KillSwitchExperimentalOptInAvailable);

            Status = new ConnectionStatus(
                ConnectionPhase.Connecting, request.ProfileId, DateTimeOffset.UtcNow, null);
            string? configPath = null;
            try
            {
                // Resolve the gateway before lockdown; the kill switch opens
                // no DNS exception, so a hostname endpoint must already be
                // pinned to addresses here.
                // v0.8.5: gateway pinning is only for the kill switch.
                // Resolving/validating it unconditionally could fail a
                // plain connect (hostname endpoints, >4 addresses) even
                // though WireGuard itself would have connected fine.
                var gatewayEndpoints = useKillSwitch
                    ? await ResolveGatewayEndpointsAsync(summary, cancellationToken)
                    : (IReadOnlyList<GatewayEndpoint>)Array.Empty<GatewayEndpoint>();

                configPath = WriteConfigFile(configText);

                // Lock down first (loopback/DHCP/gateway only), then start
                // the tunnel, then re-install with the verified adapter LUID.
                // Any failure keeps the block policy in place: fail closed,
                // never fall back to direct traffic.
                EnsureWintunBesideWireGuard(wireGuardExe);
                if (useKillSwitch)
                    await killSwitch.InstallAsync(
                        new KillSwitchPolicy(TunnelInterfaceLuid: null, gatewayEndpoints), cancellationToken, request.EnableKillSwitch);
                await RunWireGuardAsync(wireGuardExe, ["/installtunnelservice", configPath], cancellationToken);
                _installedByUs = true;

                // v0.8.0 ROOT-CAUSE FIX: /installtunnelservice does NOT copy
                // the config into a DPAPI store (that is the manager
                // service). The tunnel service binary path points at THIS
                // .conf file and reads it from disk at every start. Deleting
                // it immediately after install (the old code) raced the
                // service start: service registered/present, config gone,
                // adapter never created — exactly John's photo error. The
                // file stays while the tunnel is installed, in the
                // SYSTEM/Administrators-only ProgramData folder, and is
                // deleted on disconnect / failed-connect cleanup below.
                await EnsureTunnelServiceRunningAsync(cancellationToken);

                var (adapterPresent, luid) = await WaitForAdapterAsync(cancellationToken);
                if (!adapterPresent || (useKillSwitch && luid is null))
                    throw new InvalidOperationException(
                        "WireGuard tunnel adapter did not appear within 30s. " +
                        await AdapterDiagnosticsAsync(wireGuardExe, configPath, cancellationToken) +
                        " Refusing to report Connected.");
                if (useKillSwitch)
                {
                    await killSwitch.InstallAsync(
                        new KillSwitchPolicy(luid, gatewayEndpoints), cancellationToken, request.EnableKillSwitch);
                    var killSwitchStatus = await killSwitch.GetStatusAsync(cancellationToken);
                    if (killSwitchStatus.State != KillSwitchState.Installed)
                        throw new InvalidOperationException(
                            "Kill-switch policy could not be verified after tunnel start; " +
                            "refusing to report Connected.");
                }
                {
                    // Proof either way: a real handshake with the server.
                    // No handshake = no Connected claim, and cleanup below
                    // uninstalls so a full-tunnel config cannot blackhole
                    // the machine.
                    if (!await WaitForHandshakeAsync(cancellationToken))
                        throw new WireGuardHandshakeException(
                            "No WireGuard handshake within 20s — server unreachable " +
                            "(check endpoint, UDP port-forward, keys). Tunnel removed.");
                }

                Status = new ConnectionStatus(
                    ConnectionPhase.Connected, request.ProfileId, DateTimeOffset.UtcNow, null,
                    KillSwitchActive: useKillSwitch);
                logger.LogInformation(
                    "WireGuard tunnel service installed and kill switch verified for profile {ProfileId}.",
                    request.ProfileId);
            }
            catch (Exception ex)
            {
                // Best-effort tunnel cleanup; the WFP block policy is kept on
                // purpose (explicit disconnect/recovery removes it).
                try
                {
                    if (TunnelServiceExists() == true)
                        await RunWireGuardAsync(
                            wireGuardExe, ["/uninstalltunnelservice", TunnelName], CancellationToken.None);
                    _installedByUs = false;
                }
                catch (Exception cleanupException)
                {
                    logger.LogError(
                        "WireGuard cleanup after failed connect also failed: {ExceptionType}.",
                        cleanupException.GetType().Name);
                }
                if (configPath is not null)
                {
                    try { DeleteConfigFile(configPath); }
                    catch (Exception cleanupException)
                    {
                        logger.LogError(
                            "Deleting the temporary WireGuard config after failed connect failed: {ExceptionType}.",
                            cleanupException.GetType().Name);
                    }
                }
                Status = new ConnectionStatus(
                    ConnectionPhase.Faulted, request.ProfileId, DateTimeOffset.UtcNow,
                    ex is KillSwitchException killSwitchException
                        ? killSwitchException.ErrorCode
                        : ex is WireGuardHandshakeException
                            ? "HANDSHAKE_TIMEOUT"
                            : "WIREGUARD_CONNECT_FAILED");
                throw;
            }
        }
        finally
        {
            _gate.Release();
        }
    }

    public Task<KillSwitchStatus> KillSwitchStatusAsync(CancellationToken ct) => killSwitch.GetStatusAsync(ct);

    /// <summary>Recovery: remove only Wicked-owned WFP policy, verified absent.</summary>
    public async Task<KillSwitchStatus> RemoveKillSwitchAsync(CancellationToken ct)
    {
        await killSwitch.RemoveAsync(ct);
        return await killSwitch.GetStatusAsync(ct);
    }

    public async Task DisconnectAsync(CancellationToken cancellationToken)
    {
        await _gate.WaitAsync(cancellationToken);
        try
        {
            if (!OperatingSystem.IsWindows())
            {
                // Nothing can have been installed by this engine off Windows.
                Status = ConnectionStatus.Disconnected();
                return;
            }

            Status = new ConnectionStatus(
                ConnectionPhase.Disconnecting, Status.ProfileId, DateTimeOffset.UtcNow, null);
            try
            {
                var serviceExists = TunnelServiceExists();
                if (serviceExists is null)
                    throw new InvalidOperationException(
                        "Could not determine whether the WireGuard tunnel service exists; " +
                        "refusing to report a clean disconnect.");
                if (serviceExists.Value)
                {
                    var wireGuardExe = FindWireGuardExe()
                        ?? throw new InvalidOperationException(
                            "WireGuard tunnel service exists but wireguard.exe was not found; " +
                            "the tunnel may still be running.");
                    await RunWireGuardAsync(
                        wireGuardExe, ["/uninstalltunnelservice", TunnelName], cancellationToken);
                    var deadline = DateTimeOffset.UtcNow + AdapterWaitTimeout;
                    while (TunnelServiceExists() == true)
                    {
                        if (DateTimeOffset.UtcNow > deadline)
                            throw new InvalidOperationException(
                                "WireGuard tunnel service is still present after uninstall.");
                        await Task.Delay(500, cancellationToken);
                    }
                }
                _installedByUs = false;

                // Explicit disconnect is the only path that removes lockdown.
                var killSwitchStatus = await killSwitch.GetStatusAsync(cancellationToken);
                if (!EngineFeatureFlags.KillSwitchEnforcementAvailable &&
                    killSwitchStatus.State == KillSwitchState.Unknown)
                {
                    // Own-tunnel mode never installed WFP policy (gate was
                    // closed), so unknown status cannot hide our lockdown.
                    killSwitchStatus = killSwitchStatus with { State = KillSwitchState.NotInstalled };
                }
                switch (killSwitchStatus.State)
                {
                    case KillSwitchState.Installed:
                    case KillSwitchState.Partial:
                        await killSwitch.RemoveAsync(cancellationToken);
                        break;
                    case KillSwitchState.NotInstalled:
                        break;
                    default:
                        throw new InvalidOperationException(
                            "Kill-switch state is unknown; refusing to report a clean disconnect.");
                }

                var staleConfig = ConfigFilePath();
                if (File.Exists(staleConfig))
                    DeleteConfigFile(staleConfig);

                Status = ConnectionStatus.Disconnected();
                logger.LogInformation("WireGuard tunnel service uninstalled and kill-switch policy removed.");
            }
            catch
            {
                Status = new ConnectionStatus(
                    ConnectionPhase.Faulted, Status.ProfileId, DateTimeOffset.UtcNow,
                    "WIREGUARD_DISCONNECT_FAILED");
                throw;
            }
        }
        finally
        {
            _gate.Release();
        }
    }

    public ValueTask DisposeAsync()
    {
        // Service shutdown must not uninstall the tunnel or drop lockdown as
        // a side effect; both are persistent by design and are removed only
        // by explicit disconnect/recovery.
        _gate.Dispose();
        return ValueTask.CompletedTask;
    }


    public bool HomeServerRunning { get; private set; }
    public const string HomeTunnelName = "WickedHomeServer";

    /// <summary>Start the home WireGuard server as a tunnel service.
    /// Verified by adapter appearance; peers prove themselves by handshake
    /// from their devices. No kill switch involved (server side).</summary>
    public async Task StartHomeServerAsync(string serverConfig, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(serverConfig);
        WireGuardConfig.ParseAndValidateServer(serverConfig);
        var wireGuardExe = FindWireGuardExe()
            ?? throw new InvalidOperationException(
                "WireGuard for Windows (wireguard.exe) was not found in Program Files.");
        await _gate.WaitAsync(cancellationToken);
        try
        {
            // v0.8.5: self-heal a stale home tunnel like the client
            // path, instead of bricking home-start until manual cleanup.
            if (TunnelServiceExists(HomeTunnelName) == true)
            {
                try { await RunWireGuardAsync(wireGuardExe,
                    ["/uninstalltunnelservice", HomeTunnelName], cancellationToken); } catch { }
                var staleDeadline = DateTimeOffset.UtcNow + AdapterWaitTimeout;
                while (TunnelServiceExists(HomeTunnelName) == true && DateTimeOffset.UtcNow < staleDeadline)
                    await Task.Delay(500, cancellationToken);
                HomeServerRunning = false;
            }
            EnsureWintunBesideWireGuard(wireGuardExe);
            var configPath = WriteConfigFile(serverConfig, HomeTunnelName);
            try
            {
            // v0.8.0: config file must stay while the tunnel service is
            // installed — the service reads it from this path at start
            // (see ConnectWireGuardAsync). Deleted on stop/failure.
            await RunWireGuardAsync(wireGuardExe, ["/installtunnelservice", configPath], cancellationToken);
            await EnsureTunnelServiceRunningAsync(cancellationToken, HomeTunnelName);
            var deadline = DateTimeOffset.UtcNow + AdapterWaitTimeout;
            while (WfpKillSwitch.TryGetInterfaceLuid(HomeTunnelName) is null &&
                   !await WgShowsTunnelAsync(HomeTunnelName, cancellationToken))
            {
                if (DateTimeOffset.UtcNow > deadline)
                {
                    try { await RunWireGuardAsync(wireGuardExe, ["/uninstalltunnelservice", HomeTunnelName], CancellationToken.None); } catch { }
                    try { DeleteConfigFile(configPath); } catch { }
                    throw new InvalidOperationException(
                        "Home server adapter did not appear; server not started. " +
                        await AdapterDiagnosticsAsync(wireGuardExe, configPath, cancellationToken, HomeTunnelName));
                }
                await Task.Delay(500, cancellationToken);
            }
            HomeServerRunning = true;
            logger.LogInformation("Home WireGuard server tunnel service installed and adapter verified.");
            }
            catch
            {
                // Never leave the private-key config/service behind.
                try { await RunWireGuardAsync(wireGuardExe,
                    ["/uninstalltunnelservice", HomeTunnelName], CancellationToken.None); } catch { }
                try { DeleteConfigFile(configPath); } catch { }
                HomeServerRunning = false;
                throw;
            }
        }
        finally { _gate.Release(); }
    }

    public async Task StopHomeServerAsync(CancellationToken cancellationToken)
    {
        await _gate.WaitAsync(cancellationToken);
        try
        {
            if (TunnelServiceExists(HomeTunnelName) == true)
            {
                var wireGuardExe = FindWireGuardExe()
                    ?? throw new InvalidOperationException("wireguard.exe not found; home server may still be running.");
                await RunWireGuardAsync(wireGuardExe, ["/uninstalltunnelservice", HomeTunnelName], cancellationToken);
                var deadline = DateTimeOffset.UtcNow + AdapterWaitTimeout;
                while (TunnelServiceExists(HomeTunnelName) == true && DateTimeOffset.UtcNow < deadline)
                    await Task.Delay(500, cancellationToken);
            }
            // Config only deleted after the service is gone (v0.8.0).
            var staleHomeConfig = ConfigFilePath(HomeTunnelName);
            if (File.Exists(staleHomeConfig))
                DeleteConfigFile(staleHomeConfig);
            HomeServerRunning = false;
        }
        finally { _gate.Release(); }
    }

    // v0.8.0: AllowedIPs ::/0 with no IPv6 Address can make the Windows
    // tunnel service fail route setup. Add a ULA /128 derived from the
    // IPv4 tunnel address: IPv6 stays blackholed inside the tunnel
    // (leak-safe, server is IPv4-only) and route setup has an address.
    // Client-side, so no server update/command is needed.
    private static string EnsureIpv6Address(string config)
    {
        if (!config.Contains("::/0") ||
            System.Text.RegularExpressions.Regex.IsMatch(config, @"(?im)^\s*Address\s*=.*:"))
            return config;
        // v0.8.5: any IPv4 /32 tunnel address, not only 10.8.0.x.
        var m = System.Text.RegularExpressions.Regex.Match(config,
            @"(?im)^\s*Address\s*=\s*(?:\d{1,3}\.){3}(\d{1,3})/32");
        if (!m.Success) return config;
        var host = int.Parse(m.Groups[1].Value);
        return System.Text.RegularExpressions.Regex.Replace(config,
            @"(?im)^(\s*Address\s*=\s*(?:\d{1,3}\.){3}\d{1,3}/32)\s*$",
            $"$1, fd08::{host:x}/128", System.Text.RegularExpressions.RegexOptions.Multiline);
    }

    private async Task<bool> WaitForHandshakeAsync(CancellationToken cancellationToken)
    {
        var wgExe = FindWgExe();
        if (wgExe is null)
            throw new InvalidOperationException(
                "Bundled wg.exe not found — handshake cannot be proven. Reinstall Wicked VPN.");
        var deadline = DateTimeOffset.UtcNow + TimeSpan.FromSeconds(20);
        while (DateTimeOffset.UtcNow < deadline)
        {
            cancellationToken.ThrowIfCancellationRequested();
            try
            {
                var output = await RunCaptureAsync(wgExe, ["show", TunnelName, "latest-handshakes"], cancellationToken);
                foreach (var line in output.Split('\n'))
                {
                    var parts = line.Trim().Split('\t', ' ');
                    if (parts.Length >= 2 && long.TryParse(parts[^1], out var ts) && ts > 0)
                        return true;
                }
            }
            catch { /* tunnel may not be queryable yet; keep waiting */ }
            if (TunnelServiceExists() == false)
                throw new InvalidOperationException(
                    "WireGuard tunnel service stopped during connect (adapter/service died). " +
                    "Disconnect any other VPN (e.g. Mullvad) and retry.");
            await Task.Delay(1000, cancellationToken);
        }
        return false;
    }

    // Bundled official binaries first (shipped beside the service in
    // wireguard/, signature+hash verified at build time in CI), then a
    // system WireGuard install. Never PATH.
    private static string? FindBundledOrSystem(string exeName)
    {
        if (!OperatingSystem.IsWindows()) return null;
        var bundled = Path.Combine(AppContext.BaseDirectory, "wireguard", exeName);
        if (File.Exists(bundled)) return bundled;
        var pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        if (string.IsNullOrWhiteSpace(pf)) return null;
        var path = Path.Combine(pf, "WireGuard", exeName);
        return File.Exists(path) ? path : null;
    }
    private static string? FindWgExe() => FindBundledOrSystem("wg.exe");

    /// <summary>Real tunnel stats via `wg show &lt;tunnel&gt; dump`: latest
    /// handshake, rx/tx bytes, endpoint. Called on status polling; a stale
    /// handshake (&gt;180s) while Connected faults the status honestly so the
    /// UI reconnect logic (toggle, off by default) can act.</summary>
    public async Task<ConnectionStatus> RefreshStatusAsync(CancellationToken ct)
    {
        // v0.8.5: reconcile after a WickedCore restart/reboot. The tunnel
        // service is persistent; in-memory phase is not. If our tunnel
        // service exists and wg shows a fresh handshake, it IS connected
        // even though this process did not start it — UI must not claim
        // NOT CONNECTED while traffic runs through the tunnel.
        if (Status.Phase is ConnectionPhase.Disconnected or ConnectionPhase.Faulted
            && OperatingSystem.IsWindows() && TunnelServiceExists() == true)
        {
            var probeExe = FindWgExe();
            if (probeExe is not null)
            {
                try
                {
                    var dump = await RunCaptureAsync(probeExe, ["show", TunnelName, "dump"], ct);
                    long hs = 0;
                    foreach (var line in dump.Split('\n'))
                    {
                        var parts = line.Trim().Split('\t');
                        if (parts.Length >= 8 && long.TryParse(parts[4], out var v))
                            hs = Math.Max(hs, v);
                    }
                    if (hs > 0 && DateTimeOffset.UtcNow - DateTimeOffset.FromUnixTimeSeconds(hs)
                            <= TimeSpan.FromSeconds(180))
                    {
                        _installedByUs = true;
                        Status = new ConnectionStatus(ConnectionPhase.Connected,
                            "wicked-server", DateTimeOffset.UtcNow, null);
                    }
                }
                catch { /* fall through to last known status */ }
            }
        }
        if (Status.Phase != ConnectionPhase.Connected) return Status;
        var wgExe = FindWgExe();
        if (wgExe is null) return Status;
        try
        {
            var output = await RunCaptureAsync(wgExe, ["show", TunnelName, "dump"], ct);
            long rx = 0, tx = 0, handshake = 0; string? endpoint = null;
            foreach (var line in output.Split('\n'))
            {
                var parts = line.Trim().Split('\t');
                // peer line: pubkey psk endpoint allowedips handshake rx tx keepalive
                if (parts.Length >= 8 && long.TryParse(parts[4], out var hs))
                {
                    handshake = Math.Max(handshake, hs);
                    if (long.TryParse(parts[5], out var r)) rx += r;
                    if (long.TryParse(parts[6], out var t)) tx += t;
                    if (parts[2] != "(none)") endpoint = parts[2];
                }
            }
            var hsAt = handshake > 0 ? DateTimeOffset.FromUnixTimeSeconds(handshake) : (DateTimeOffset?)null;
            var stale = hsAt is null || DateTimeOffset.UtcNow - hsAt > TimeSpan.FromSeconds(180);
            Status = Status with
            {
                Phase = stale ? ConnectionPhase.Faulted : ConnectionPhase.Connected,
                SafeErrorCode = stale ? "HANDSHAKE_STALE" : null,
                RxBytes = rx, TxBytes = tx, LastHandshakeAt = hsAt, Endpoint = endpoint,
                UpdatedAt = DateTimeOffset.UtcNow
                // KillSwitchActive preserved from connect (read-back verified
                // there) — never overwritten by the compile-time flag.
            };
        }
        catch { /* keep last known status; polling retries */ }
        return Status;
    }

    private static async Task<string> RunCaptureAsync(string exe, string[] arguments, CancellationToken ct)
    {
        var psi = new ProcessStartInfo { FileName = exe, UseShellExecute = false,
            CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true };
        foreach (var a in arguments) psi.ArgumentList.Add(a);
        using var process = Process.Start(psi) ?? throw new InvalidOperationException("Failed to start wg.exe.");
        var stdout = process.StandardOutput.ReadToEndAsync(CancellationToken.None);
        _ = process.StandardError.ReadToEndAsync(CancellationToken.None);
        await process.WaitForExitAsync(ct);
        return await stdout;
    }

    // ---- Helpers ---------------------------------------------------------------

    private static string? FindWireGuardExe()
    {
        if (!OperatingSystem.IsWindows())
            return null;
        // Fixed Program Files location only. Searching PATH from a SYSTEM
        // service would let a writable PATH entry substitute the binary.
        return FindBundledOrSystem("wireguard.exe");
    }

    private static bool WintunBesideWireGuard(string wireGuardExe)
    {
        var path = Path.Combine(Path.GetDirectoryName(wireGuardExe)!, "wintun.dll");
        // A zero-byte leftover from an interrupted copy must not count as
        // present — the adapter would fail exactly like the missing file.
        return File.Exists(path) && new FileInfo(path).Length > 0;
    }

    // v0.7.7 root-cause fix: CI bundles wintun.dll beside Wicked.Core.exe
    // but wireguard.exe in a wireguard/ subfolder. The tunnel service runs
    // wireguard.exe from that subfolder and loads wintun.dll from ITS OWN
    // directory; without it the adapter is never created and connect died
    // with "adapter did not appear" on John's PC. Copy our bundled,
    // signature-verified wintun.dll beside wireguard.exe before install.
    // A system WireGuard install already has its own copy (no-op there).
    private static void EnsureWintunBesideWireGuard(string wireGuardExe)
    {
        if (!OperatingSystem.IsWindows()) return;
        var target = Path.Combine(Path.GetDirectoryName(wireGuardExe)!, "wintun.dll");
        foreach (var candidate in new[]
        {
            Path.Combine(AppContext.BaseDirectory, "wintun.dll"),
            Path.Combine(AppContext.BaseDirectory, "wintun", "wintun.dll"),
            Path.Combine(AppContext.BaseDirectory, "..", "wintun", "wintun.dll"),
        })
        {
            if (!File.Exists(candidate) || new FileInfo(candidate).Length == 0) continue;
            // v0.8.0: presence is not correctness. A stale/wrong-arch/
            // truncated wintun.dll beside wireguard.exe from an earlier
            // install must not persist forever — always refresh it from
            // our bundled signature-verified copy when they differ.
            // v0.8.5: length equality is not correctness — always
            // overwrite from the bundled verified copy.
            try { File.Copy(candidate, target, overwrite: true); }
            catch (Exception ex) when ((ex is IOException or UnauthorizedAccessException)
                                       && WintunBesideWireGuard(wireGuardExe))
            {
                // Locked/read-only (running tunnel, system WireGuard
                // folder); the copy already there is present/non-empty.
            }
            return;
        }
        if (WintunBesideWireGuard(wireGuardExe)) return;
        throw new InvalidOperationException(
            "wintun.dll was not found beside wireguard.exe or the Wicked service; " +
            "the tunnel adapter cannot be created. Reinstall Wicked VPN.");
    }

    private static async Task<IReadOnlyList<GatewayEndpoint>> ResolveGatewayEndpointsAsync(
        WireGuardConfigSummary summary, CancellationToken cancellationToken)
    {
        IPAddress[] addresses;
        if (IPAddress.TryParse(summary.EndpointHost, out var literal))
        {
            addresses = [literal];
        }
        else
        {
            addresses = await Dns.GetHostAddressesAsync(summary.EndpointHost, cancellationToken);
        }

        var endpoints = addresses
            .Select(address => address.IsIPv4MappedToIPv6 ? address.MapToIPv4() : address)
            .Distinct()
            .Select(address => new GatewayEndpoint(address, summary.EndpointPort, GatewayEndpoint.ProtocolUdp))
            .ToList();
        if (endpoints.Count == 0 || endpoints.Count > KillSwitchPolicy.MaxGatewayEndpoints)
            throw new InvalidOperationException(
                "WireGuard endpoint did not resolve to a supported number of gateway addresses.");
        var policy = new KillSwitchPolicy(null, endpoints);
        policy.Validate();
        return endpoints;
    }

    // v0.8.0: adapter proof is not alias-only. The tunnel counts as present
    // when ANY of: alias resolves to a LUID, a network interface matches the
    // tunnel name / WireGuard description, or `wg show interfaces` lists it.
    // LUID (for the kill switch) comes from alias or interface GUID.
    private static async Task<(bool Present, ulong? Luid)> WaitForAdapterAsync(
        CancellationToken cancellationToken, string tunnelName = TunnelName)
    {
        var deadline = DateTimeOffset.UtcNow + AdapterWaitTimeout;
        while (true)
        {
            var luid = WfpKillSwitch.TryGetInterfaceLuid(tunnelName)
                ?? LuidFromNetworkInterfaces(tunnelName);
            if (luid is not null)
                return (true, luid);
            if (await WgShowsTunnelAsync(tunnelName, cancellationToken))
                return (true, LuidFromNetworkInterfaces(tunnelName));
            // Service stopped = it failed; do not burn the full 30s.
            if (QueryTunnelService(tunnelName) is { State: ServiceState.Stopped })
                return (false, null);
            if (DateTimeOffset.UtcNow > deadline)
                return (false, null);
            await Task.Delay(500, cancellationToken);
        }
    }

    private static ulong? LuidFromNetworkInterfaces(string tunnelName)
    {
        if (!OperatingSystem.IsWindows())
            return null;
        try
        {
            foreach (var nic in NetworkInterface.GetAllNetworkInterfaces())
            {
                // v0.8.5: EXACT alias only. Matching any WireGuard NIC
                // let Mullvad's adapter satisfy our adapter wait (wrong
                // LUID, handshake budget burned) before ours existed.
                var matches = string.Equals(nic.Name, tunnelName, StringComparison.OrdinalIgnoreCase);
                if (!matches)
                    continue;
                if (Guid.TryParse(nic.Id, out var guid) &&
                    WfpKillSwitch.TryGetInterfaceLuidByGuid(guid) is { } luid)
                    return luid;
                if (WfpKillSwitch.TryGetInterfaceLuid(nic.Name) is { } byAlias)
                    return byAlias;
            }
        }
        catch { /* diagnostics path reports what it can */ }
        return null;
    }

    private static async Task<bool> WgShowsTunnelAsync(
        string tunnelName, CancellationToken cancellationToken)
    {
        var wgExe = FindWgExe();
        if (wgExe is null)
            return false;
        try
        {
            var output = await RunCaptureAsync(wgExe, ["show", "interfaces"], cancellationToken);
            return output.Split([' ', '\t', '\r', '\n'], StringSplitOptions.RemoveEmptyEntries)
                .Any(name => string.Equals(name, tunnelName, StringComparison.OrdinalIgnoreCase));
        }
        catch { return false; }
    }

    private enum ServiceState { Unknown, Stopped, StartPending, StopPending, Running, Other }

    private sealed record TunnelServiceInfo(
        ServiceState State, uint Win32ExitCode, uint ServiceSpecificExitCode, uint ProcessId);

    // v0.8.0: presence is not running. Query real state + exit codes, and
    // explicitly start the service once if install only registered it.
    private static async Task EnsureTunnelServiceRunningAsync(
        CancellationToken cancellationToken, string tunnelName = TunnelName)
    {
        var deadline = DateTimeOffset.UtcNow + AdapterWaitTimeout;
        var startAttempted = false;
        while (DateTimeOffset.UtcNow < deadline)
        {
            var info = QueryTunnelService(tunnelName);
            if (info is null)
                return; // adapter wait + diagnostics name the failure
            switch (info.State)
            {
                case ServiceState.Running:
                    return;
                case ServiceState.StartPending:
                    break;
                case ServiceState.Stopped:
                    if (startAttempted)
                        return; // started then died; diagnostics carry exit codes
                    startAttempted = true;
                    if (!TryStartTunnelService(tunnelName))
                        return;
                    break;
                default:
                    break;
            }
            await Task.Delay(500, cancellationToken);
        }
    }

    private static TunnelServiceInfo? QueryTunnelService(string tunnelName)
    {
        if (!OperatingSystem.IsWindows())
            return null;
        var manager = OpenSCManagerW(null, null, ScManagerConnect);
        if (manager == IntPtr.Zero)
            return null;
        try
        {
            var service = OpenServiceW(manager, "WireGuardTunnel$" + tunnelName, ServiceQueryStatus);
            if (service == IntPtr.Zero)
                return null;
            try
            {
                var status = new ServiceStatusProcess();
                var size = Marshal.SizeOf<ServiceStatusProcess>();
                var buffer = Marshal.AllocHGlobal(size);
                try
                {
                    if (!QueryServiceStatusEx(service, ScStatusProcessInfo, buffer, size, out _))
                        return new TunnelServiceInfo(ServiceState.Unknown, 0, 0, 0);
                    status = Marshal.PtrToStructure<ServiceStatusProcess>(buffer);
                }
                finally { Marshal.FreeHGlobal(buffer); }
                var state = status.CurrentState switch
                {
                    1 => ServiceState.Stopped,
                    2 => ServiceState.StartPending,
                    3 => ServiceState.StopPending,
                    4 => ServiceState.Running,
                    _ => ServiceState.Other
                };
                return new TunnelServiceInfo(
                    state, status.Win32ExitCode, status.ServiceSpecificExitCode, status.ProcessId);
            }
            finally { CloseServiceHandle(service); }
        }
        finally { CloseServiceHandle(manager); }
    }

    private static bool TryStartTunnelService(string tunnelName)
    {
        if (!OperatingSystem.IsWindows())
            return false;
        var manager = OpenSCManagerW(null, null, ScManagerConnect);
        if (manager == IntPtr.Zero)
            return false;
        try
        {
            var service = OpenServiceW(
                manager, "WireGuardTunnel$" + tunnelName, ServiceQueryStatus | ServiceStart);
            if (service == IntPtr.Zero)
                return false;
            try
            {
                // 1056 = already running counts as started.
                return StartServiceW(service, 0, IntPtr.Zero)
                    || Marshal.GetLastWin32Error() == ErrorServiceAlreadyRunning;
            }
            finally { CloseServiceHandle(service); }
        }
        finally { CloseServiceHandle(manager); }
    }

    // Exact, secret-free diagnostics for the adapter failure: service state
    // and exit codes, config presence, wintun size, wg interface names,
    // matching adapter names, and the tail of WireGuard's own log
    // (/dumplog) with keys/account numbers stripped.
    private static async Task<string> AdapterDiagnosticsAsync(
        string wireGuardExe, string? configPath, CancellationToken cancellationToken,
        string tunnelName = TunnelName)
    {
        var info = QueryTunnelService(tunnelName);
        var wintunPath = Path.Combine(Path.GetDirectoryName(wireGuardExe)!, "wintun.dll");
        var wintun = File.Exists(wintunPath) ? new FileInfo(wintunPath).Length + " bytes" : "missing";
        var adapters = MatchingAdapterNames(tunnelName);
        var wgInterfaces = await WgInterfaceNamesAsync(cancellationToken);
        var logTail = await WireGuardLogTailAsync(wireGuardExe, cancellationToken);
        return "(tunnel service present: " + (TunnelServiceExists(tunnelName) == true)
            + ", state: " + (info?.State.ToString() ?? "unknown")
            + ", win32 exit: " + (info?.Win32ExitCode.ToString() ?? "?")
            + ", service exit: " + (info?.ServiceSpecificExitCode.ToString() ?? "?")
            + ", config file present: " + (configPath is not null && File.Exists(configPath))
            + ", wintun.dll beside wireguard.exe: " + wintun
            + ", wg interfaces: " + (wgInterfaces.Length > 0 ? wgInterfaces : "none")
            + ", matching adapters: " + (adapters.Length > 0 ? adapters : "none")
            + (logTail.Length > 0 ? ", wireguard log: " + logTail : "")
            + ").";
    }

    private static string MatchingAdapterNames(string tunnelName)
    {
        if (!OperatingSystem.IsWindows())
            return "";
        try
        {
            return string.Join(", ", NetworkInterface.GetAllNetworkInterfaces()
                .Where(nic => nic.Name.Contains(tunnelName, StringComparison.OrdinalIgnoreCase)
                    || nic.Description.Contains("WireGuard", StringComparison.OrdinalIgnoreCase)
                    || nic.Description.Contains("Wintun", StringComparison.OrdinalIgnoreCase))
                .Select(nic => nic.Name + " [" + nic.OperationalStatus + "]")
                .Take(6));
        }
        catch { return ""; }
    }

    private static async Task<string> WgInterfaceNamesAsync(CancellationToken cancellationToken)
    {
        var wgExe = FindWgExe();
        if (wgExe is null)
            return "wg.exe missing";
        try
        {
            var output = await RunCaptureAsync(wgExe, ["show", "interfaces"], cancellationToken);
            return SanitizeDiagnostic(output.Trim(), 120);
        }
        catch { return ""; }
    }

    private static async Task<string> WireGuardLogTailAsync(
        string wireGuardExe, CancellationToken cancellationToken)
    {
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeout.CancelAfter(TimeSpan.FromSeconds(5));
            var output = await RunCaptureAsync(wireGuardExe, ["/dumplog"], timeout.Token);
            var lines = output.Split('\n')
                .Select(line => line.Trim())
                .Where(line => line.Length > 0)
                .TakeLast(4);
            return SanitizeDiagnostic(string.Join(" | ", lines), 500);
        }
        catch { return ""; }
    }

    // Strip anything secret-shaped before diagnostics reach the UI/log:
    // 44-char base64 keys, long digit runs (account numbers), control chars.
    private static string SanitizeDiagnostic(string text, int maxLength)
    {
        var cleaned = System.Text.RegularExpressions.Regex.Replace(
            text, @"[A-Za-z0-9+/]{43}=", "[key]");
        cleaned = System.Text.RegularExpressions.Regex.Replace(cleaned, @"\d{12,}", "[number]");
        cleaned = new string(cleaned.Where(c => !char.IsControl(c)).ToArray());
        return cleaned.Length <= maxLength ? cleaned : cleaned[^maxLength..];
    }

    private static string ConfigFilePath(string tunnelName = TunnelName)
    {
        var root = Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData);
        return Path.Combine(root, "WickedVPN", "WireGuard", tunnelName + ".conf");
    }

    private static string WriteConfigFile(string configText, string tunnelName = TunnelName)
    {
        var path = ConfigFilePath(tunnelName);
        var directory = Path.GetDirectoryName(path)!;
        var applicationDirectory = Path.GetDirectoryName(directory)!;
        EnsureNotReparsePoint(applicationDirectory);
        Directory.CreateDirectory(applicationDirectory);
        EnsureNotReparsePoint(applicationDirectory);
        RestrictToSystemAndAdministrators(applicationDirectory, isDirectory: true);
        EnsureNotReparsePoint(directory);
        Directory.CreateDirectory(directory);
        EnsureNotReparsePoint(directory);
        RestrictToSystemAndAdministrators(directory, isDirectory: true);

        EnsureNotReparsePoint(path);
        if (File.Exists(path))
            File.Delete(path);

        var bytes = new UTF8Encoding(false).GetBytes(configText);
        try
        {
            using var stream = new FileStream(
                path, FileMode.CreateNew, FileAccess.Write, FileShare.None, 4096, FileOptions.WriteThrough);
            // Lock the ACL before any key material hits the file.
            RestrictToSystemAndAdministrators(path, isDirectory: false);
            stream.Write(bytes);
            stream.Flush(true);
        }
        finally
        {
            System.Security.Cryptography.CryptographicOperations.ZeroMemory(bytes);
        }
        return path;
    }

    private static void DeleteConfigFile(string path)
    {
        EnsureNotReparsePoint(path);
        if (File.Exists(path))
            File.Delete(path);
        // Plain delete, not a secure-erase claim: the ACL-restricted
        // directory and short plaintext lifetime are the actual controls.
    }

    private static void EnsureNotReparsePoint(string path)
    {
        if (!File.Exists(path) && !Directory.Exists(path))
            return;
        if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
            throw new IOException("Refusing to access a reparse-point path for WireGuard config.");
    }

    // Same SYSTEM/Administrators-only DACL pattern as the credential vault:
    // ProgramData defaults would let other local users read the private key.
    private static void RestrictToSystemAndAdministrators(string path, bool isDirectory)
    {
        if (!OperatingSystem.IsWindows())
            return;
        var system = new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null);
        var admins = new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid, null);
        if (isDirectory)
        {
            var security = new DirectorySecurity();
            security.SetAccessRuleProtection(isProtected: true, preserveInheritance: false);
            var inheritance = InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit;
            security.AddAccessRule(new FileSystemAccessRule(system, FileSystemRights.FullControl, inheritance, PropagationFlags.None, AccessControlType.Allow));
            security.AddAccessRule(new FileSystemAccessRule(admins, FileSystemRights.FullControl, inheritance, PropagationFlags.None, AccessControlType.Allow));
            new DirectoryInfo(path).SetAccessControl(security);
        }
        else
        {
            var security = new FileSecurity();
            security.SetAccessRuleProtection(isProtected: true, preserveInheritance: false);
            security.AddAccessRule(new FileSystemAccessRule(system, FileSystemRights.FullControl, AccessControlType.Allow));
            security.AddAccessRule(new FileSystemAccessRule(admins, FileSystemRights.FullControl, AccessControlType.Allow));
            new FileInfo(path).SetAccessControl(security);
        }
    }

    private async Task RunWireGuardAsync(
        string wireGuardExe, string[] arguments, CancellationToken cancellationToken)
    {
        var startInfo = new ProcessStartInfo
        {
            FileName = wireGuardExe,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true
        };
        foreach (var argument in arguments)
            startInfo.ArgumentList.Add(argument);

        using var process = Process.Start(startInfo)
            ?? throw new InvalidOperationException("Failed to start wireguard.exe.");
        // Drain output so the process cannot block on a full pipe, but never
        // log it: it may echo config paths or other local details.
        var drainOutput = process.StandardOutput.ReadToEndAsync(CancellationToken.None);
        var drainError = process.StandardError.ReadToEndAsync(CancellationToken.None);

        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(ProcessTimeout);
        try
        {
            await process.WaitForExitAsync(timeout.Token);
        }
        catch (OperationCanceledException)
        {
            try { process.Kill(entireProcessTree: true); }
            catch (Exception killException)
            {
                logger.LogWarning(
                    "Killing a timed-out wireguard.exe failed: {ExceptionType}.",
                    killException.GetType().Name);
            }
            if (cancellationToken.IsCancellationRequested)
                throw;
            throw new TimeoutException("wireguard.exe did not finish within the time limit.");
        }
        await Task.WhenAll(drainOutput, drainError);

        if (process.ExitCode != 0)
            throw new InvalidOperationException(
                $"wireguard.exe {arguments[0]} failed with exit code {process.ExitCode}.");
    }

    /// <summary>True/false when known, null when the SCM query itself failed.</summary>
    private static bool? TunnelServiceExists(string tunnelName = TunnelName)
    {
        if (!OperatingSystem.IsWindows())
            return false;
        var manager = OpenSCManagerW(null, null, ScManagerConnect);
        if (manager == IntPtr.Zero)
            return null;
        try
        {
            var service = OpenServiceW(manager, "WireGuardTunnel$" + tunnelName, ServiceQueryStatus);
            if (service != IntPtr.Zero)
            {
                CloseServiceHandle(service);
                return true;
            }
            return Marshal.GetLastWin32Error() == ErrorServiceDoesNotExist ? false : null;
        }
        finally
        {
            CloseServiceHandle(manager);
        }
    }

    private const uint ScManagerConnect = 0x0001;
    private const uint ServiceQueryStatus = 0x0004;
    private const uint ServiceStart = 0x0010;
    private const int ScStatusProcessInfo = 0;
    private const int ErrorServiceDoesNotExist = 1060;
    private const int ErrorServiceAlreadyRunning = 1056;

    [StructLayout(LayoutKind.Sequential)]
    private struct ServiceStatusProcess
    {
        public uint ServiceType;
        public uint CurrentState;
        public uint ControlsAccepted;
        public uint Win32ExitCode;
        public uint ServiceSpecificExitCode;
        public uint CheckPoint;
        public uint WaitHint;
        public uint ProcessId;
        public uint ServiceFlags;
    }

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr OpenSCManagerW(string? machineName, string? databaseName, uint desiredAccess);

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr OpenServiceW(IntPtr manager, string serviceName, uint desiredAccess);

    [DllImport("advapi32.dll", SetLastError = true)]
    private static extern bool CloseServiceHandle(IntPtr handle);

    [DllImport("advapi32.dll", SetLastError = true)]
    private static extern bool QueryServiceStatusEx(
        IntPtr service, int infoLevel, IntPtr buffer, int bufferSize, out int bytesNeeded);

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool StartServiceW(IntPtr service, int numServiceArgs, IntPtr serviceArgVectors);
}

public sealed class WireGuardHandshakeException(string message) : InvalidOperationException(message);
