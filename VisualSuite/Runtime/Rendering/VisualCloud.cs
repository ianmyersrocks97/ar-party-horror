using UnityEngine;

namespace Haunt.VisualSuite
{
    [DisallowMultipleComponent]
    [AddComponentMenu("Rendering/Haunt Visual Cloud")]
    public sealed class VisualCloud : MonoBehaviour
    {
        [Tooltip("Cloud bank width, height, and thickness in local world units.")]
        public Vector3 Size = new Vector3(12f, 5f, 5f);
        public Color Tint = new Color(.84f, .88f, 1f);
        [Range(0f, 1f)] public float Density = .85f;
        [Min(0f)] public float Drift = .08f;

        internal Matrix4x4 Matrix(float seconds)
        {
            Vector3 driftOffset = transform.right * (Mathf.Sin(seconds * .21f) * Drift);
            return Matrix4x4.TRS(transform.position + driftOffset, transform.rotation,
                Vector3.Scale(transform.lossyScale, Size));
        }
    }
}
