using System.Diagnostics;
using System.Net;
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
/// <c>wireguard.exe /installtunnelservice</c> (which stores its own
/// DPAPI-protected copy; our plaintext file is deleted immediately after).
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
    private static readonly TimeSpan AdapterWaitTimeout = TimeSpan.FromSeconds(10);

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
            if (_installedByUs)
                throw new InvalidOperationException("A WireGuard tunnel session already exists.");

            WireGuardConfigSummary summary;
            try
            {
                summary = WireGuardConfig.ParseAndValidate(request.ConfigText);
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

            // Fail closed before persisting the private key or starting any
            // tunnel: without proven kill-switch enforcement a tunnel alone
            // must never be reported as protection.
            if (!EngineFeatureFlags.KillSwitchEnforcementAvailable)
            {
                Status = new ConnectionStatus(
                    ConnectionPhase.Faulted, request.ProfileId, DateTimeOffset.UtcNow, "ENGINE_NOT_READY");
                logger.LogWarning(
                    "WireGuard connect rejected: kill-switch enforcement is unproven and gated off.");
                throw new InvalidOperationException(
                    "Connection is blocked until persistent Windows kill-switch enforcement " +
                    "is implemented and verified. Network traffic is not protected.");
            }

            Status = new ConnectionStatus(
                ConnectionPhase.Connecting, request.ProfileId, DateTimeOffset.UtcNow, null);
            string? configPath = null;
            try
            {
                // Resolve the gateway before lockdown; the kill switch opens
                // no DNS exception, so a hostname endpoint must already be
                // pinned to addresses here.
                var gatewayEndpoints = await ResolveGatewayEndpointsAsync(summary, cancellationToken);

                configPath = WriteConfigFile(request.ConfigText);

                // Lock down first (loopback/DHCP/gateway only), then start
                // the tunnel, then re-install with the verified adapter LUID.
                // Any failure keeps the block policy in place: fail closed,
                // never fall back to direct traffic.
                await killSwitch.InstallAsync(
                    new KillSwitchPolicy(TunnelInterfaceLuid: null, gatewayEndpoints), cancellationToken);
                await RunWireGuardAsync(wireGuardExe, ["/installtunnelservice", configPath], cancellationToken);
                _installedByUs = true;

                // WireGuard now holds a DPAPI-protected copy; our plaintext
                // must not linger. Failure to delete fails the connect.
                DeleteConfigFile(configPath);
                configPath = null;

                var luid = await WaitForTunnelLuidAsync(cancellationToken)
                    ?? throw new InvalidOperationException(
                        "WireGuard tunnel adapter did not appear; refusing to report Connected.");
                await killSwitch.InstallAsync(
                    new KillSwitchPolicy(luid, gatewayEndpoints), cancellationToken);

                var killSwitchStatus = await killSwitch.GetStatusAsync(cancellationToken);
                if (killSwitchStatus.State != KillSwitchState.Installed)
                    throw new InvalidOperationException(
                        "Kill-switch policy could not be verified after tunnel start; " +
                        "refusing to report Connected.");

                Status = new ConnectionStatus(
                    ConnectionPhase.Connected, request.ProfileId, DateTimeOffset.UtcNow, null);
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
                        : "WIREGUARD_CONNECT_FAILED");
                throw;
            }
        }
        finally
        {
            _gate.Release();
        }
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

    // ---- Helpers ---------------------------------------------------------------

    private static string? FindWireGuardExe()
    {
        if (!OperatingSystem.IsWindows())
            return null;
        // Fixed Program Files location only. Searching PATH from a SYSTEM
        // service would let a writable PATH entry substitute the binary.
        var programFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        if (string.IsNullOrWhiteSpace(programFiles))
            return null;
        var path = Path.Combine(programFiles, "WireGuard", "wireguard.exe");
        return File.Exists(path) ? path : null;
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

    private static async Task<ulong?> WaitForTunnelLuidAsync(CancellationToken cancellationToken)
    {
        var deadline = DateTimeOffset.UtcNow + AdapterWaitTimeout;
        while (true)
        {
            if (WfpKillSwitch.TryGetInterfaceLuid(TunnelName) is { } luid)
                return luid;
            if (DateTimeOffset.UtcNow > deadline)
                return null;
            await Task.Delay(500, cancellationToken);
        }
    }

    private static string ConfigFilePath()
    {
        var root = Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData);
        return Path.Combine(root, "WickedVPN", "WireGuard", TunnelName + ".conf");
    }

    private static string WriteConfigFile(string configText)
    {
        var path = ConfigFilePath();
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
    private static bool? TunnelServiceExists()
    {
        if (!OperatingSystem.IsWindows())
            return false;
        var manager = OpenSCManagerW(null, null, ScManagerConnect);
        if (manager == IntPtr.Zero)
            return null;
        try
        {
            var service = OpenServiceW(manager, TunnelServiceName, ServiceQueryStatus);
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
    private const int ErrorServiceDoesNotExist = 1060;

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr OpenSCManagerW(string? machineName, string? databaseName, uint desiredAccess);

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr OpenServiceW(IntPtr manager, string serviceName, uint desiredAccess);

    [DllImport("advapi32.dll", SetLastError = true)]
    private static extern bool CloseServiceHandle(IntPtr handle);
}
