using UnityEngine;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;
using System.Collections.Generic;
using System.Linq;

public class AnchorMap : MonoBehaviour
{
    [System.Serializable]
    public class AnchorEntry
    {
        public string id;
        public string type;
        public string name;
        public Vector3 position;
        public Quaternion rotation;
        public Vector3 scale = Vector3.one;
        public string trackableId;
        public ARAnchor arAnchor;
    }

    private Dictionary<string, AnchorEntry> anchors = new Dictionary<string, AnchorEntry>();
    private ARAnchorManager anchorManager;
    private int currentVersion = 0;

    public int Version => currentVersion;
    public IReadOnlyDictionary<string, AnchorEntry> Anchors => anchors;

    private void Awake()
    {
        anchorManager = FindObjectOfType<ARAnchorManager>();
        if (anchorManager == null)
        {
            Debug.LogError("[AnchorMap] No ARAnchorManager found in scene");
        }
    }

    public void LoadAnchorMap(AnchorMapData data)
    {
        ClearAnchors();
        currentVersion = data.version;

        foreach (var anchorData in data.anchors)
        {
            CreateAnchorFromData(anchorData);
        }

        Debug.Log($"[AnchorMap] Loaded anchor map v{currentVersion} with {anchors.Count} anchors");
    }

    private async void CreateAnchorFromData(AnchorData data)
    {
        if (anchorManager == null) return;

        var pose = new Pose(
            new Vector3(data.position.x, data.position.y, data.position.z),
            new Quaternion(data.rotation.x, data.rotation.y, data.rotation.z, data.rotation.w)
        );

        ARAnchor arAnchor = null;

        if (!string.IsNullOrEmpty(data.trackableId))
        {
            var trackableId = new TrackableId(data.trackableId);
            var existingTrackable = anchorManager.GetAnchor(trackableId);
            if (existingTrackable != null)
            {
                arAnchor = existingTrackable;
                arAnchor.transform.SetPositionAndRotation(pose.position, pose.rotation);
            }
        }

        if (arAnchor == null)
        {
            arAnchor = anchorManager.AddAnchor(pose);
        }

        if (arAnchor != null)
        {
            var entry = new AnchorEntry
            {
                id = data.id,
                type = data.type,
                name = data.name,
                position = pose.position,
                rotation = pose.rotation,
                scale = new Vector3(data.scale.x, data.scale.y, data.scale.z),
                trackableId = arAnchor.trackableId.ToString(),
                arAnchor = arAnchor
            };

            anchors[data.id] = entry;
            arAnchor.transform.localScale = entry.scale;
        }
    }

    public AnchorData[] GetAnchorDataArray()
    {
        return anchors.Values.Select(e => new AnchorData
        {
            id = e.id,
            type = e.type,
            name = e.name,
            position = new Vector3Data { x = e.position.x, y = e.position.y, z = e.position.z },
            rotation = new QuaternionData { x = e.rotation.x, y = e.rotation.y, z = e.rotation.z, w = e.rotation.w },
            scale = new Vector3Data { x = e.scale.x, y = e.scale.y, z = e.scale.z },
            trackableId = e.trackableId
        }).ToArray();
    }

    public AnchorEntry GetAnchor(string id)
    {
        anchors.TryGetValue(id, out var entry);
        return entry;
    }

    public bool TryGetAnchor(string id, out AnchorEntry entry)
    {
        return anchors.TryGetValue(id, out entry);
    }

    public void ClearAnchors()
    {
        foreach (var entry in anchors.Values)
        {
            if (entry.arAnchor != null && anchorManager != null)
            {
                anchorManager.RemoveAnchor(entry.arAnchor);
            }
        }
        anchors.Clear();
    }

    public async void RelocalizeAnchors()
    {
        if (anchorManager == null) return;

        foreach (var entry in anchors.Values)
        {
            if (!string.IsNullOrEmpty(entry.trackableId))
            {
                var trackableId = new TrackableId(entry.trackableId);
                var existingTrackable = anchorManager.GetAnchor(trackableId);
                if (existingTrackable != null)
                {
                    entry.arAnchor = existingTrackable;
                    entry.trackableId = existingTrackable.trackableId.ToString();
                    Debug.Log($"[AnchorMap] Relocalized anchor {entry.id} using trackableId {entry.trackableId}");
                }
            }
        }
    }

    public void UpdateAnchorTransform(string id, Pose newPose)
    {
        if (anchors.TryGetValue(id, out var entry) && entry.arAnchor != null)
        {
            entry.arAnchor.transform.SetPositionAndRotation(newPose.position, newPose.rotation);
            entry.position = newPose.position;
            entry.rotation = newPose.rotation;
        }
    }

    public void SetAnchorScale(string id, Vector3 scale)
    {
        if (anchors.TryGetValue(id, out var entry) && entry.arAnchor != null)
        {
            entry.arAnchor.transform.localScale = scale;
            entry.scale = scale;
        }
    }
}