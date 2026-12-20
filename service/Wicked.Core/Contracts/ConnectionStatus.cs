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
    string? SafeErrorCode)
{
    public static ConnectionStatus Disconnected() =>
        new(ConnectionPhase.Disconnected, null, DateTimeOffset.UtcNow, null);
}
