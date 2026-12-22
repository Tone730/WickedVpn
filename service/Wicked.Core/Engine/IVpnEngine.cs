using Wicked.Core.Contracts;

namespace Wicked.Core.Engine;

/// <summary>
/// Boundary around a concrete VPN engine. Implementations must report real engine
/// state; the UI must never infer protection from a successful request alone.
/// </summary>
public interface IVpnEngine : IAsyncDisposable
{
    ConnectionStatus Status { get; }

    Task ConnectAsync(ConnectRequest request, CancellationToken cancellationToken);

    /// <summary>
    /// WireGuard config handoff. Engines without a WireGuard path reject it
    /// as ENGINE_NOT_READY instead of pretending the config was accepted.
    /// </summary>
    Task ConnectWireGuardAsync(WireGuardConnectRequest request, CancellationToken cancellationToken) =>
        throw new InvalidOperationException(
            "This engine does not accept WireGuard configs. Network traffic is not protected.");

    Task DisconnectAsync(CancellationToken cancellationToken);
}
