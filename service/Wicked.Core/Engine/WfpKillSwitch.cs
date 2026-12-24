using System.Net.Sockets;
using System.Runtime.InteropServices;
using Microsoft.Extensions.Logging;

namespace Wicked.Core.Engine;

/// <summary>
/// Persistent Windows Filtering Platform (WFP) kill switch via fwpuclnt.dll.
///
/// UNPROVEN ON WINDOWS: this code has never been compiled or run on Windows
/// (authored on Linux, no Windows SDK available). Struct layouts and GUIDs
/// were transcribed from the documented fwpmtypes.h/fwpmu.h definitions and
/// cross-checked against public sources, but that is not proof. It stays
/// gated off (<see cref="EngineFeatureFlags.KillSwitchEnforcementAvailable"/>
/// is false) and <see cref="InstallAsync"/> refuses to touch WFP while gated,
/// so this code cannot create a persistent policy on a user machine until
/// the packet-capture/crash/reboot gates in docs/WINDOWS_WFP_KILL_SWITCH.md
/// pass on real Windows 10/11 and the gate is flipped in a reviewed change.
///
/// Design (once proven and enabled):
/// - One Wicked-owned provider + sublayer, persistent objects
///   (FWPM_*_FLAG_PERSISTENT) in a non-dynamic session, so BFE/service
///   restart or reboot does not silently drop lockdown.
/// - Block-all filters at ALE_AUTH_CONNECT v4+v6 (outbound-initiated
///   traffic), exempting loopback by condition, with higher-weight permits
///   in the same sublayer for loopback, DHCP, the gateway endpoint(s), and
///   the verified tunnel interface LUID. A block in this sublayer vetoes
///   permits from other sublayers; only our own permits lift it.
/// - Every filter has a stable Wicked-owned key, so status read-back and
///   cleanup touch only our objects, never Windows/other products' policy.
/// - Policy replacement is a single WFP transaction: abort leaves the prior
///   block set intact; the last known-good block is never removed first.
///
/// Known limitations that keep the gate closed: inbound unsolicited traffic
/// (ALE_AUTH_RECV_ACCEPT layers) is not covered yet, ICMPv6 neighbor
/// discovery/router advertisements are not permitted (IPv6 autoconfiguration
/// may break), no boot-time filters, and no DNS bootstrap exception (gateway
/// hostnames must resolve before lockdown). Each needs Windows testing.
/// </summary>
public sealed class WfpKillSwitch(ILogger<WfpKillSwitch> logger) : IKillSwitch
{
    // Stable Wicked-owned object keys. Never reuse these for other objects;
    // startup reconciliation and cleanup identify our policy by these GUIDs.
    private static readonly Guid ProviderKey = new("1f909353-6498-476c-905d-e4d63bfb8545");
    private static readonly Guid SubLayerKey = new("f979d2c2-1b50-4c45-9a97-da2b4daf46e4");
    private static readonly Guid BlockV4Key = new("bb500785-bbb1-4a06-a9dc-2e2b5d06bdb7");
    private static readonly Guid BlockV6Key = new("c73210a9-101a-4584-9230-4d040d62077c");
    private static readonly Guid LoopbackV4Key = new("2be8df47-1a6e-449e-865f-bd10fedf7c19");
    private static readonly Guid LoopbackV6Key = new("fa48f9d4-76d4-4c14-9c0c-70be9c90858e");
    private static readonly Guid TunnelV4Key = new("acb4edcb-487c-4c0c-99fd-1e887543c06c");
    private static readonly Guid TunnelV6Key = new("98d509aa-c336-46d1-a23a-266d230e5a55");
    private static readonly Guid DhcpV4Key = new("2d29d75c-72e0-4f04-a5c8-2e2b4b953389");
    private static readonly Guid DhcpV6Key = new("7700b1cb-ff96-4fb2-8a0b-f52da555076c");
    private static readonly Guid[] GatewayKeys =
    [
        new("3fbacf5d-8839-488b-ba8c-091a9539b945"),
        new("89dceb19-d135-46ce-bd0d-b16eaf5a5188"),
        new("5712ed05-0204-4c56-b778-e2a9ab05f7a3"),
        new("9839dab6-5fcc-4c76-a848-f9608af4d48d")
    ];

    private static readonly Guid[] AllFilterKeys =
    [
        BlockV4Key, BlockV6Key, LoopbackV4Key, LoopbackV6Key,
        TunnelV4Key, TunnelV6Key, DhcpV4Key, DhcpV6Key, .. GatewayKeys
    ];

    // fwpmu.h layer and condition identifiers (transcribed; see class remarks).
    private static readonly Guid LayerAleAuthConnectV4 = new("c38d57d1-05a7-4c33-904f-7fbceee60e82");
    private static readonly Guid LayerAleAuthConnectV6 = new("4a72393b-319f-44bc-84c3-ba54dcb3b6b4");
    private static readonly Guid ConditionFlags = new("632ce23b-5167-435c-86d7-e903684aa80c");
    private static readonly Guid ConditionIpLocalInterface = new("4cd62a49-59c3-4969-b7f3-bda5d32890a4");
    private static readonly Guid ConditionIpRemoteAddress = new("b235ae9a-1d64-49b8-a44c-5ff3d9095045");
    private static readonly Guid ConditionIpLocalPort = new("0c1ba1af-5765-453f-af22-a8f791ac775b");
    private static readonly Guid ConditionIpRemotePort = new("c35a604d-d22b-4e1a-91b4-68f674ee674b");
    private static readonly Guid ConditionIpProtocol = new("3971ef2b-623e-4f9a-8cb1-6e79b806b9a7");

    private const uint RpcAuthnDefault = 0xFFFFFFFF;
    private const uint PersistentFlag = 0x00000001; // FWPM_PROVIDER/SUBLAYER/FILTER_FLAG_PERSISTENT
    private const uint ActionBlock = 0x00000001;    // FWP_ACTION_BLOCK
    private const uint ActionPermit = 0x00000002;   // FWP_ACTION_PERMIT
    private const uint MatchEqual = 0;              // FWP_MATCH_EQUAL
    private const uint MatchFlagsAllSet = 6;        // FWP_MATCH_FLAGS_ALL_SET
    private const uint MatchFlagsNoneSet = 8;       // FWP_MATCH_FLAGS_NONE_SET
    private const uint ConditionFlagIsLoopback = 0x00000001;
    private const ushort SubLayerWeight = 0xF000;

    // FWP_DATA_TYPE values used below.
    private const uint TypeUint8 = 1;
    private const uint TypeUint16 = 2;
    private const uint TypeUint32 = 3;
    private const uint TypeUint64 = 4; // value is a pointer to UINT64
    private const uint TypeV4AddrMask = 17; // value is a pointer to FWP_V4_ADDR_AND_MASK
    private const uint TypeV6AddrMask = 18; // value is a pointer to FWP_V6_ADDR_AND_MASK

    // FWP_E_* "not found" results. If a code here were wrong, GetByKey would
    // throw instead of reporting absence: fail closed, never assume removed.
    private const uint ErrorFilterNotFound = 0x80320003;
    private const uint ErrorProviderNotFound = 0x80320005;
    private const uint ErrorSubLayerNotFound = 0x80320007;
    private const uint ErrorNotFound = 0x80320008;

    private readonly SemaphoreSlim _gate = new(1, 1);

    public async Task InstallAsync(KillSwitchPolicy policy, CancellationToken cancellationToken, bool experimentalOptIn = false)
    {
        ArgumentNullException.ThrowIfNull(policy);
        policy.Validate();

        // Fail closed before touching WFP: unproven policy code must not be
        // able to persist a block set (or a hole) on a real machine.
        // v0.4.6: still gated by default. Only an explicit per-connect
        // experimental opt-in (UI consent toggle, OFF default) may install,
        // with read-back verification + recovery remove. Global ungate
        // still requires the Windows proof harness PASS.
        if (!EngineFeatureFlags.KillSwitchEnforcementAvailable && !experimentalOptIn)
            throw new KillSwitchException(
                "KILLSWITCH_NOT_PROVEN",
                "WFP kill-switch enforcement is gated off (enable the experimental opt-in to test). " +
                "No WFP policy was installed and traffic is not protected by Wicked.");
        if (!OperatingSystem.IsWindows())
            throw new KillSwitchException(
                "KILLSWITCH_UNAVAILABLE", "The WFP kill switch requires Windows.");

        await _gate.WaitAsync(cancellationToken);
        try
        {
            cancellationToken.ThrowIfCancellationRequested();
            var specs = BuildFilterSpecs(policy);
            var engine = OpenEngine();
            try
            {
                RunTransaction(engine, () =>
                {
                    EnsureProvider(engine);
                    EnsureSubLayer(engine);
                    foreach (var key in AllFilterKeys)
                        DeleteFilterIfPresent(engine, key);
                    foreach (var spec in specs)
                        AddFilter(engine, spec);
                });

                // Read back after commit: a successful add call alone is not
                // proof the block pair is actually in the engine.
                if (!FilterExists(engine, BlockV4Key) || !FilterExists(engine, BlockV6Key))
                    throw new KillSwitchException(
                        "KILLSWITCH_VERIFY_FAILED",
                        "WFP block filters could not be read back after install. Refusing to report lockdown.");
                logger.LogInformation(
                    "WFP kill-switch policy installed and read back ({FilterCount} filters).", specs.Count);
            }
            finally
            {
                CloseEngine(engine);
            }
        }
        finally
        {
            _gate.Release();
        }
    }

    public async Task RemoveAsync(CancellationToken cancellationToken)
    {
        if (!OperatingSystem.IsWindows())
            throw new KillSwitchException(
                "KILLSWITCH_UNAVAILABLE", "The WFP kill switch requires Windows.");

        // Deliberately not gated by KillSwitchEnforcementAvailable: explicit
        // cleanup/recovery of Wicked-owned objects must always be possible.
        await _gate.WaitAsync(cancellationToken);
        try
        {
            cancellationToken.ThrowIfCancellationRequested();
            var engine = OpenEngine();
            try
            {
                RunTransaction(engine, () =>
                {
                    foreach (var key in AllFilterKeys)
                        DeleteFilterIfPresent(engine, key);
                    if (SubLayerExists(engine))
                    {
                        var subLayerKey = SubLayerKey;
                        Check(FwpmSubLayerDeleteByKey0(engine, ref subLayerKey), "FwpmSubLayerDeleteByKey0");
                    }
                    if (ProviderExists(engine))
                    {
                        var providerKey = ProviderKey;
                        Check(FwpmProviderDeleteByKey0(engine, ref providerKey), "FwpmProviderDeleteByKey0");
                    }
                });

                foreach (var key in AllFilterKeys)
                {
                    if (FilterExists(engine, key))
                        throw new KillSwitchException(
                            "KILLSWITCH_VERIFY_FAILED",
                            "A Wicked-owned WFP filter is still present after cleanup.");
                }
                logger.LogInformation("Wicked-owned WFP kill-switch policy removed and verified absent.");
            }
            finally
            {
                CloseEngine(engine);
            }
        }
        finally
        {
            _gate.Release();
        }
    }

    public async Task<KillSwitchStatus> GetStatusAsync(CancellationToken cancellationToken)
    {
        var available = EngineFeatureFlags.KillSwitchEnforcementAvailable;
        if (!OperatingSystem.IsWindows())
            return new KillSwitchStatus(
                KillSwitchState.Unknown, available, 0, "KILLSWITCH_UNAVAILABLE", DateTimeOffset.UtcNow);

        await _gate.WaitAsync(cancellationToken);
        try
        {
            var engine = OpenEngine();
            try
            {
                var count = 0;
                foreach (var key in AllFilterKeys)
                {
                    if (FilterExists(engine, key))
                        count++;
                }
                var blocksPresent = FilterExists(engine, BlockV4Key) && FilterExists(engine, BlockV6Key);
                var state = count == 0
                    ? KillSwitchState.NotInstalled
                    : blocksPresent ? KillSwitchState.Installed : KillSwitchState.Partial;
                return new KillSwitchStatus(state, available, count, null, DateTimeOffset.UtcNow);
            }
            finally
            {
                CloseEngine(engine);
            }
        }
        catch (Exception ex)
        {
            // Status must never throw into the IPC path, and unknown must
            // never be dressed up as installed or not-installed.
            logger.LogWarning("WFP kill-switch status read failed: {ExceptionType}.", ex.GetType().Name);
            return new KillSwitchStatus(
                KillSwitchState.Unknown, available, 0, "KILLSWITCH_STATUS_UNKNOWN", DateTimeOffset.UtcNow);
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>
    /// Resolves a network interface alias (friendly name, e.g. the tunnel
    /// adapter name) to its LUID for the tunnel-interface permit. Returns
    /// null when the adapter does not exist yet or lookup fails; callers must
    /// treat null as "tunnel not verified", never guess a LUID.
    /// Unproven on Windows, like the rest of this file.
    /// </summary>
    public static ulong? TryGetInterfaceLuid(string interfaceAlias)
    {
        if (!OperatingSystem.IsWindows() || string.IsNullOrWhiteSpace(interfaceAlias))
            return null;
        var result = ConvertInterfaceAliasToLuid(interfaceAlias, out var luid);
        return result == 0 && luid != 0 ? luid : null;
    }

    /// <summary>v0.8.0: LUID by interface GUID, for when the adapter alias
    /// is not exactly the tunnel name (name-collision suffixes etc.).</summary>
    public static ulong? TryGetInterfaceLuidByGuid(Guid interfaceGuid)
    {
        if (!OperatingSystem.IsWindows() || interfaceGuid == Guid.Empty)
            return null;
        var result = ConvertInterfaceGuidToLuid(ref interfaceGuid, out var luid);
        return result == 0 && luid != 0 ? luid : null;
    }

    // ---- Policy construction -------------------------------------------------

    private sealed record ConditionSpec(
        Guid FieldKey, uint MatchType, uint ValueType, ulong InlineValue, byte[]? PointerBytes);

    private sealed record FilterSpec(
        Guid Key, Guid LayerKey, string Name, byte Weight, bool Permit,
        IReadOnlyList<ConditionSpec> Conditions);

    private static ConditionSpec LoopbackCondition(uint matchType) =>
        new(ConditionFlags, matchType, TypeUint32, ConditionFlagIsLoopback, null);

    private static List<FilterSpec> BuildFilterSpecs(KillSwitchPolicy policy)
    {
        var specs = new List<FilterSpec>();
        foreach (var v6 in new[] { false, true })
        {
            var layer = v6 ? LayerAleAuthConnectV6 : LayerAleAuthConnectV4;
            var family = v6 ? "IPv6" : "IPv4";

            // Block everything except loopback; permits below (higher weight,
            // same sublayer) are the only way through this sublayer.
            specs.Add(new FilterSpec(
                v6 ? BlockV6Key : BlockV4Key, layer, $"Wicked kill switch block {family}",
                Weight: 1, Permit: false, [LoopbackCondition(MatchFlagsNoneSet)]));

            specs.Add(new FilterSpec(
                v6 ? LoopbackV6Key : LoopbackV4Key, layer, $"Wicked kill switch loopback {family}",
                Weight: 15, Permit: true, [LoopbackCondition(MatchFlagsAllSet)]));

            // DHCP client only: UDP local 68->remote 67 (v4), 546->547 (v6).
            // No general UDP/DNS exception is opened by this.
            specs.Add(new FilterSpec(
                v6 ? DhcpV6Key : DhcpV4Key, layer, $"Wicked kill switch DHCP {family}",
                Weight: 15, Permit: true,
                [
                    new ConditionSpec(ConditionIpProtocol, MatchEqual, TypeUint8, GatewayEndpoint.ProtocolUdp, null),
                    new ConditionSpec(ConditionIpLocalPort, MatchEqual, TypeUint16, v6 ? 546UL : 68UL, null),
                    new ConditionSpec(ConditionIpRemotePort, MatchEqual, TypeUint16, v6 ? 547UL : 67UL, null)
                ]));

            if (policy.TunnelInterfaceLuid is { } luid)
            {
                specs.Add(new FilterSpec(
                    v6 ? TunnelV6Key : TunnelV4Key, layer, $"Wicked kill switch tunnel interface {family}",
                    Weight: 14, Permit: true,
                    [
                        new ConditionSpec(
                            ConditionIpLocalInterface, MatchEqual, TypeUint64, 0,
                            BitConverter.GetBytes(luid))
                    ]));
            }
        }

        for (var i = 0; i < policy.GatewayEndpoints.Count; i++)
        {
            var endpoint = policy.GatewayEndpoints[i];
            var address = endpoint.Address.IsIPv4MappedToIPv6
                ? endpoint.Address.MapToIPv4()
                : endpoint.Address;
            var v6 = address.AddressFamily == AddressFamily.InterNetworkV6;
            if (!v6 && address.AddressFamily != AddressFamily.InterNetwork)
                throw new ArgumentException("Gateway endpoint must be an IPv4 or IPv6 address.", nameof(policy));

            ConditionSpec addressCondition;
            if (v6)
            {
                // FWP_V6_ADDR_AND_MASK: 16 address bytes (network order) + prefix length.
                var bytes = new byte[17];
                address.GetAddressBytes().CopyTo(bytes, 0);
                bytes[16] = 128;
                addressCondition = new ConditionSpec(
                    ConditionIpRemoteAddress, MatchEqual, TypeV6AddrMask, 0, bytes);
            }
            else
            {
                // FWP_V4_ADDR_AND_MASK: address/mask as host-order UINT32 values.
                var octets = address.GetAddressBytes();
                var hostOrder = ((uint)octets[0] << 24) | ((uint)octets[1] << 16) |
                                ((uint)octets[2] << 8) | octets[3];
                var bytes = new byte[8];
                BitConverter.GetBytes(hostOrder).CopyTo(bytes, 0);
                BitConverter.GetBytes(0xFFFFFFFFu).CopyTo(bytes, 4);
                addressCondition = new ConditionSpec(
                    ConditionIpRemoteAddress, MatchEqual, TypeV4AddrMask, 0, bytes);
            }

            specs.Add(new FilterSpec(
                GatewayKeys[i],
                v6 ? LayerAleAuthConnectV6 : LayerAleAuthConnectV4,
                $"Wicked kill switch gateway {i}",
                Weight: 15, Permit: true,
                [
                    addressCondition,
                    new ConditionSpec(ConditionIpRemotePort, MatchEqual, TypeUint16, endpoint.Port, null),
                    new ConditionSpec(ConditionIpProtocol, MatchEqual, TypeUint8, endpoint.Protocol, null)
                ]));
        }

        return specs;
    }

    // ---- Native object management ---------------------------------------------

    private IntPtr OpenEngine()
    {
        // Non-dynamic session (flags = 0, never FWPM_SESSION_FLAG_DYNAMIC):
        // persistent objects must survive this process and BFE restarts.
        var session = new FwpmSession0
        {
            Flags = 0,
            TxnWaitTimeoutInMs = 5000,
            DisplayData = new FwpmDisplayData { Name = IntPtr.Zero, Description = IntPtr.Zero }
        };
        var result = FwpmEngineOpen0(null, RpcAuthnDefault, IntPtr.Zero, ref session, out var engine);
        if (result != 0 || engine == IntPtr.Zero)
            throw new KillSwitchException(
                "KILLSWITCH_UNAVAILABLE",
                $"FwpmEngineOpen0 failed (0x{result:X8}). The Base Filtering Engine may be unavailable " +
                "or the service lacks the required privilege; failing closed.");
        return engine;
    }

    private void CloseEngine(IntPtr engine)
    {
        var result = FwpmEngineClose0(engine);
        if (result != 0)
            logger.LogWarning("FwpmEngineClose0 failed (0x{Result:X8}).", result);
    }

    private void RunTransaction(IntPtr engine, Action body)
    {
        Check(FwpmTransactionBegin0(engine, 0), "FwpmTransactionBegin0");
        try
        {
            body();
        }
        catch
        {
            // Abort restores the prior policy set; a half-applied lockdown
            // (or half-removed one) must never be committed.
            var abort = FwpmTransactionAbort0(engine);
            if (abort != 0)
                logger.LogError("FwpmTransactionAbort0 also failed (0x{Result:X8}).", abort);
            throw;
        }
        Check(FwpmTransactionCommit0(engine), "FwpmTransactionCommit0");
    }

    private static void EnsureProvider(IntPtr engine)
    {
        if (ProviderExists(engine))
            return;
        var allocations = new List<IntPtr>();
        try
        {
            var provider = new FwpmProvider0
            {
                ProviderKey = ProviderKey,
                DisplayData = new FwpmDisplayData
                {
                    Name = AllocString("Wicked VPN", allocations),
                    Description = AllocString("Wicked VPN kill-switch policy provider", allocations)
                },
                Flags = PersistentFlag
            };
            Check(FwpmProviderAdd0(engine, ref provider, IntPtr.Zero), "FwpmProviderAdd0");
        }
        finally
        {
            FreeAll(allocations);
        }
    }

    private static void EnsureSubLayer(IntPtr engine)
    {
        if (SubLayerExists(engine))
            return;
        var allocations = new List<IntPtr>();
        try
        {
            var providerKey = AllocGuid(ProviderKey, allocations);
            var subLayer = new FwpmSubLayer0
            {
                SubLayerKey = SubLayerKey,
                DisplayData = new FwpmDisplayData
                {
                    Name = AllocString("Wicked VPN kill switch", allocations),
                    Description = AllocString("Persistent fail-closed lockdown sublayer", allocations)
                },
                Flags = PersistentFlag,
                ProviderKey = providerKey,
                Weight = SubLayerWeight
            };
            Check(FwpmSubLayerAdd0(engine, ref subLayer, IntPtr.Zero), "FwpmSubLayerAdd0");
        }
        finally
        {
            FreeAll(allocations);
        }
    }

    private static void AddFilter(IntPtr engine, FilterSpec spec)
    {
        var allocations = new List<IntPtr>();
        try
        {
            var conditions = new FwpmFilterCondition0[spec.Conditions.Count];
            for (var i = 0; i < spec.Conditions.Count; i++)
            {
                var condition = spec.Conditions[i];
                ulong value;
                if (condition.PointerBytes is { } bytes)
                {
                    var pointer = Marshal.AllocHGlobal(bytes.Length);
                    allocations.Add(pointer);
                    Marshal.Copy(bytes, 0, pointer, bytes.Length);
                    value = (ulong)pointer;
                }
                else
                {
                    value = condition.InlineValue;
                }
                conditions[i] = new FwpmFilterCondition0
                {
                    FieldKey = condition.FieldKey,
                    MatchType = condition.MatchType,
                    ConditionValue = new FwpValue0 { Type = condition.ValueType, Value = value }
                };
            }

            var conditionArray = IntPtr.Zero;
            if (conditions.Length > 0)
            {
                var size = Marshal.SizeOf<FwpmFilterCondition0>();
                conditionArray = Marshal.AllocHGlobal(size * conditions.Length);
                allocations.Add(conditionArray);
                for (var i = 0; i < conditions.Length; i++)
                    Marshal.StructureToPtr(conditions[i], conditionArray + i * size, false);
            }

            var filter = new FwpmFilter0
            {
                FilterKey = spec.Key,
                DisplayData = new FwpmDisplayData
                {
                    Name = AllocString(spec.Name, allocations),
                    Description = AllocString("Wicked VPN persistent kill-switch filter", allocations)
                },
                Flags = PersistentFlag,
                ProviderKey = AllocGuid(ProviderKey, allocations),
                LayerKey = spec.LayerKey,
                SubLayerKey = SubLayerKey,
                // UINT8 weight (0-15): permits outrank the block in this sublayer.
                Weight = new FwpValue0 { Type = TypeUint8, Value = spec.Weight },
                NumFilterConditions = (uint)conditions.Length,
                FilterCondition = conditionArray,
                Action = new FwpmAction0 { Type = spec.Permit ? ActionPermit : ActionBlock }
            };
            Check(FwpmFilterAdd0(engine, ref filter, IntPtr.Zero, out _), "FwpmFilterAdd0");
        }
        finally
        {
            FreeAll(allocations);
        }
    }

    private static void DeleteFilterIfPresent(IntPtr engine, Guid key)
    {
        if (FilterExists(engine, key))
            Check(FwpmFilterDeleteByKey0(engine, ref key), "FwpmFilterDeleteByKey0");
    }

    private static bool ProviderExists(IntPtr engine)
    {
        var key = ProviderKey;
        var result = FwpmProviderGetByKey0(engine, ref key, out var provider);
        if (result == 0)
        {
            FwpmFreeMemory0(ref provider);
            return true;
        }
        if (result is ErrorProviderNotFound or ErrorNotFound)
            return false;
        throw NativeFailure("FwpmProviderGetByKey0", result);
    }

    private static bool SubLayerExists(IntPtr engine)
    {
        var key = SubLayerKey;
        var result = FwpmSubLayerGetByKey0(engine, ref key, out var subLayer);
        if (result == 0)
        {
            FwpmFreeMemory0(ref subLayer);
            return true;
        }
        if (result is ErrorSubLayerNotFound or ErrorNotFound)
            return false;
        throw NativeFailure("FwpmSubLayerGetByKey0", result);
    }

    private static bool FilterExists(IntPtr engine, Guid key)
    {
        var result = FwpmFilterGetByKey0(engine, ref key, out var filter);
        if (result == 0)
        {
            FwpmFreeMemory0(ref filter);
            return true;
        }
        if (result is ErrorFilterNotFound or ErrorNotFound)
            return false;
        throw NativeFailure("FwpmFilterGetByKey0", result);
    }

    private static IntPtr AllocString(string value, List<IntPtr> allocations)
    {
        var pointer = Marshal.StringToHGlobalUni(value);
        allocations.Add(pointer);
        return pointer;
    }

    private static IntPtr AllocGuid(Guid value, List<IntPtr> allocations)
    {
        var pointer = Marshal.AllocHGlobal(Marshal.SizeOf<Guid>());
        allocations.Add(pointer);
        Marshal.StructureToPtr(value, pointer, false);
        return pointer;
    }

    private static void FreeAll(List<IntPtr> allocations)
    {
        foreach (var pointer in allocations)
            Marshal.FreeHGlobal(pointer);
    }

    private static void Check(uint result, string operation)
    {
        if (result != 0)
            throw NativeFailure(operation, result);
    }

    private static KillSwitchException NativeFailure(string operation, uint result) =>
        new("KILLSWITCH_NATIVE_FAILED",
            $"{operation} failed (0x{result:X8}). Kill-switch state is not proven; failing closed.");

    // ---- fwpmtypes.h layouts (transcribed; unproven, see class remarks) ------

    [StructLayout(LayoutKind.Sequential)]
    private struct FwpmDisplayData
    {
        public IntPtr Name;
        public IntPtr Description;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct FwpByteBlob
    {
        public uint Size;
        public IntPtr Data;
    }

    // FWP_VALUE0 / FWP_CONDITION_VALUE0: type plus an 8-byte union. Scalar
    // values (uint8/16/32) sit inline in the union; uint64 and address-mask
    // values are pointers stored in the same 8 bytes.
    [StructLayout(LayoutKind.Sequential)]
    private struct FwpValue0
    {
        public uint Type;
        public ulong Value;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct FwpmSession0
    {
        public uint Flags;
        public uint TxnWaitTimeoutInMs;
        public uint ProcessId;
        public IntPtr Sid;
        public FwpmDisplayData DisplayData;
        public uint KernelMode;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct FwpmProvider0
    {
        public Guid ProviderKey;
        public FwpmDisplayData DisplayData;
        public uint Flags;
        public FwpByteBlob ProviderData;
        public IntPtr ServiceName;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct FwpmSubLayer0
    {
        public Guid SubLayerKey;
        public FwpmDisplayData DisplayData;
        public uint Flags;
        public IntPtr ProviderKey;
        public FwpByteBlob ProviderData;
        public ushort Weight;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct FwpmFilterCondition0
    {
        public Guid FieldKey;
        public uint MatchType;
        public FwpValue0 ConditionValue;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct FwpmAction0
    {
        public uint Type;
        public Guid FilterTypeOrCalloutKey;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct FwpmFilter0
    {
        public Guid FilterKey;
        public FwpmDisplayData DisplayData;
        public uint Flags;
        public IntPtr ProviderKey;
        public FwpByteBlob ProviderData;
        public Guid LayerKey;
        public Guid SubLayerKey;
        public FwpValue0 Weight;
        public uint NumFilterConditions;
        public IntPtr FilterCondition;
        public FwpmAction0 Action;
        public ulong RawContext;
        public IntPtr Reserved;
        public ulong FilterId;
        public FwpValue0 EffectiveWeight;
    }

    // ---- fwpuclnt.dll / iphlpapi.dll -------------------------------------------

    [DllImport("fwpuclnt.dll", CharSet = CharSet.Unicode)]
    private static extern uint FwpmEngineOpen0(
        string? serverName, uint authnService, IntPtr authIdentity,
        ref FwpmSession0 session, out IntPtr engineHandle);

    [DllImport("fwpuclnt.dll")]
    private static extern uint FwpmEngineClose0(IntPtr engineHandle);

    [DllImport("fwpuclnt.dll")]
    private static extern uint FwpmTransactionBegin0(IntPtr engineHandle, uint flags);

    [DllImport("fwpuclnt.dll")]
    private static extern uint FwpmTransactionCommit0(IntPtr engineHandle);

    [DllImport("fwpuclnt.dll")]
    private static extern uint FwpmTransactionAbort0(IntPtr engineHandle);

    [DllImport("fwpuclnt.dll")]
    private static extern uint FwpmProviderAdd0(
        IntPtr engineHandle, ref FwpmProvider0 provider, IntPtr securityDescriptor);

    [DllImport("fwpuclnt.dll")]
    private static extern uint FwpmProviderGetByKey0(
        IntPtr engineHandle, ref Guid providerKey, out IntPtr provider);

    [DllImport("fwpuclnt.dll")]
    private static extern uint FwpmProviderDeleteByKey0(IntPtr engineHandle, ref Guid providerKey);

    [DllImport("fwpuclnt.dll")]
    private static extern uint FwpmSubLayerAdd0(
        IntPtr engineHandle, ref FwpmSubLayer0 subLayer, IntPtr securityDescriptor);

    [DllImport("fwpuclnt.dll")]
    private static extern uint FwpmSubLayerGetByKey0(
        IntPtr engineHandle, ref Guid subLayerKey, out IntPtr subLayer);

    [DllImport("fwpuclnt.dll")]
    private static extern uint FwpmSubLayerDeleteByKey0(IntPtr engineHandle, ref Guid subLayerKey);

    [DllImport("fwpuclnt.dll")]
    private static extern uint FwpmFilterAdd0(
        IntPtr engineHandle, ref FwpmFilter0 filter, IntPtr securityDescriptor, out ulong filterId);

    [DllImport("fwpuclnt.dll")]
    private static extern uint FwpmFilterGetByKey0(
        IntPtr engineHandle, ref Guid filterKey, out IntPtr filter);

    [DllImport("fwpuclnt.dll")]
    private static extern uint FwpmFilterDeleteByKey0(IntPtr engineHandle, ref Guid filterKey);

    [DllImport("fwpuclnt.dll")]
    private static extern void FwpmFreeMemory0(ref IntPtr memory);

    [DllImport("iphlpapi.dll", CharSet = CharSet.Unicode)]
    private static extern uint ConvertInterfaceAliasToLuid(string interfaceAlias, out ulong interfaceLuid);

    [DllImport("iphlpapi.dll")]
    private static extern uint ConvertInterfaceGuidToLuid(ref Guid interfaceGuid, out ulong interfaceLuid);
}
