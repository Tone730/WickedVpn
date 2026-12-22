namespace Wicked.Core.Contracts;

public sealed record IpcRequest(
    string Command,
    string? ProfileId = null,
    string? AccessKeyReference = null,
    // Only for "connect-wireguard". Contains the WireGuard private key:
    // pipe-ACL boundary only, never logged or echoed in responses.
    string? WireGuardConfig = null,
    // tor-start-bridges bridge lines / openvpn+amnezia config / native-connect
    // JSON (may hold a password): validated in service, never logged/echoed.
    string? LayerConfig = null,
    bool EnableKillSwitch = false,
    bool ConsentNoKillSwitch = false);

public sealed record IpcResponse(
    bool Success,
    string Command,
    ConnectionStatus Status,
    string? ErrorCode = null,
    // v0.4.0: short non-secret state for warp-status/tor-* commands
    // (e.g. "connected", "ready:100"). Never user data or config text.
    string? Detail = null);
