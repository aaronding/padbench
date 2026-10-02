using System.Text.Json.Nodes;
using Engine.Core;
using Engine.Core.Hid;

namespace Engine.Tests;

/// <summary>
/// The output report fixtures in shared/fixtures/hid/, read in place, as
/// web/src/lib/input/hid/fixtures.ts reads them for WebHID: each entry gives a bus, the sequence
/// number, what is set on the pad (the motors as the rumble command gives them, from 0 to 65535,
/// the light bar, the player lights, each trigger's effect in hexadecimal), the parts the report
/// sets, the motors alone when it says none, and the report itself, its id first.
/// </summary>
internal static class OutputFixtures
{
    public static JsonObject Read(string name) =>
        JsonNode.Parse(File.ReadAllText(Path.Combine(Samples.Root, "..", "fixtures", "hid", name)))!.AsObject();

    public static Bus BusOf(JsonNode entry) => Enum.Parse<Bus>(entry["bus"]!.GetValue<string>(), ignoreCase: true);

    /// <summary>What an entry has set on the pad, its motors in the report's bytes.</summary>
    public static OutputState StateOf(JsonNode entry)
    {
        var state = new OutputState();
        if (entry["strong"] is { } strong)
        {
            state.Motors = ((byte)(strong.GetValue<int>() >> 8), (byte)(entry["weak"]!.GetValue<int>() >> 8));
        }

        if (entry["light"] is JsonArray light)
        {
            state.Light = ((byte)light[0]!.GetValue<int>(), (byte)light[1]!.GetValue<int>(), (byte)light[2]!.GetValue<int>());
        }

        if (entry["players"] is { } players)
        {
            state.Players = (byte)players.GetValue<int>();
        }

        if (entry["left"] is { } left)
        {
            state.Left = Convert.FromHexString(left.GetValue<string>());
        }

        if (entry["right"] is { } right)
        {
            state.Right = Convert.FromHexString(right.GetValue<string>());
        }

        return state;
    }

    /// <summary>The parts an entry's report sets.</summary>
    public static OutputParts PartsOf(JsonNode entry)
    {
        if (entry["parts"] is not JsonArray parts)
        {
            return OutputParts.Motors;
        }

        OutputParts set = OutputParts.None;
        foreach (JsonNode? part in parts)
        {
            set |= Enum.Parse<OutputParts>(part!.GetValue<string>(), ignoreCase: true);
        }

        return set;
    }
}
