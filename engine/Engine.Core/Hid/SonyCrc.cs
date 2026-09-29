namespace Engine.Core.Hid;

/// <summary>
/// The checksum Sony's pads put at the end of every Bluetooth report: the standard CRC-32 (the
/// one zlib and PNG use), taken over a seed byte for the report's direction, then the report id,
/// then the report up to the checksum, which is stored little-endian in its last four bytes. As
/// web/src/lib/input/hid/crc32.ts.
/// </summary>
public static class SonyCrc
{
    /// <summary>The seed byte of an input report, from the pad to the computer.</summary>
    public const byte InputSeed = 0xa1;

    /// <summary>The seed byte of an output report, from the computer to the pad.</summary>
    public const byte OutputSeed = 0xa2;

    private static readonly uint[] Table = MakeTable();

    /// <summary>The CRC-32 of <paramref name="seed"/>, <paramref name="id"/>, then
    /// <paramref name="data"/>.</summary>
    public static uint Compute(byte seed, byte id, ReadOnlySpan<byte> data)
    {
        uint crc = Update(Update(0xffffffff, seed), id);
        foreach (byte b in data)
        {
            crc = Update(crc, b);
        }

        return crc ^ 0xffffffff;
    }

    /// <summary>Whether an input report's last four bytes are its checksum.</summary>
    public static bool Matches(byte id, ReadOnlySpan<byte> data)
    {
        int end = data.Length - 4;
        if (end < 0)
        {
            return false;
        }

        uint stored = (uint)(data[end] | (data[end + 1] << 8) | (data[end + 2] << 16) | (data[end + 3] << 24));
        return Compute(InputSeed, id, data[..end]) == stored;
    }

    private static uint Update(uint crc, byte b) => Table[(crc ^ b) & 0xff] ^ (crc >> 8);

    private static uint[] MakeTable()
    {
        var table = new uint[256];
        for (uint n = 0; n < 256; n++)
        {
            uint c = n;
            for (int k = 0; k < 8; k++)
            {
                c = (c & 1) != 0 ? 0xedb88320 ^ (c >> 1) : c >> 1;
            }

            table[n] = c;
        }

        return table;
    }
}
