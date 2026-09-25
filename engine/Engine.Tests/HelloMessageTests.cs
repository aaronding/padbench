using System.Text.Json;
using Engine.Core;

namespace Engine.Tests;

[TestClass]
public sealed class HelloMessageTests
{
    [TestMethod]
    public void SerializesToCamelCaseJson()
    {
        string json = JsonSerializer.Serialize(
            HelloMessage.For("1.2.3"),
            MessageJson.Default.HelloMessage);

        Assert.AreEqual("""{"type":"hello","engine":"1.2.3"}""", json);
    }
}
