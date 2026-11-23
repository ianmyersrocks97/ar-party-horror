using UnityEngine;
using System.Threading.Tasks;
using ZXing;
using ZXing.Common;
using System.Collections;
using System.Collections.Generic;

public class QRJoin : MonoBehaviour
{
    [Header("QR Scanner Settings")]
    public int scanFrameRate = 10;
    public float scanTimeout = 30f;
    public bool useFrontCamera = false;

    private WebCamTexture webcamTexture;
    private IBarcodeReader barcodeReader;
    private bool isScanning = false;
    private Coroutine scanCoroutine;

    public delegate void OnQRDecodedHandler(string serverUrl, string partyId);
    public event OnQRDecodedHandler OnQRDecoded;

    public delegate void OnScanErrorHandler(string error);
    public event OnScanErrorHandler OnScanError;

    private void Awake()
    {
        barcodeReader = new BarcodeReader
        {
            AutoRotate = true,
            Options = new DecodingOptions
            {
                TryHarder = true,
                PureBarcode = false,
                TryInverted = true,
                PossibleFormats = new List<BarcodeFormat> { BarcodeFormat.QR_CODE }
            }
        };
    }

    public void StartScanning()
    {
        if (isScanning) return;

        StartCoroutine(RequestCameraPermissionAndStart());
    }

    public void StopScanning()
    {
        isScanning = false;
        if (scanCoroutine != null)
        {
            StopCoroutine(scanCoroutine);
            scanCoroutine = null;
        }

        if (webcamTexture != null)
        {
            webcamTexture.Stop();
            webcamTexture = null;
        }
    }

    private IEnumerator RequestCameraPermissionAndStart()
    {
        yield return Application.RequestUserAuthorization(UserAuthorization.WebCam);

        if (!Application.HasUserAuthorization(UserAuthorization.WebCam))
        {
            OnScanError?.Invoke("Camera permission denied");
            yield break;
        }

        StartCamera();
    }

    private void StartCamera()
    {
        var devices = WebCamTexture.devices;
        if (devices.Length == 0)
        {
            OnScanError?.Invoke("No camera device found");
            return;
        }

        var deviceName = useFrontCamera && devices.Length > 1 ? devices[1].name : devices[0].name;
        webcamTexture = new WebCamTexture(deviceName, Screen.width, Screen.height, 30);
        webcamTexture.Play();

        isScanning = true;
        scanCoroutine = StartCoroutine(ScanLoop());
    }

    private IEnumerator ScanLoop()
    {
        var waitTime = new WaitForSeconds(1f / scanFrameRate);
        var timeoutTime = Time.time + scanTimeout;

        while (isScanning && Time.time < timeoutTime)
        {
            if (webcamTexture != null && webcamTexture.didUpdateThisFrame)
            {
                var colors = webcamTexture.GetPixels32();
                var width = webcamTexture.width;
                var height = webcamTexture.height;

                var result = barcodeReader.Decode(colors, width, height);

                if (result != null && !string.IsNullOrEmpty(result.Text))
                {
                    var (serverUrl, partyId) = ParseQRContent(result.Text);
                    if (!string.IsNullOrEmpty(partyId))
                    {
                        OnQRDecoded?.Invoke(serverUrl, partyId);
                        StopScanning();
                        yield break;
                    }
                }
            }

            yield return waitTime;
        }

        if (isScanning)
        {
            OnScanError?.Invoke("QR scan timeout");
            StopScanning();
        }
    }

    private (string serverUrl, string partyId) ParseQRContent(string qrText)
    {
        qrText = qrText.Trim();

        if (qrText.Length == 6 && System.Text.RegularExpressions.Regex.IsMatch(qrText, "^[A-Z0-9]{6}$"))
        {
            return (null, qrText);
        }

        if (qrText.StartsWith("arparty://join/"))
        {
            var code = qrText.Substring("arparty://join/".Length);
            if (code.Length == 6 && System.Text.RegularExpressions.Regex.IsMatch(code, "^[A-Z0-9]{6}$"))
            {
                return (null, code);
            }
        }

        if (qrText.StartsWith("http://") || qrText.StartsWith("https://"))
        {
            try
            {
                var uri = new System.Uri(qrText);
                var host = uri.Host;
                var port = uri.Port > 0 ? uri.Port : (uri.Scheme == "https" ? 443 : 80);
                var serverUrl = $"{uri.Scheme}://{host}:{port}";

                var segments = uri.AbsolutePath.Split('/');
                var code = segments.Length > 0 ? segments[segments.Length - 1] : "";
                if (code.Length == 6 && System.Text.RegularExpressions.Regex.IsMatch(code, "^[A-Z0-9]{6}$"))
                {
                    return (serverUrl, code);
                }

                var query = System.Web.HttpUtility.ParseQueryString(uri.Query);
                var partyIdFromQuery = query["partyId"];
                if (!string.IsNullOrEmpty(partyIdFromQuery) && partyIdFromQuery.Length == 6 && System.Text.RegularExpressions.Regex.IsMatch(partyIdFromQuery, "^[A-Z0-9]{6}$"))
                {
                    return (serverUrl, partyIdFromQuery);
                }
            }
            catch
            {
                // Invalid URI, fall through
            }
        }

        return (null, null);
    }

    private void OnDestroy()
    {
        StopScanning();
    }

    public bool IsScanning => isScanning;
}