namespace Wicked.Core.Contracts;

public sealed record IpcRequest(
    string Command,
    string? ProfileId = null,
    string? AccessKeyReference = null,
    // Only for "connect-wireguard". Contains the WireGuard private key:
    // pipe-ACL boundary only, never logged or echoed in responses.
    string? WireGuardConfig = null);

public sealed record IpcResponse(
    bool Success,
    string Command,
    ConnectionStatus Status,
    string? ErrorCode = null);
