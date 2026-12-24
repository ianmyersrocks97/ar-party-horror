using System;
using System.IO;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// Volume keys during a round: lends them from Android (HauntActivity.java), and volume down saves what the screen shows as a picture in
    /// the app's own storage, with one flash and a click. Everywhere else the keys change the volume.
    /// </summary>
    public sealed class HauntCapture : MonoBehaviour
    {
        public const string Folder = "photos";
        private const int Keep = 40;
        private const float FlashSeconds = 0.3f;

        private MinotaurClient client;
        private SpatialArHandsFreeController hands;
        private Image flash;
        private float flashAt = -10f;
        private bool taken;

        public void Bind(MinotaurClient c, SpatialArHandsFreeController h)
        {
            client = c;
            if (hands != null) hands.OnVolumeDownCapture -= Take;
            hands = h;
            if (hands != null && isActiveAndEnabled) hands.OnVolumeDownCapture += Take;
        }

        private void OnEnable() { if (hands != null) { hands.OnVolumeDownCapture -= Take; hands.OnVolumeDownCapture += Take; } }

        private void OnDisable()
        {
            if (hands != null) hands.OnVolumeDownCapture -= Take;
            Lend(false);
        }

        public static bool TakesKeys(MinotaurView view, bool joined, bool stopped) => joined && !stopped && view != null && BreatherShopLogic.IsRoundPhase(view.phase);

        private void Update()
        {
            Lend(client != null && TakesKeys(client.View, client.IsJoined, client.Stopped));
            float left = 1f - (Time.unscaledTime - flashAt) / FlashSeconds;
            if (flash != null && flash.enabled) { flash.color = new Color(1f, 1f, 1f, 0.8f * left); flash.enabled = left > 0f; }
        }

        private void Lend(bool take)
        {
            if (taken == take) return;
            taken = take;
#if UNITY_ANDROID && !UNITY_EDITOR
            try { using (var activity = new AndroidJavaClass("com.horror.party.HauntActivity")) activity.SetStatic("takeVolume", take); }
            catch (Exception e) { Debug.LogWarning("[Capture] no volume keys: " + e.Message); }
#endif
        }

        private void Take() => StartCoroutine(Shoot());

        private System.Collections.IEnumerator Shoot()
        {
            string folder = Path.Combine(Application.persistentDataPath, Folder);
            try { Directory.CreateDirectory(folder); Thin(folder, Keep - 1); }
            catch (Exception e) { Debug.LogWarning("[Capture] no photo: " + e.Message); yield break; }
            string file = Folder + "/haunt-" + DateTime.Now.ToString("yyyyMMdd-HHmmss-fff", System.Globalization.CultureInfo.InvariantCulture) + ".png";
            // On the phone a relative name lands in persistentDataPath; elsewhere it would land in the project.
            ScreenCapture.CaptureScreenshot(Application.isMobilePlatform ? file : Path.Combine(Application.persistentDataPath, file));
            yield return null; // the flash is not in the picture
            yield return null;
            HauntSounds.Play("clasp", 0.9f);
            HauntSounds.Pulse(30);
            if (flash == null) BuildFlash();
            flash.enabled = true;
            flashAt = Time.unscaledTime;
        }

        /// <summary>Keeps the newest pictures only: the names sort by time.</summary>
        public static void Thin(string folder, int keep)
        {
            string[] all = Directory.GetFiles(folder, "haunt-*.png");
            Array.Sort(all, StringComparer.Ordinal);
            for (int i = 0; i < all.Length - keep; i++) File.Delete(all[i]);
        }

        private void BuildFlash()
        {
            flash = PlayerCard.Box(B4Ui.MakeCanvas("CaptureFlash", 492, transform).transform, "Flash", Color.white, 0f, 0f, 1f, 1f).GetComponent<Image>(); // under ALL-STOP (500)
            flash.raycastTarget = false;
        }
    }
}
