using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using UnityEngine;
using ZXing;
using ZXing.Common;

// Read the actual host PNG with the same Unity ZXing settings used by the P3 scanner.
internal static class Pairing
{
    static string Decode(string png)
    {
        using (var bytes = new MemoryStream(Convert.FromBase64String(png)))
        using (var image = new Bitmap(bytes))
        {
            int width = image.Width, height = image.Height;
            var pixels = new Color32[checked(width * height)];
            for (int y = 0; y < height; y++)
            for (int x = 0; x < width; x++)
            {
                // WebCamTexture.GetPixels32 starts at the bottom left.
                var pixel = image.GetPixel(x, height - 1 - y);
                pixels[y * width + x] = new Color32(pixel.R, pixel.G, pixel.B, pixel.A);
            }
            var reader = new BarcodeReader
            {
                AutoRotate = true,
                Options = new DecodingOptions
                {
                    TryHarder = true, TryInverted = true,
                    PossibleFormats = new List<BarcodeFormat> { BarcodeFormat.QR_CODE }
                }
            };
            return reader.Decode(pixels, width, height)?.Text;
        }
    }

    static string Digest(string text)
    {
        using (var hash = SHA256.Create())
            return Convert.ToBase64String(hash.ComputeHash(Encoding.UTF8.GetBytes(text)));
    }

    static int Main(string[] args)
    {
        string stage = "synthetic pairing fixture";
        try
        {
            if (args.Length != 1) throw new ArgumentException();
            var fixture = JObject.Parse(File.ReadAllText(args[0]));
            stage = "PNG decoding";
            string text = Decode((string)fixture["png"]);
            if (string.IsNullOrEmpty(text) || Digest(text) != (string)fixture["urlDigest"])
                throw new InvalidDataException();
            stage = "phone join parser";
            if (!P3JoinFallbackController.TryParse(text, out var target, out _) || !target.HasPairing)
                throw new InvalidDataException();
            stage = "pairing identity";
            if (target.BaseUrl != (string)fixture["origin"] || target.PairingOrigin != target.BaseUrl ||
                target.SetId != (string)fixture["setId"] || target.JobId != (string)fixture["jobId"] ||
                Digest(target.Capability) != (string)fixture["capabilityDigest"])
                throw new InvalidDataException();
            Console.WriteLine("PASS desktop PNG decoded by Unity ZXing and accepted by P3 with matching origin, set, job and capability");
            return 0;
        }
        catch (Exception error)
        {
            // Decoding and parsing exceptions can contain private link text.
            Console.Error.WriteLine("Phone pairing check failed at {0} ({1}).", stage, error.GetType().Name);
            return 1;
        }
    }
}
