using System;
using System.Text;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// Compact Living Grimoire tab integrated inside BreatherShopController's breather panel.
    /// Shows active wall style/intensity/room count, current Nemesis mutation tell & counter-play,
    /// and unlocked Grimoire entries from GET /api/hive/grimoire.
    /// </summary>
    internal sealed class GrimoirePanel
    {
        private readonly Button toggleButton;
        private readonly GameObject overlay;
        private readonly Text headerText;
        private readonly Text bodyText;
        private readonly Action onToggled;
        private MinotaurClient client;
        private HouseWorldRenderer worldRenderer;
        private bool open;
        private string fetchedEntriesText = "Loading Grimoire...";
        private string lastPhase = "";

        public bool IsOpen => open;

        public GrimoirePanel(Transform breatherPanel, Font font, Action onToggled)
        {
            this.onToggled = onToggled;
            toggleButton = BagController.Key(breatherPanel, "GRIMOIRE", 0.04f, 0.02f, 0.30f, 0.105f, Toggle);
            toggleButton.targetGraphic.color = new Color(0.24f, 0.16f, 0.36f, 0.94f);
            var toggleLabel = toggleButton.GetComponentInChildren<Text>(true);
            if (toggleLabel != null)
            {
                toggleLabel.color = Color.white;
                toggleLabel.fontSize = 24;
            }

            Transform card = PlayerCard.Box(breatherPanel, "GrimoireOverlay", new Color(0.08f, 0.07f, 0.11f, 0.96f), 0.03f, 0.12f, 0.97f, 0.89f);
            overlay = card.gameObject;
            headerText = BagController.Left(
                BadgeEditor.Words(card, "Header", "LIVING GRIMOIRE", 30, font, new Color(0.95f, 0.83f, 0.56f), 0.04f, 0.86f, 0.96f, 0.98f),
                TextAnchor.MiddleLeft);

            var viewportGo = new GameObject("Viewport", typeof(RectTransform), typeof(RectMask2D));
            viewportGo.transform.SetParent(card, false);
            var vpRt = (RectTransform)viewportGo.transform;
            B4Ui.Anchor(vpRt, 0.04f, 0.04f, 0.96f, 0.84f);

            var contentGo = new GameObject("Content", typeof(RectTransform), typeof(ContentSizeFitter));
            contentGo.transform.SetParent(vpRt, false);
            var contentRt = (RectTransform)contentGo.transform;
            contentRt.anchorMin = new Vector2(0f, 1f);
            contentRt.anchorMax = new Vector2(1f, 1f);
            contentRt.pivot = new Vector2(0.5f, 1f);
            contentRt.offsetMin = Vector2.zero;
            contentRt.offsetMax = Vector2.zero;
            var fitter = contentGo.GetComponent<ContentSizeFitter>();
            fitter.verticalFit = ContentSizeFitter.FitMode.PreferredSize;

            bodyText = contentGo.AddComponent<Text>();
            bodyText.font = font;
            bodyText.fontSize = 22;
            bodyText.color = new Color(0.90f, 0.88f, 0.84f);
            bodyText.alignment = TextAnchor.UpperLeft;
            bodyText.horizontalOverflow = HorizontalWrapMode.Wrap;
            bodyText.verticalOverflow = VerticalWrapMode.Overflow;
            bodyText.lineSpacing = 1.15f;

            var scroll = card.gameObject.AddComponent<ScrollRect>();
            scroll.viewport = vpRt;
            scroll.content = contentRt;
            scroll.horizontal = false;
            scroll.vertical = true;
            scroll.movementType = ScrollRect.MovementType.Clamped;

            overlay.SetActive(false);
            toggleButton.gameObject.SetActive(false);
        }

        public void Bind(MinotaurClient c, HouseWorldRenderer renderer)
        {
            client = c;
            worldRenderer = renderer;
        }

        public void Sync(bool showToggle, string phase)
        {
            if (toggleButton.gameObject.activeSelf != showToggle) toggleButton.gameObject.SetActive(showToggle);
            if (!showToggle)
            {
                open = false;
                if (overlay.activeSelf) overlay.SetActive(false);
                lastPhase = phase ?? "";
                return;
            }

            if (phase != lastPhase && BreatherShopLogic.IsBreatherPhase(phase))
            {
                lastPhase = phase;
                RefreshEntries();
            }

            if (overlay.activeSelf != open) overlay.SetActive(open);
            var label = toggleButton.GetComponentInChildren<Text>(true);
            if (label != null) label.text = open ? "SHOP" : "GRIMOIRE";
            if (open) UpdateText();
        }

        public void Hide()
        {
            open = false;
            if (overlay.activeSelf) overlay.SetActive(false);
            if (toggleButton.gameObject.activeSelf) toggleButton.gameObject.SetActive(false);
        }

        private void Toggle()
        {
            open = !open;
            if (open) RefreshEntries();
            if (overlay.activeSelf != open) overlay.SetActive(open);
            if (open) UpdateText();
            onToggled?.Invoke();
        }

        private void RefreshEntries()
        {
            if (client == null || !client.IsJoined) return;
            client.FetchHiveGrimoire((code, json) =>
            {
                if (code != 200 || string.IsNullOrWhiteSpace(json))
                {
                    fetchedEntriesText = "No Grimoire records yet.";
                }
                else
                {
                    fetchedEntriesText = FormatEntries(json);
                }
                if (open) UpdateText();
            });
        }

        private void UpdateText()
        {
            string styleId = worldRenderer != null ? worldRenderer.CurrentStyleId : "FP_01_CLEAN_DRYWALL";
            var meta = HouseStyleLoader.GetMeta(styleId);
            float intensity = worldRenderer != null ? worldRenderer.CurrentIntensity : 0.15f;
            int rooms = worldRenderer?.CurrentPlan?.rooms.Count ?? 1;
            int walls = worldRenderer?.CurrentPlan?.walls.Count ?? 0;

            headerText.text = $"GRIMOIRE  •  T{meta.tier} {meta.styleId}  •  {Mathf.RoundToInt(intensity * 100f)}%  •  {rooms}R/{walls}W";

            var sb = new StringBuilder();
            var patch = worldRenderer?.CurrentPatch;
            if (patch != null)
            {
                sb.AppendLine($"ACTIVE MUTATION ({patch.adaptationBand.ToUpperInvariant()}):");
                sb.AppendLine(patch.mutationSummary);
                if (patch.fairnessContract != null)
                {
                    sb.AppendLine($"• Tell: {patch.fairnessContract.discoverableTell}");
                    sb.AppendLine($"• Counter: {patch.fairnessContract.counterPlay}");
                }
                if (patch.activeMechanics != null && patch.activeMechanics.Count > 0)
                    sb.AppendLine($"• Active (cap 2): {string.Join(", ", patch.activeMechanics)}");
                if (patch.compactedTraits != null && patch.compactedTraits.Count > 0)
                {
                    sb.Append("• Traits: ");
                    for (int i = 0; i < patch.compactedTraits.Count; i++)
                    {
                        if (i > 0) sb.Append(", ");
                        sb.Append(patch.compactedTraits[i].label);
                    }
                    sb.AppendLine();
                }
                if (patch.nextRoundPreview != null)
                    sb.AppendLine($"• Next Round ({patch.nextRoundPreview.name}): {patch.nextRoundPreview.summary}");
                if (patch.puzzleChain != null && !string.IsNullOrEmpty(patch.puzzleChain.fallback2dPrompt))
                    sb.AppendLine($"• Clue Chain: {patch.puzzleChain.fallback2dPrompt}");
                sb.AppendLine();
            }
            sb.AppendLine("UNLOCKED ENTRIES:");
            sb.Append(fetchedEntriesText);
            bodyText.text = sb.ToString();
        }

        private static string FormatEntries(string json)
        {
            try
            {
                var root = JObject.Parse(json);
                if (!(root["entries"] is JArray arr) || arr.Count == 0) return "Survive mutations to record them here.";
                var sb = new StringBuilder();
                int limit = Mathf.Min(arr.Count, 5);
                for (int i = 0; i < limit; i++)
                {
                    var e = arr[i] as JObject;
                    if (e == null) continue;
                    string key = e["mutation_key"]?.Value<string>() ?? "entry";
                    string hint = e["grimoire_hint"]?.Value<string>() ?? "";
                    string counter = e["counter_play"]?.Value<string>() ?? "";
                    int count = e["survived_count"]?.Value<int>() ?? 1;
                    sb.AppendLine($"[{count}x] {key}");
                    if (!string.IsNullOrEmpty(hint)) sb.AppendLine($"  {hint}");
                    if (!string.IsNullOrEmpty(counter)) sb.AppendLine($"  Counter: {counter}");
                }
                return sb.ToString().TrimEnd();
            }
            catch (Exception)
            {
                return "Unable to read Grimoire.";
            }
        }
    }
}
