namespace Wicked.Core.Contracts;

public enum ConnectionPhase
{
    Disconnected,
    Connecting,
    Connected,
    Disconnecting,
    Faulted
}

public sealed record ConnectionStatus(
    ConnectionPhase Phase,
    string? ProfileId,
    DateTimeOffset UpdatedAt,
    string? SafeErrorCode,
    long? RxBytes = null,
    long? TxBytes = null,
    DateTimeOffset? LastHandshakeAt = null,
    string? Endpoint = null,
    bool KillSwitchActive = false)
{
    public static ConnectionStatus Disconnected() =>
        new(ConnectionPhase.Disconnected, null, DateTimeOffset.UtcNow, null);
}
