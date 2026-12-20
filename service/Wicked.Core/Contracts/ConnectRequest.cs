namespace Wicked.Core.Contracts;

public sealed record ConnectRequest(
    string ProfileId,
    string AccessKeyReference);

public sealed record DisconnectRequest;
