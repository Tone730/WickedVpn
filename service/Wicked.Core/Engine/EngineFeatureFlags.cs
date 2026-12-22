namespace Wicked.Core.Engine;

/// <summary>
/// Hard safety gates for engine paths that exist in code but have not been
/// proven on Windows. These are deliberately compile-time-reviewed constants
/// in source, not environment variables or configuration: a stray setting on
/// a user machine must never be able to enable an unproven traffic path.
/// </summary>
public static class EngineFeatureFlags
{
    /// <summary>
    /// Stays <c>false</c> until the persistent WFP kill switch in
    /// <see cref="WfpKillSwitch"/> has passed the Windows packet-capture,
    /// crash/reboot, DNS, IPv4 and IPv6 gates in
    /// docs/WINDOWS_WFP_KILL_SWITCH.md on supported Windows 10/11 builds.
    /// While false, every engine connect path fails closed with
    /// ENGINE_NOT_READY and no tunnel or WFP policy is installed. Flipping
    /// this is a reviewed code change made only with that test evidence.
    /// </summary>
    public static readonly bool KillSwitchEnforcementAvailable = false;

    /// <summary>v0.4.6: explicit per-connect experimental opt-in may install
    /// the WFP policy for proof testing (OFF by default, UI consent +
    /// recovery remove). This is NOT a global ungate or a leak-proof claim.</summary>
    public static readonly bool KillSwitchExperimentalOptInAvailable = true;

    /// <summary>
    /// Own/home WireGuard tunnel path (v0.2.5): user-supplied config only,
    /// strict full-tunnel validation, explicit UI consent that no kill
    /// switch exists yet, and Connected is reported only after the tunnel
    /// adapter exists AND a real WireGuard handshake is verified via
    /// wg.exe. This is a real tunnel, honestly labeled without kill-switch
    /// protection; it never claims leak-proofing.
    /// </summary>
    public static readonly bool OwnWireGuardTunnelAvailable = true;

    /// <summary>
    /// Own VpnHood tunnel path (v0.5.6, John: "You finish VpnHood
    /// yourself"): access key from the user's OWN VpnHood SERVER, stored
    /// in the DPAPI vault, explicit UI consent that no proven kill switch
    /// exists yet (same model as OwnWireGuardTunnelAvailable), Connected
    /// only after VpnHoodClient.Connect completes. Never leak-proof
    /// claimed; experimental WFP opt-in remains separate. LGPL-2.1:
    /// notices + library source + relink ability, lawyer before selling.
    /// </summary>
    public static readonly bool OwnVpnHoodTunnelAvailable = true;
}
