using UnityEngine;

namespace ARPartyHorror.Haunt.Tutorial
{
    public enum PrankTrigger { OnItemCollect, OnGazeAway, OnProximity }
    public enum PrankAnchor { Doorway, BehindPlayer, InView }

    /// <summary>One prank of the Executive Haunt Committee. Add one to Resources/Tutorial/Pranks and it plays; no code needed.</summary>
    [CreateAssetMenu(menuName = "Haunt/Committee prank")]
    public sealed class CommitteePrankSO : ScriptableObject
    {
        [Tooltip("Also names the spoken comments: Resources/Tutorial/voice/<prankId>-calm and -startled.")]
        public string prankId;
        public PrankTrigger triggerType;
        [Tooltip("Armed once this many items are in.")] public int itemsCollected = 1;
        [Tooltip("Seconds after arming before it may fire.")] public float delay = 1f;
        public PrankAnchor anchorTarget;
        [Tooltip("A fake lens calibration on the HUD, one dip and one soft flash, before the figure shows.")] public bool lensFakeout;
        public AudioClip audioClip;
        [Tooltip("What appears. Empty: figureKey is used.")] public GameObject vfxPrefab;
        [Tooltip("A MonsterBody key such as s-peeker. Empty: nothing appears.")] public string figureKey;
        [Tooltip("How long it may be looked at before it is gone.")] public float figureSeconds = 0.6f;
        [Tooltip("How long reactions are measured.")] public float windowSeconds = 5f;
        [TextArea] public string committeeComment;
        [Tooltip("Said instead when the player was startled.")] [TextArea] public string startledComment;
    }
}
