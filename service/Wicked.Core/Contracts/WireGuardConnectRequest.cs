namespace Wicked.Core.Contracts;

/// <summary>
/// WireGuard config handoff from the desktop client to the service.
/// <see cref="ConfigText"/> contains the interface private key: it must only
/// ever travel over the ACL-restricted control pipe, must never be logged,
/// and is validated in memory before anything is written to disk. The tunnel
/// name is not caller-controlled; the service always uses its fixed tunnel
/// name so a profile ID can never inject a service or file name.
/// </summary>
public sealed record WireGuardConnectRequest(
    string ProfileId,
    string ConfigText,
    // v0.4.6 experimental WFP kill switch: explicit per-connect opt-in
    // from the UI consent toggle (OFF by default). Never implied.
    bool EnableKillSwitch = false);
