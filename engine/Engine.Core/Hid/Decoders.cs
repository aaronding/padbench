namespace Engine.Core.Hid;

/// <summary>The controller models the engine decodes, as web/src/lib/input/hid/decoders.ts
/// lists them for WebHID.</summary>
public static class Decoders
{
    public static IReadOnlyList<PadModel> All { get; } = [DualSense.Model, DualShock4.Model, DualShock4.SecondModel, SwitchPro.Model, Switch2Pro.Model];

    public static PadModel? For(ushort vendor, ushort product) =>
        All.FirstOrDefault(model => model.Vendor == vendor && model.Product == product);
}
