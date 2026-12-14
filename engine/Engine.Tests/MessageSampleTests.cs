using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Engine.Core;

namespace Engine.Tests;

/// <summary>The C# records against shared/protocol/messages/: every sample line reads strictly
/// and writes back as the same JSON, and the closed lists match on both sides.</summary>
[TestClass]
public sealed class MessageSampleTests
{
    [TestMethod]
    public void EverySampleLineRoundTrips()
    {
        int count = 0;
        foreach (string file in Samples.Files("messages"))
        {
            List<string> lines = Samples.TextLines(file);
            for (int index = 0; index < lines.Count; index++)
            {
                string where = $"{Path.GetFileName(file)} line {index + 1}";
                EngineMessage message;
                try
                {
                    message = Json.Deserialize(lines[index]);
                }
                catch (JsonException error)
                {
                    Assert.Fail($"{where} does not read: {error.Message}");
                    throw;
                }

                string written = Json.Serialize(message);
                Assert.IsTrue(
                    JsonNode.DeepEquals(JsonNode.Parse(lines[index]), JsonNode.Parse(written)),
                    $"{where} writes back as {written}");
                count++;
            }
        }

        Assert.IsTrue(count > 0, "the samples have lines");
    }

    [TestMethod]
    [DataRow("""{"type":"ack","seq":1,"req":1,"ok":true,"code":"ok","extra":1}""", DisplayName = "unknown member")]
    [DataRow("""{"type":"ack","seq":1,"req":1,"ok":true}""", DisplayName = "missing member")]
    [DataRow("""{"type":"ack","req":1,"ok":true,"code":"ok"}""", DisplayName = "missing seq")]
    [DataRow("""{"type":"ack","seq":1,"req":1,"ok":true,"code":"ok","code":"ok"}""", DisplayName = "member twice")]
    [DataRow("""{"type":"ack","seq":1,"req":-1,"ok":true,"code":"ok"}""", DisplayName = "req below 0")]
    [DataRow("""{"type":"ack","seq":1,"req":1,"ok":true,"code":"nope"}""", DisplayName = "unknown code")]
    [DataRow("""{"type":"ack","seq":1,"req":1,"ok":true,"code":0}""", DisplayName = "code as a number")]
    [DataRow("""{"type":"ack","seq":1.5,"req":1,"ok":true,"code":"ok"}""", DisplayName = "fraction")]
    [DataRow("""{"type":"log","seq":1,"level":"info","message":null}""", DisplayName = "null required")]
    [DataRow("""{"type":"batch","seq":1,"id":1,"n":0,"b":[],"a":[],"r":[{"t":1,"id":256,"data":"00"}]}""", DisplayName = "report id above 255")]
    public void ReadingIsStrict(string line) =>
        Assert.ThrowsExactly<JsonException>(() => Json.Deserialize(line));

    [TestMethod]
    public void OptionalMembersAreLeftOutWhenAbsent()
    {
        var log = new LogMessage { Seq = 1, Level = LogLevel.Info, Message = "Hi." };
        Assert.AreEqual("""{"type":"log","seq":1,"level":"info","message":"Hi."}""", Json.Serialize(log));
    }

    /// <summary>The reason codes used in the samples' ack and log lines are exactly
    /// ReasonCode's.</summary>
    [TestMethod]
    public void ReasonCodesAreExactlyThoseInTheSamples()
    {
        HashSet<string> used = Values(line => line["type"]!.GetValue<string>() is "ack" or "log" ? line["code"] : null);
        CollectionAssert.AreEquivalent(WireNames<ReasonCode>(), used.ToList());
    }

    /// <summary>Every value of every other closed list appears in the samples, and each one is a
    /// C# member, so a value added on one side only fails here.</summary>
    [TestMethod]
    public void ClosedListsMatchTheSamples()
    {
        CollectionAssert.AreEquivalent(
            WireNames<Bus>(),
            Values(line => Of(line, "device", "bus")).ToList(),
            "bus");
        CollectionAssert.AreEquivalent(
            WireNames<RateKind>(),
            Values(line => Of(line, "rate", "kind")).ToList(),
            "rate kind");
        CollectionAssert.AreEquivalent(
            WireNames<ReportRate>(),
            Values(line => Of(line, "device", "caps")?["reportRate"]).ToList(),
            "reportRate");
        CollectionAssert.AreEquivalent(
            WireNames<StreamMode>(),
            Values(line => Of(line, "device", "stream")).ToList(),
            "stream");
        foreach (string extra in new[] { "touch", "motion", "battery" })
        {
            CollectionAssert.AreEquivalent(
                WireNames<ExtraSupport>(),
                Values(line => Of(line, "device", "caps")?[extra]).ToList(),
                $"{extra} support");
        }

        foreach (string write in new[] { "rumble", "light", "players", "triggers" })
        {
            CollectionAssert.AreEquivalent(
                WireNames<WriteSupport>(),
                Values(line => Of(line, "device", "caps")?[write]).ToList(),
                $"{write} support");
        }

        var sensors = new HashSet<string>(StringComparer.Ordinal);
        foreach (string file in Samples.Files("messages"))
        {
            foreach (string line in Samples.TextLines(file))
            {
                if (Of(JsonNode.Parse(line)!.AsObject(), "device", "capsense")?["sensors"] is JsonArray declared)
                {
                    sensors.UnionWith(declared.Select(sensor => sensor!.GetValue<string>()));
                }
            }
        }

        CollectionAssert.AreEquivalent(WireNames<CapSense>(), sensors.ToList(), "touch sensors");
        CollectionAssert.AreEquivalent(
            WireNames<BatteryStatus>(),
            Values(line => Of(line, "device", "state")?["battery"]?["status"] ?? Of(line, "batch", "p")?["status"]).ToList(),
            "battery status");
        CollectionAssert.AreEquivalent(
            WireNames<LogLevel>(),
            Values(line => Of(line, "log", "level")).ToList(),
            "log level");

        List<string> kinds =
        [
            .. ProtocolJson.Default.GetTypeInfo(typeof(ButtonChanges))!.PolymorphismOptions!.DerivedTypes
                .Select(derived => (string)derived.TypeDiscriminator!),
        ];
        CollectionAssert.AreEquivalent(
            kinds,
            Values(line => Of(line, "device", "caps")?["buttonChanges"]?["kind"]).ToList(),
            "buttonChanges kind");
    }

    private static JsonNode? Of(JsonObject line, string type, string member) =>
        line["type"]!.GetValue<string>() == type ? line[member] : null;

    /// <summary>Every string a selector finds across the samples' lines.</summary>
    private static HashSet<string> Values(Func<JsonObject, JsonNode?> select)
    {
        var values = new HashSet<string>(StringComparer.Ordinal);
        foreach (string file in Samples.Files("messages"))
        {
            foreach (string line in Samples.TextLines(file))
            {
                if (select(JsonNode.Parse(line)!.AsObject()) is JsonNode value)
                {
                    values.Add(value.GetValue<string>());
                }
            }
        }

        return values;
    }

    /// <summary>An enum's names on the wire. Every member must declare one.</summary>
    private static List<string> WireNames<TEnum>()
        where TEnum : struct, Enum =>
        [
            .. typeof(TEnum).GetFields(BindingFlags.Public | BindingFlags.Static)
                .Select(field => field.GetCustomAttribute<JsonStringEnumMemberNameAttribute>()?.Name
                    ?? throw new InvalidOperationException($"{typeof(TEnum).Name}.{field.Name} has no wire name")),
        ];
}
