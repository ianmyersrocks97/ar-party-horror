#if UNITY_EDITOR
using System.IO;
using UnityEditor;
using UnityEngine;

/// <summary>Import rules for Resources/Audio: small files; loops stay packed in memory, short sounds are unpacked so they start at once.</summary>
public sealed class SoundImport : AssetPostprocessor
{
    private void OnPreprocessAudio()
    {
        if (!assetPath.StartsWith("Assets/Resources/Audio/")) return;
        var sound = (AudioImporter)assetImporter;
        string name = Path.GetFileName(assetPath);
        bool loop = name.StartsWith("bed-") || name.StartsWith("breath-") || name.StartsWith("heartbeat-");
        AudioImporterSampleSettings how = sound.defaultSampleSettings;
        how.compressionFormat = AudioCompressionFormat.Vorbis;
        how.quality = 0.5f;
        how.loadType = loop ? AudioClipLoadType.CompressedInMemory : AudioClipLoadType.DecompressOnLoad;
        how.sampleRateSetting = AudioSampleRateSetting.OptimizeSampleRate;
        how.preloadAudioData = true;
        sound.defaultSampleSettings = how;
        sound.loadInBackground = true;
    }
}
#endif
