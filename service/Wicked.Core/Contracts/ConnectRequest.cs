namespace Wicked.Core.Contracts;

public sealed record ConnectRequest(
    string ProfileId,
    string AccessKeyReference,
    bool ConsentNoKillSwitch = false);

public sealed record DisconnectRequest;
