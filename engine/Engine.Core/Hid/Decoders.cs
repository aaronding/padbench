namespace Engine.Core.Hid;

/// <summary>The controller models the engine decodes, as web/src/lib/input/hid/decoders.ts
/// lists them for WebHID.</summary>
public static class Decoders
{
    public static IReadOnlyList<PadModel> All { get; } = [DualSense.Model, DualShock4.Model, DualShock4.SecondModel, SwitchPro.Model, Switch2Pro.Model, .. Steam.Models];

    /// <summary>The model decoder for a pad's ids, where the engine has one.</summary>
    public static PadModel? For(ushort vendor, ushort product) =>
        All.FirstOrDefault(model => model.Vendor == vendor && model.Product == product);

    /// <summary>
    /// The decoder for a HID device: its model's, or failing one the one its descriptor makes
    /// (<see cref="Generic"/>), as decoders.ts's <c>decoderOf</c> chooses it. Not for Nintendo's
    /// pads, which speak the Joy-Con protocol, whose reports their descriptors do not describe, the
    /// boards that borrow their ids included: the Switch Pro Controller and the Switch 2 Pro
    /// Controller have decoders of their own, and the rest wait for theirs.
    /// </summary>
    public static PadModel? Of(ushort vendor, ushort product, IReadOnlyList<HidTopLevel> collections) =>
        For(vendor, product) ?? (vendor == SwitchPro.Vendor ? null : Generic.ModelOf(vendor, product, collections));
}
