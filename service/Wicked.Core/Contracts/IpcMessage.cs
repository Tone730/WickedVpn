namespace Wicked.Core.Contracts;

public sealed record IpcRequest(
    string Command,
    string? ProfileId = null,
    string? AccessKeyReference = null);

public sealed record IpcResponse(
    bool Success,
    string Command,
    ConnectionStatus Status,
    string? ErrorCode = null);
