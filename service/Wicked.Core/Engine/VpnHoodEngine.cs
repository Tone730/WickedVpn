using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using Microsoft.Extensions.Logging;
using Wicked.Core.Contracts;
using VpnHood.Core.Client;
using VpnHood.Core.Client.Abstractions;
using VpnHood.Net.Toolkit.Sockets;
using VpnHood.Net.VpnAdapters.WinTun;

namespace Wicked.Core.Engine;

/// <summary>
/// First real Windows VPN engine adapter. Requires an elevated Windows service,
/// a compatible WinTun installation, and an operator-provisioned access key.
/// Firewall lockdown and leak-protection enforcement are separate pending work.
/// </summary>
public sealed class VpnHoodEngine(
    ILogger<VpnHoodEngine> logger,
    IAccessKeyProvider accessKeyProvider) : IVpnEngine
{
    // Fail closed until the service-owned persistent Windows traffic policy
    // (WfpKillSwitch) is proven on Windows; see EngineFeatureFlags. The WFP
    // code existing is not evidence that traffic is protected.
    private readonly SemaphoreSlim _gate = new(1, 1);
    private VpnHoodClient? _client;
    private WinTunVpnAdapter? _adapter;
    private ConnectionStatus _status = ConnectionStatus.Disconnected();

    public ConnectionStatus Status => _status;

    public async Task ConnectAsync(ConnectRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        // v0.5.6: own-server path with explicit no-kill-switch consent
        // (mirrors WireGuard own-tunnel). Without consent AND without a
        // proven kill switch, still fail closed.
        if (!EngineFeatureFlags.KillSwitchEnforcementAvailable &&
            !(EngineFeatureFlags.OwnVpnHoodTunnelAvailable && request.ConsentNoKillSwitch))
            throw new InvalidOperationException("VpnHood needs explicit consent that no proven kill switch exists yet (or a proven kill switch). Nothing was connected.");
        if (string.IsNullOrWhiteSpace(request.ProfileId))
            throw new ArgumentException("A profile ID is required.", nameof(request));
        if (!string.Equals(request.AccessKeyReference, "vault:VpnHoodAccessKey", StringComparison.Ordinal))
            throw new ArgumentException("Only the service vault reference is accepted.", nameof(request));

        await _gate.WaitAsync(cancellationToken);
        try
        {
            if (_client is not null)
                throw new InvalidOperationException("A VPN client session already exists.");

            var accessKey = await accessKeyProvider.GetAccessKeyAsync(request.AccessKeyReference, cancellationToken);
            if (string.IsNullOrWhiteSpace(accessKey))
                throw new InvalidOperationException("VPN server access key is not provisioned in the service credential store.");

            _status = new ConnectionStatus(ConnectionPhase.Connecting, request.ProfileId, DateTimeOffset.UtcNow, null);
            var adapterName = "WickedVPN";
            _adapter = new WinTunVpnAdapter(new WinTunVpnAdapterSettings
            {
                AdapterName = adapterName,
                Blocking = true
            });

            var clientOptions = new ClientOptions
            {
                AdapterName = adapterName,
                ClientId = LoadOrCreateClientId(),
                AccessKey = accessKey
            };

            var workingFolder = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),
                "WickedVPN", "VpnHood");
            Directory.CreateDirectory(workingFolder);

            _client = new VpnHoodClient(
                _adapter,
                new ClientSocketFactory(new SystemSocketFactory(), quicClientFactory: null),
                netFilter: null,
                proxyConnector: null,
                tracker: null,
                workingFolder: workingFolder,
                options: clientOptions);

            await _client.Connect(cancellationToken);
            _status = new ConnectionStatus(ConnectionPhase.Connected, request.ProfileId, DateTimeOffset.UtcNow, null);
            logger.LogInformation("VpnHood reports a connected session for profile {ProfileId}.", request.ProfileId);
        }
        catch
        {
            // Cleanup failure must not hide the original connection failure or
            // leave the service reporting a stale Connecting state.
            try
            {
                await DisposeClientAsync();
            }
            catch (Exception cleanupException)
            {
                logger.LogError("VpnHood cleanup after failed connect also failed: {ExceptionType}.", cleanupException.GetType().Name);
            }

            _status = new ConnectionStatus(ConnectionPhase.Faulted, request.ProfileId, DateTimeOffset.UtcNow, "VPN_ENGINE_CONNECT_FAILED");
            throw;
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
            _status = new ConnectionStatus(ConnectionPhase.Disconnecting, _status.ProfileId, DateTimeOffset.UtcNow, null);
            try
            {
                await DisposeClientAsync();
                _status = ConnectionStatus.Disconnected();
                logger.LogInformation("VpnHood session disposed.");
            }
            catch
            {
                _status = new ConnectionStatus(ConnectionPhase.Faulted, _status.ProfileId, DateTimeOffset.UtcNow, "VPN_ENGINE_DISCONNECT_FAILED");
                throw;
            }
        }
        finally
        {
            _gate.Release();
        }
    }

    private static string LoadOrCreateClientId()
    {
        var folder = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "WickedVPN");
        Directory.CreateDirectory(folder);
        RestrictToSystemAndAdministrators(folder, isDirectory: true);
        var path = Path.Combine(folder, "client-id");
        if (File.Exists(path))
        {
            var existing = File.ReadAllText(path, Encoding.UTF8).Trim();
            if (Guid.TryParse(existing, out var id))
                return id.ToString();
        }

        var clientId = Guid.NewGuid().ToString();
        var tempPath = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        File.WriteAllText(tempPath, clientId, Encoding.UTF8);
        File.Move(tempPath, path, overwrite: true);
        RestrictToSystemAndAdministrators(path, isDirectory: false);
        return clientId;
    }

    // ProgramData defaults let other local users read/replace files. The
    // client-id is not a credential, but a replaced ID breaks device identity,
    // so lock folder and file to SYSTEM + Administrators like the vault.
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

    private async Task DisposeClientAsync()
    {
        // Detach references before awaiting disposal so a throwing DisposeAsync
        // cannot leave a half-disposed client eligible for accidental reuse.
        var client = _client;
        var adapter = _adapter;
        _client = null;
        _adapter = null;
        try
        {
            if (client is not null)
                await client.DisposeAsync();
        }
        finally
        {
            // The adapter owns the WinTun handle; leaking it can leave a stale
            // adapter behind after disconnect or a failed connect.
            if (adapter is IAsyncDisposable asyncAdapter)
                await asyncAdapter.DisposeAsync();
            else if (adapter is IDisposable disposableAdapter)
                disposableAdapter.Dispose();
        }
    }

    public async ValueTask DisposeAsync()
    {
        await _gate.WaitAsync();
        try { await DisposeClientAsync(); }
        finally
        {
            _gate.Release();
            _gate.Dispose();
        }
    }
}
