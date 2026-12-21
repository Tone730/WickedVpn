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
    // Fail closed until the service-owned persistent Windows traffic policy is implemented and verified.
    private static readonly bool KillSwitchEnforcementAvailable = false;
    private readonly SemaphoreSlim _gate = new(1, 1);
    private VpnHoodClient? _client;
    private WinTunVpnAdapter? _adapter;
    private ConnectionStatus _status = ConnectionStatus.Disconnected();

    public ConnectionStatus Status => _status;

    public async Task ConnectAsync(ConnectRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (!KillSwitchEnforcementAvailable)
            throw new InvalidOperationException("Connection is blocked until persistent Windows kill-switch enforcement is implemented and verified.");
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
        return clientId;
    }

    private async Task DisposeClientAsync()
    {
        // Detach references before awaiting disposal so a throwing DisposeAsync
        // cannot leave a half-disposed client eligible for accidental reuse.
        var client = _client;
        _client = null;
        _adapter = null;
        if (client is not null)
            await client.DisposeAsync();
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
