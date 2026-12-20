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

    Task DisconnectAsync(CancellationToken cancellationToken);
}
