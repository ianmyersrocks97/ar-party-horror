using System.Collections.Generic;
using UnityEngine;

namespace Haunt.VisualSuite
{
    public sealed partial class WizardActions
    {
        private static readonly Color Oak = new Color(.55f, .28f, .13f);
        private static readonly Color GoldOak = new Color(.75f, .43f, .19f);
        private static readonly Color DarkOak = new Color(.29f, .15f, .09f);
        private static readonly Color PalePlaster = new Color(.8f, .71f, .58f);
        private static readonly Color Slate = new Color(.42f, .44f, .53f);

        private readonly Dictionary<SurfaceCell, BuildAnchor> structures = new Dictionary<SurfaceCell, BuildAnchor>();
        private readonly List<BuildAnchor> anchoredObjects = new List<BuildAnchor>();
        private readonly List<BuildEdit> buildHistory = new List<BuildEdit>();
        private Transform ghost, placedRoot;
        private Transform CompletedWork => placedRoot ? placedRoot : (placedRoot = visuals.Group("Wizard builds", root));
        public int UndoCount => buildHistory.Count;
        private WizardPlacement placement;
        private WizardSurfaceHit ghostSurface;
        private bool ghostValid;

        private sealed class BuildAnchor
        {
            public Transform Piece, Target;
            public Vector3 LocalPosition;
            public Quaternion LocalRotation;
        }

        private readonly struct SurfaceCell : System.IEquatable<SurfaceCell>
        {
            private readonly int x, y, z;
            private readonly Transform target;

            public SurfaceCell(Vector3 point, Transform target)
            {
                x = Mathf.RoundToInt(point.x * 2f);
                y = Mathf.RoundToInt(point.y * 2f);
                z = Mathf.RoundToInt(point.z * 2f);
                this.target = target;
            }

            public bool Equals(SurfaceCell other) => x == other.x && y == other.y && z == other.z && ReferenceEquals(target, other.target);
            public override bool Equals(object other) => other is SurfaceCell cell && Equals(cell);
            public override int GetHashCode() => unchecked(((x * 397 ^ y) * 397 ^ z) * 397 ^
                (ReferenceEquals(target, null) ? 0 : System.Runtime.CompilerServices.RuntimeHelpers.GetHashCode(target)));
        }

        private sealed class BuildEdit
        {
            public SurfaceCell? Cell;
            public BuildAnchor Created, Previous;
        }

        public bool SelectSurface(Ray ray)
        {
            if (!buildEnabled || !CanAct())
                return false;
            SetAimRay(ray);
            if (!FindSurface(ray, out WizardSurfaceHit surface))
            {
                SelectedSurface = null;
                return false;
            }
            SelectedSurface = surface;
            return true;
        }

        public bool SelectSurface() => SelectSurface(Aim());

        public bool PreviewPlacement(WizardPlacement kind)
        {
            if (!buildEnabled || !CanAct() || kind < WizardPlacement.CurvedStairs || kind > WizardPlacement.Table)
                return false;
            CancelPlacement();
            placement = kind;
            ghost = visuals.Group("Ghost " + kind, buildRoot);
            MakePlacement(ghost, kind, true);
            StepPlacement();
            return true;
        }

        public bool ConfirmPlacement()
        {
            if (!buildEnabled || !CanAct() || !ghost)
                return false;
            StepPlacement();
            if (!ghostValid)
                return false;
            Transform piece = visuals.Group("Placed " + placement, CompletedWork);
            piece.SetPositionAndRotation(ghost.position, ghost.rotation);
            MakePlacement(piece, placement, false);
            Remember(new BuildEdit { Created = Attach(piece, ghostSurface.Target) });
            Vector3 point = piece.position;
            Vector3 normal = ghostSurface.Normal;
            CancelPlacement();
            visuals.Pulse(buildRoot, point, normal, 1.5f, .36f, WizardVisuals.Cyan, clock);
            visuals.Burst(buildRoot, point + normal * .07f, normal, High, .64f, WizardVisuals.Cyan, clock);
            SignalImpact(point);
            return true;
        }

        public void CancelPlacement()
        {
            if (ghost)
            {
                ghost.gameObject.SetActive(false);
                WizardVisuals.Destroy(ghost.gameObject);
            }
            ghost = null;
            ghostValid = false;
        }

        public bool ApplySurface(WizardStructure material)
        {
            if (!buildEnabled || !CanAct() || material < WizardStructure.KingPostTruss || material > WizardStructure.Stone)
                return false;
            if (!SelectedSurface.HasValue && !SelectSurface())
                return false;
            WizardSurfaceHit surface = SelectedSurface.Value;
            bool upright = Mathf.Abs(surface.Normal.y) < .6f;
            Quaternion rotation = upright ? Quaternion.LookRotation(surface.Normal, Vector3.up)
                : Quaternion.FromToRotation(Vector3.forward, surface.Normal);
            Vector3 point = Snap(surface, rotation, .5f) + surface.Normal * .018f;
            Transform target = surface.Target;
            Vector3 cellPoint = target ? target.InverseTransformPoint(point) : point;
            var cell = new SurfaceCell(cellPoint, target);
            structures.TryGetValue(cell, out BuildAnchor prior);
            if (prior != null && prior.Piece)
                prior.Piece.gameObject.SetActive(false);

            Transform patch = visuals.Group("Structural " + material, CompletedWork);
            patch.SetPositionAndRotation(point, rotation);
            MakeStructure(patch, material);
            BuildAnchor created = Attach(patch, target);
            structures[cell] = created;
            Remember(new BuildEdit { Cell = cell, Created = created, Previous = prior });
            visuals.Pulse(buildRoot, point, surface.Normal, 1.75f, .40f, WizardVisuals.Gold, clock);
            visuals.Burst(buildRoot, point + surface.Normal * .09f, surface.Normal, High, .66f, WizardVisuals.Gold, clock);
            SignalImpact(point);
            return true;
        }

        public bool Undo()
        {
            if (!buildEnabled || !CanAct() || buildHistory.Count == 0)
                return false;
            int last = buildHistory.Count - 1;
            BuildEdit edit = buildHistory[last];
            buildHistory.RemoveAt(last);
            Vector3 point = edit.Created.Piece ? edit.Created.Piece.position : transform.position;
            Remove(edit.Created);
            if (edit.Cell.HasValue)
            {
                if (edit.Previous != null && edit.Previous.Piece)
                {
                    edit.Previous.Piece.gameObject.SetActive(true);
                    structures[edit.Cell.Value] = edit.Previous;
                }
                else
                    structures.Remove(edit.Cell.Value);
            }
            visuals.Pulse(buildRoot, point, Vector3.up, 1.05f, .28f, WizardVisuals.Violet, clock);
            return true;
        }

        private void StepPlacement()
        {
            foreach (BuildAnchor anchor in anchoredObjects)
            {
                if (anchor.Piece && anchor.Target)
                {
                    anchor.Piece.SetPositionAndRotation(anchor.Target.TransformPoint(anchor.LocalPosition),
                        anchor.Target.rotation * anchor.LocalRotation);
                }
            }
            if (!ghost)
                return;
            Ray ray = Aim();
            ghostValid = FindSurface(ray, out ghostSurface);
            if (ghostValid && placement != WizardPlacement.Wall && ghostSurface.Normal.y <= .57f)
            {
                // A floor ray often clips the riser of a thin paver. Only use the
                // top face on that same object, never a neighbouring wall/AR plane.
                Vector3 start = ghostSurface.Point - ghostSurface.Normal * .035f + Vector3.up * .14f;
                RaycastHit upper = default;
                ghostValid = ghostSurface.Target && Mathf.Abs(ghostSurface.Normal.y) < .12f &&
                    Physics.Raycast(start, Vector3.down, out upper, .141f, surfaceLayers,
                        QueryTriggerInteraction.Ignore) && upper.collider.transform == ghostSurface.Target &&
                    upper.normal.y > .75f && upper.point.y - ghostSurface.Point.y <= .10f;
                if (ghostValid)
                    ghostSurface = new WizardSurfaceHit(upper.point, upper.normal, upper.collider.transform);
            }
            ghost.gameObject.SetActive(ghostValid);
            if (!ghostValid)
                return;
            bool upright = Mathf.Abs(ghostSurface.Normal.y) < .57f;
            Vector3 up = upright ? Vector3.up : ghostSurface.Normal;
            Vector3 forward = upright ? ghostSurface.Normal : Vector3.ProjectOnPlane(ray.direction, up);
            if (forward.sqrMagnitude < .01f)
                forward = Vector3.ProjectOnPlane(View ? View.transform.forward : Vector3.forward, up);
            if (forward.sqrMagnitude < .01f)
                forward = Vector3.ProjectOnPlane(Vector3.right, up);
            Quaternion rotation = Quaternion.LookRotation(forward, up);
            if (!upright)
            {
                Vector3 compass = Vector3.ProjectOnPlane(Vector3.forward, up);
                if (compass.sqrMagnitude < .01f)
                    compass = Vector3.ProjectOnPlane(Vector3.right, up);
                float angle = Vector3.SignedAngle(compass, forward, up);
                rotation = Quaternion.AngleAxis(Mathf.Round(angle / 15f) * 15f, up) * Quaternion.LookRotation(compass, up);
            }
            Quaternion snapPlane = upright ? rotation : Quaternion.LookRotation(up, rotation * Vector3.forward);
            Vector3 point = Snap(ghostSurface, snapPlane, .25f);
            if (upright)
            {
                point += ghostSurface.Normal * .13f;
                point -= Vector3.up * .8f;
            }
            ghost.SetPositionAndRotation(point, rotation);
        }

        private static Vector3 Snap(WizardSurfaceHit surface, Quaternion plane, float spacing)
        {
            Vector3 origin = surface.Target ? surface.Target.position : Vector3.zero;
            Vector3 projected = Quaternion.Inverse(plane) * (surface.Point - origin);
            projected.x = Mathf.Round(projected.x / spacing) * spacing;
            projected.y = Mathf.Round(projected.y / spacing) * spacing;
            return origin + plane * projected;
        }

        private BuildAnchor Attach(Transform piece, Transform target)
        {
            var anchor = new BuildAnchor { Piece = piece, Target = target };
            if (target)
            {
                anchor.LocalPosition = target.InverseTransformPoint(piece.position);
                anchor.LocalRotation = Quaternion.Inverse(target.rotation) * piece.rotation;
            }
            anchoredObjects.Add(anchor);
            return anchor;
        }

        private void Remember(BuildEdit edit)
        {
            const int historyLimit = 24;
            if (buildHistory.Count == historyLimit)
            {
                BuildAnchor previous = buildHistory[0].Previous;
                if (previous != null)
                    Remove(previous);
                buildHistory.RemoveAt(0);
            }
            buildHistory.Add(edit);
        }

        private void Remove(BuildAnchor anchor)
        {
            anchoredObjects.Remove(anchor);
            if (!anchor.Piece)
                return;
            anchor.Piece.gameObject.SetActive(false);
            WizardVisuals.Destroy(anchor.Piece.gameObject);
            if (anchoredObjects.Count == 0 && placedRoot)
            {
                WizardVisuals.Destroy(placedRoot.gameObject);
                placedRoot = null;
            }
        }

        private void MakeStructure(Transform patch, WizardStructure material)
        {
            switch (material)
            {
                case WizardStructure.KingPostTruss:
                    Vector3 left = new Vector3(-.60f, -.43f, .08f);
                    Vector3 right = new Vector3(.60f, -.43f, .08f);
                    Vector3 apex = new Vector3(0f, .54f, .08f);
                    visuals.Beam("Horizontal tie beam", patch, left, right, .105f, DarkOak, false);
                    visuals.Beam("Left principal rafter", patch, left, apex, .09f, GoldOak, false);
                    visuals.Beam("Right principal rafter", patch, right, apex, .09f, GoldOak, false);
                    visuals.Beam("King post", patch, new Vector3(0f, -.43f, .08f), apex, .10f, Oak, false);
                    visuals.Beam("Left truss strut", patch, new Vector3(0f, -.33f, .08f),
                        Vector3.Lerp(left, apex, .49f), .054f, GoldOak, false);
                    visuals.Beam("Right truss strut", patch, new Vector3(0f, -.33f, .08f),
                        Vector3.Lerp(right, apex, .49f), .054f, GoldOak, false);
                    break;
                case WizardStructure.Timber:
                    for (int i = 0; i < 7; i++)
                        Box(patch, "Canted timber board", new Vector3((i - 3) * .158f, 0f, .046f),
                            new Vector3(.151f, 1.02f, .083f), Color.Lerp(Oak, GoldOak, (i % 3) * .22f), false, false);
                    Box(patch, "Dark timber lintel", new Vector3(0f, .44f, .11f), new Vector3(1.18f, .1f, .09f), DarkOak, false, false);
                    break;
                case WizardStructure.Plaster:
                    Box(patch, "Lime plaster", new Vector3(0f, 0f, .035f),
                        new Vector3(1.12f, 1.03f, .06f), PalePlaster, false, false);
                    Box(patch, "Weathered plaster skirting", new Vector3(0f, -.46f, .075f),
                        new Vector3(1.14f, .105f, .049f), new Color(.61f, .51f, .40f), false, false);
                    break;
                case WizardStructure.Stone:
                    Box(patch, "Recessed masonry mortar", new Vector3(0f, 0f, .025f),
                        new Vector3(1.1f, 1.04f, .042f), new Color(.21f, .21f, .26f), false, false);
                    for (int row = 0; row < 5; row++)
                    {
                        for (int column = 0; column < 4; column++)
                        {
                            float x = (column - 1.5f) * .27f + (row % 2 == 0 ? -.035f : .035f);
                            Color stone = Color.Lerp(Slate, new Color(.62f, .56f, .53f), ((row + column * 2) % 6) / 7f);
                            Box(patch, "Rough masonry block", new Vector3(x, (row - 2) * .20f, .055f),
                                new Vector3(.26f, .186f, .09f), stone, false, false);
                        }
                    }
                    break;
            }
        }

        private void MakePlacement(Transform piece, WizardPlacement kind, bool preview)
        {
            if (kind == WizardPlacement.CurvedStairs)
            {
                for (int step = 0; step < 8; step++)
                {
                    float angle = step * .23f;
                    float height = .15f * (step + 1);
                    Vector3 center = new Vector3(Mathf.Cos(angle) * .86f - .86f, height * .5f, Mathf.Sin(angle) * .86f);
                    Transform tread = Box(piece, "Curved stair tread", center,
                        new Vector3(.71f, height, .232f), step % 2 == 0 ? Oak : GoldOak, preview, true);
                    tread.localRotation = Quaternion.AngleAxis(angle * Mathf.Rad2Deg, Vector3.up);
                }
                return;
            }
            if (kind == WizardPlacement.Chair)
            {
                Box(piece, "Chair seat", new Vector3(0f, .46f), new Vector3(.53f, .085f, .49f), GoldOak, preview, true);
                for (int side = -1; side <= 1; side += 2)
                {
                    for (int depth = -1; depth <= 1; depth += 2)
                        Box(piece, "Chair square leg", new Vector3(side * .20f, .222f, depth * .19f),
                            new Vector3(.067f, .444f, .067f), DarkOak, preview, false);
                    Box(piece, "Chair back upright", new Vector3(side * .205f, .695f, .202f),
                        new Vector3(.067f, .47f, .067f), Oak, preview, false);
                }
                Box(piece, "Chair top rail", new Vector3(0f, .88f, .205f), new Vector3(.49f, .112f, .069f),
                    GoldOak, preview, true);
                return;
            }
            if (kind == WizardPlacement.Table)
            {
                for (int plank = -1; plank <= 1; plank++)
                    Box(piece, "Table plank", new Vector3(0f, .78f, plank * .267f),
                        new Vector3(1.36f, .078f, .258f), plank == 0 ? GoldOak : Oak, preview, true);
                for (int side = -1; side <= 1; side += 2)
                {
                    for (int end = -1; end <= 1; end += 2)
                        Box(piece, "Table leg", new Vector3(side * .535f, .37f, end * .285f),
                            new Vector3(.085f, .74f, .085f), DarkOak, preview, false);
                    Box(piece, "Table apron", new Vector3(0f, .675f, side * .285f),
                        new Vector3(1.11f, .14f, .055f), Oak, preview, false);
                }
                return;
            }
            Box(piece, "Plaster wall panel", new Vector3(0f, .83f), new Vector3(1.35f, 1.65f, .19f), PalePlaster, preview, true);
            Box(piece, "Wall sill", new Vector3(0f, .067f), new Vector3(1.42f, .135f, .235f), DarkOak, preview, false);
            Box(piece, "Wall timber cap", new Vector3(0f, 1.63f), new Vector3(1.42f, .135f, .235f), Oak, preview, false);
            for (int side = -1; side <= 1; side += 2)
                Box(piece, "Wall side post", new Vector3(.64f * side, .84f), new Vector3(.13f, 1.55f, .238f), Oak, preview, false);
        }

        private Transform Box(Transform root, string name, Vector3 position, Vector3 size, Color color,
            bool preview, bool collidable)
        {
            if (preview)
            {
                MeshRenderer ghostBox = visuals.Beam(name + " preview", root, position - Vector3.up * size.y / 2f,
                    position + Vector3.up * size.y / 2f, size.x, WizardVisuals.Cyan, true);
                ghostBox.transform.localScale = size;
                return ghostBox.transform;
            }
            MeshRenderer box = visuals.Solid(name, root, position, size, color, High);
            if (collidable)
                box.gameObject.AddComponent<BoxCollider>();
            return box.transform;
        }

        private void ResetPreview()
        {
            ghost = null;
            ghostValid = false;
            SelectedSurface = null;
        }

        /// <summary>Forget completed work and its undo history. Module switches only hide it.</summary>
        public void ClearConstruction()
        {
            CancelPlacement();
            if (placedRoot)
            {
                placedRoot.gameObject.SetActive(false);
                WizardVisuals.Destroy(placedRoot.gameObject);
            }
            ResetConstruction();
            if (!buildEnabled && !spellsEnabled && !flashStepEnabled)
                ReleaseVisuals();
        }

        private void ResetConstruction()
        {
            ResetPreview();
            placedRoot = null;
            buildHistory.Clear();
            structures.Clear();
            anchoredObjects.Clear();
        }
    }
}
