using UnityEngine;

namespace Haunt.VisualSuite
{
    public sealed partial class WizardActions
    {
        private static readonly Color Glove = new Color(.43f, .39f, .66f);
        private static readonly Color Knuckle = new Color(.77f, .78f, 1f);
        private static readonly Vector3[] RestPose =
        {
            new Vector3(0, -.092f), new Vector3(-.055f, -.038f), new Vector3(-.075f, -.010f), new Vector3(-.099f, .012f), new Vector3(-.128f, .036f),
            new Vector3(-.061f, .04f), new Vector3(-.071f, .082f), new Vector3(-.081f, .119f), new Vector3(-.091f, .156f),
            new Vector3(-.023f, .047f), new Vector3(-.021f, .086f), new Vector3(-.017f, .131f), new Vector3(-.016f, .168f),
            new Vector3(.022f, .045f), new Vector3(.028f, .076f), new Vector3(.042f, .112f), new Vector3(.052f, .143f),
            new Vector3(.056f, .033f), new Vector3(.076f, .071f), new Vector3(.089f, .096f), new Vector3(.103f, .113f)
        };
        private readonly Transform[] fingerSegments = new Transform[15];
        private readonly Transform[] fingerTips = new Transform[5];
        private readonly Vector3[] localBones = new Vector3[WizardHand.LandmarkCount];
        private ToolModel handModel;
        private MeshRenderer fingerRibbon;
        private Mesh ribbonMesh;
        private Vector3[] ribbonVertices;
        private Vector3 handVelocity, handRecoil;
        private static readonly Color Leather = new Color(.14f, .12f, .27f);
        private static readonly Color Binding = new Color(.96f, .71f, .39f);
        private float grip, fingerKick;
        private WizardTool selectedTool;
        private bool handDetailHigh;

        private sealed class ToolModel
        {
            public Transform Palm, Shell, Wand, Hammer, WandTip, HammerTip;
        }

        public WizardTool Tool => selectedTool;

        public void SetTool(WizardTool tool)
        {
            if (tool < WizardTool.Palm || tool > WizardTool.Hammer)
                return;
            selectedTool = tool;
            if (handModel != null)
                DisplayTool();
        }

        private void StepHand(float delta)
        {
            Ray ray = Aim();
            Camera view = View;
            Quaternion rotation = view ? view.transform.rotation : transform.rotation;
            bool tracked = Tracking && view;
            Vector3 position = tracked ? Project(view, hand.Palm) :
                view ? view.ViewportToWorldPoint(new Vector3(.754f, .276f, handDistance)) : ray.GetPoint(handDistance);
            Vector3 offset = rotation * new Vector3(0f, Mathf.Sin(clock * 3.4f) * .013f, 0f);
            if (handModel != null && handDetailHigh != High)
            {
                WizardVisuals.Destroy(handModel.Palm.gameObject);
                WizardVisuals.Destroy(fingerRibbon.gameObject);
                ClearHandModel();
            }
            if (!tracked) rotation *= Quaternion.Euler(38f, -13f, -7f);
            if (handModel == null) CreateHand(position, rotation);
            Transform palm = handModel.Palm;
            if ((palm.position - position).sqrMagnitude > 1f) { palm.position = position; handVelocity = Vector3.zero; }
            handRecoil = Vector3.Lerp(handRecoil, Vector3.zero, 1f - Mathf.Exp(-17f * delta));
            palm.position = Vector3.SmoothDamp(palm.position, position + offset + handRecoil, ref handVelocity, .085f, 8f, delta);

            if (tracked)
            {
                Vector3 wristUp = Project(view, hand[9]) - Project(view, hand[0]);
                wristUp = Vector3.ProjectOnPlane(wristUp, view.transform.forward);
                if (wristUp.sqrMagnitude > .000001f)
                    rotation = Quaternion.LookRotation(view.transform.forward, wristUp);
            }
            palm.rotation = Quaternion.Slerp(palm.rotation, rotation, 1f - Mathf.Exp(-20f * delta));

            Quaternion inverse = Quaternion.Inverse(palm.rotation);
            for (int i = 0; i < localBones.Length; i++)
                localBones[i] = tracked ? inverse * (Project(view, hand[i]) - position) : RestPose[i];
            // The armored back follows the actual wrist and knuckles. Joint lengths
            // stay independent so fingers can bend at all 21 sampled landmarks.
            Vector3 wrist = localBones[0];
            Vector3 knuckles = (localBones[5]+localBones[9]+localBones[13]+localBones[17])*.25f;
            float height = Mathf.Max(.045f, Vector3.Distance(wrist, knuckles));
            float span = Mathf.Max(.041f, Vector3.Distance(localBones[5],localBones[17]));
            Vector3 scale = new Vector3(span/.117f, height/.135f, (height+span)/.252f);
            Transform shell = handModel.Shell;
            shell.localScale = scale;
            shell.localPosition = (wrist + knuckles)*.5f + Vector3.up * .022f * scale.y;
            shell.localRotation = Quaternion.FromToRotation(Vector3.up, (knuckles-wrist).normalized);
            float pressure = selectedTool != WizardTool.Palm ? 1 : charge ? .52f : 0;
            grip = Mathf.Lerp(grip, pressure, 1 - Mathf.Exp(-21f * delta));
            fingerKick *= Mathf.Exp(-12f * delta);
            for (int finger = 0; finger < 5; finger++)
            {
                int rootIndex = 1 + finger * 4;
                for (int joint = 0; joint < 3; joint++)
                {
                    int index = rootIndex + joint;
                    float width = Mathf.Lerp(.033f, .022f, joint * .5f) * scale.z;
                    if (!tracked)
                    {
                        float t = (joint + 1f) / 3f;
                        Vector3 flat = RestPose[index+1];
                        Vector3 curled = finger == 0
                            ? new Vector3(-.091f+.042f*t, -.026f+.095f*t, .02f+.015f*t)
                            : new Vector3(flat.x*.78f, RestPose[rootIndex].y + .021f*Mathf.Sin(t*Mathf.PI) - .027f*t*t,
                                .083f*t + .021f*Mathf.Sin(t*Mathf.PI));
                        flat.z += (finger == 0 ? -.025f : .022f) * t*t;
                        flat.y += .004f * t * Mathf.Sin(clock*2.3f+finger);
                        localBones[index+1] = Vector3.Lerp(flat, curled, grip);
                    }
                    // Release follows the measured joints with a short kick at each distal joint.
                    float fraction = (joint+1f) / 3f;
                    localBones[index+1].z -= fingerKick * fraction * fraction * .056f * scale.z;
                    Transform segment = fingerSegments[finger * 3 + joint];
                    WizardVisuals.Segment(segment, localBones[index], localBones[index+1], width);
                    var extent = segment.localScale;
                    extent.y += width * .55f;
                    segment.localScale = extent;
                }
                fingerTips[finger].localPosition = localBones[rootIndex + 3];
                fingerTips[finger].localScale = Vector3.one * (.021f * scale.z);
            }
            WizardSurfaceHit hit = default;
            bool show = buildEnabled && !charge && FindSurface(ray, out hit);
            fingerRibbon.enabled = show;
            if (show)
            {
                Vector3 start = selectedTool == WizardTool.Wand ? handModel.WandTip.position :
                    selectedTool == WizardTool.Hammer ? handModel.HammerTip.position : fingerTips[1].position;
                Vector3 second = selectedTool == WizardTool.Palm ? fingerTips[2].position : start;
                UpdateRibbon(start, second, hit.Point + hit.Normal * .014f, view);
            }
        }

        private void CreateHand(Vector3 position, Quaternion rotation)
        {
            handDetailHigh = High;
            handModel = new ToolModel { Palm = visuals.Group("Floating articulated wizard palm", handRoot) };
            Transform palm = handModel.Palm;
            palm.SetPositionAndRotation(position, rotation);
            Transform shell = handModel.Shell = visuals.Group("Fitted spell glove", palm);
            void Part(string label, Vector3 center, Vector3 extent, Color color, bool outline = true, bool ring = false)
                => visuals.GlovePart(label, shell, center, extent, color, outline, ring);

            Part("Supple glove", new Vector3(0,-.018f), new Vector3(.169f,.181f,.065f), Glove);
            Part("Pale palm plate", new Vector3(0,-.002f,-.018f), new Vector3(.157f,.125f,.051f), Knuckle);
            Part("Knuckle binding", new Vector3(-.002f,.037f,-.014f), new Vector3(.158f,.037f,.073f), Glove);
            Part("Wrist leather", new Vector3(0,-.086f), new Vector3(.133f,.084f,.10f), Leather);
            Part("Detached wrist cuff", new Vector3(0,-.114f), new Vector3(.158f,.045f,.12f), Glove, true, true);
            Part("Gilt cuff", new Vector3(0,-.128f), new Vector3(.164f,.013f,.129f), Binding, false, true);
            Part("Arcane seam", new Vector3(0,-.137f), new Vector3(.139f,.008f,.105f), WizardVisuals.Cyan, false, true);
            Part("Shadow inside cuff", new Vector3(0,-.118f), new Vector3(.122f,.019f,.095f), Leather, false);
            var jewel = visuals.Solid("Diamond bezel", shell, new Vector3(0,-.003f,-.045f),
                new Vector3(.041f,.041f,.006f), Binding, false);
            jewel.transform.localRotation = Quaternion.Euler(0,0,45);
            visuals.Solid("Runestone", shell, new Vector3(0,-.003f,-.052f),
                new Vector3(.029f,.029f,.012f), WizardVisuals.Cyan, false).transform.localRotation = jewel.transform.localRotation;
            for (int finger = 0; finger < 5; finger++)
            {
                for (int joint = 0; joint < 3; joint++)
                    fingerSegments[finger * 3 + joint] = visuals.GlovePart("Articulated finger joint",
                        palm, Vector3.zero, Vector3.one, joint == 0 ? Glove : Knuckle, High).transform;
                fingerTips[finger] = visuals.Solid("Glowing finger cap", palm, Vector3.zero,
                    Vector3.one * .021f, finger == 1 ? WizardVisuals.Cyan : Knuckle, High, true).transform;
            }
            Transform wand = handModel.Wand = visuals.Group("Amethyst wand", shell);
            wand.localPosition = new Vector3(.007f, .019f, .037f);
            wand.localRotation = Quaternion.Euler(-18f, 4f, 39f);
            visuals.GlovePart("Woven wand grip", wand, new Vector3(0,-.009f),
                new Vector3(.037f,.165f,.037f), Leather);
            visuals.GlovePart("Amethyst shaft", wand, new Vector3(0,.141f),
                new Vector3(.025f,.219f,.025f), new Color(.38f,.26f,.63f));
            for (int i=0;i<4;i++) visuals.GlovePart("Brass ferrule", wand, new Vector3(0,.025f+i*.058f),
                new Vector3(.034f-i*.002f,.015f,.034f-i*.002f), Binding, false, true);
            handModel.WandTip = visuals.Solid("Crystal wand head", wand, new Vector3(0,.267f),
                new Vector3(.058f,.096f,.058f), WizardVisuals.Cyan, true, true).transform;

            Transform hammer = handModel.Hammer = visuals.Group("Rune hammer", shell);
            hammer.localPosition = new Vector3(.012f,.025f,.032f);
            hammer.localRotation = Quaternion.Euler(-16f, 5f, 26f);
            visuals.GlovePart("Hammer grip", hammer, new Vector3(0,.045f),
                new Vector3(.048f,.279f,.048f), new Color(.26f,.16f,.18f));
            visuals.Solid("Bright metal hammer head", hammer, new Vector3(0,.175f),
                new Vector3(.19f,.088f,.094f), Glove);
            for(int i=-1;i<2;i+=2) visuals.Solid("Gilt striking face", hammer, new Vector3(i*.094f,.175f),
                new Vector3(.028f,.096f,.096f), Binding);
            handModel.HammerTip = visuals.Solid("Hammer face rune", hammer, new Vector3(0,.175f,-.049f),
                new Vector3(.042f,.042f,.011f), WizardVisuals.Cyan, false).transform;
            handModel.HammerTip.localRotation = Quaternion.Euler(0,0,45f);
            DisplayTool();
            fingerRibbon = visuals.Ribbon(handRoot, out ribbonMesh);
        }

        private void DisplayTool()
        {
            handModel.Wand.gameObject.SetActive(selectedTool == WizardTool.Wand);
            handModel.Hammer.gameObject.SetActive(selectedTool == WizardTool.Hammer);
        }

        private Vector3 Project(Camera view, Vector3 landmark)
        {
            float depth = handDistance + Mathf.Clamp((landmark.z - hand.Palm.z) * .75f, -.10f, .10f);
            return view.ViewportToWorldPoint(new Vector3(landmark.x, 1f - landmark.y, depth));
        }

        // One dynamic draw holds several independently curved, UV-scrolling strands.
        private void UpdateRibbon(Vector3 start, Vector3 second, Vector3 end, Camera view)
        {
            int segments = High ? 40 : 18, strands = High ? 5 : 3;
            int count = (segments+1)*2;
            if (ribbonVertices == null || ribbonVertices.Length != count*strands)
            {
                ribbonVertices = new Vector3[count*strands];
                var uv = new Vector2[ribbonVertices.Length];
                var triangles = new int[segments * 6 * strands];
                for (int lane = 0; lane < strands; lane++)
                for (int i = 0; i <= segments; i++)
                {
                    int vertex = lane*count + i*2;
                    float t = (float)i / segments;
                    uv[vertex] = new Vector2(t, 0f);
                    uv[vertex + 1] = new Vector2(t, 1f);
                    if (i == segments) continue;
                    int tri = (lane*segments+i)*6;
                    triangles[tri] = vertex;
                    triangles[tri+1] = vertex+2;
                    triangles[tri+2] = vertex+1;
                    triangles[tri+3] = vertex+1;
                    triangles[tri+4] = vertex+2;
                    triangles[tri+5] = vertex+3;
                }
                ribbonMesh.Clear();
                ribbonMesh.vertices = ribbonVertices;
                ribbonMesh.uv = uv;
                ribbonMesh.triangles = triangles;
            }
            Vector3 eye = view ? view.transform.position : transform.position;
            Vector3 up = view ? view.transform.up : Vector3.up;
            Vector3 right = view ? view.transform.right : Vector3.right;
            for (int lane=0;lane<strands;lane++)
            {
                Vector3 origin = lane%2==0 ? start : second;
                float spread = lane - (strands-1)*.5f;
                float span = Mathf.Clamp(Vector3.Distance(end, origin), .1f, 10f);
                Vector3 control = Vector3.Lerp(origin, end, .31f) + up*(span*(.16f+spread*.016f))
                    + right*(spread * .022f*span);
                for(int i=0; i<=segments; i++)
                {
                    float t = i/(float)segments;
                    float u = t*t;
                    float swell = 4f*u*(1f-u);
                    Vector3 wave = (right * Mathf.Sin(u*7f + lane*2f - clock*2f)
                        + up * Mathf.Sin(u*9f + lane*2.2f - clock*2.8f)) * (swell * .0045f * span);
                    Vector3 a = Vector3.Lerp(origin, control, u);
                    Vector3 b = Vector3.Lerp(control, end, u);
                    Vector3 p = Vector3.Lerp(a,b,u) + wave;
                    Vector3 across = Vector3.Cross(b-a, eye-p);
                    if (across.sqrMagnitude < .0000001f) across = right;
                    float width = (.006f + swell * span * .009f + u*.012f) * (1f + .15f * spread);
                    across = across.normalized * width;
                    int k = lane*count + i*2;
                    ribbonVertices[k] = fingerRibbon.transform.InverseTransformPoint(p-across);
                    ribbonVertices[k+1] = fingerRibbon.transform.InverseTransformPoint(p+across);
                }
            }
            ribbonMesh.vertices = ribbonVertices;
            ribbonMesh.RecalculateBounds();
            visuals.Set(fingerRibbon, WizardVisuals.Cyan, .91f, 0f, clock);
        }

        private void ClearHandModel()
        {
            if (ribbonMesh && visuals != null)
                visuals.Release(ribbonMesh);
            handModel = null;
            fingerRibbon = null;
            ribbonMesh = null;
            ribbonVertices = null;
            handVelocity = handRecoil = Vector3.zero;
            grip = fingerKick = 0f;
        }
    }
}
