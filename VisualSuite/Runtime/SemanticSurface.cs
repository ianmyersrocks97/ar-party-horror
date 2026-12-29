using UnityEngine;

namespace Haunt.VisualSuite
{
    /// <summary>Overrides importer names. A value of zero uses automatic matching.</summary>
    [DisallowMultipleComponent]
    public sealed class SemanticSurface : MonoBehaviour
    {
        [Range(0, 300)] public int CatalogNumber;
        [Tooltip("One-based numbers per material slot. A zero uses the renderer default.")]
        public int[] MaterialNumbers;
        public bool PreserveTexture;
        internal int ForSlot(int slot) =>
            MaterialNumbers != null && slot >= 0 && slot < MaterialNumbers.Length && MaterialNumbers[slot] != 0
                ? MaterialNumbers[slot] : CatalogNumber;
    }
}
