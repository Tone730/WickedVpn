using Wicked.Core.Contracts;
using Microsoft.Extensions.Logging;

namespace Wicked.Core.Engine;

/// <summary>
/// Safe default until a real engine and its Windows networking requirements
/// have been integrated and tested. It never claims to protect traffic.
/// </summary>
public sealed class UnconfiguredVpnEngine(ILogger<UnconfiguredVpnEngine> logger) : IVpnEngine
{
    public ConnectionStatus Status { get; private set; } = ConnectionStatus.Disconnected();

    public Task ConnectAsync(ConnectRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (string.IsNullOrWhiteSpace(request.ProfileId))
            throw new ArgumentException("A profile ID is required.", nameof(request));
        if (string.IsNullOrWhiteSpace(request.AccessKeyReference))
            throw new ArgumentException("An access-key reference is required.", nameof(request));

        logger.LogWarning("Connect was rejected: no VPN engine is configured.");
        Status = new ConnectionStatus(
            ConnectionPhase.Faulted,
            request.ProfileId,
            DateTimeOffset.UtcNow,
            "ENGINE_NOT_CONFIGURED");

        throw new NotSupportedException("No VPN engine has been configured. Network traffic is not protected.");
    }

    public Task DisconnectAsync(CancellationToken cancellationToken)
    {
        Status = ConnectionStatus.Disconnected();
        return Task.CompletedTask;
    }

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;
}
