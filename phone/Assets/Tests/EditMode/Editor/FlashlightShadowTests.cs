using ARPartyHorror.Haunt;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.Rendering;
using System.Reflection;

public sealed class FlashlightShadowTests
{
    [Test]
    public void LiveCameraAndThermalGuards()
    {
        Assert.True(FlashlightShadows.Allowed(true,false,false,true,2,1));
        Assert.False(FlashlightShadows.Allowed(false,false,false,true,3,1));
        Assert.False(FlashlightShadows.Allowed(true,true,false,true,3,1));
        Assert.False(FlashlightShadows.Allowed(true,false,true,true,3,1));
        Assert.False(FlashlightShadows.Allowed(true,false,false,false,3,1));
        Assert.False(FlashlightShadows.Allowed(true,false,false,true,1,1));
        Assert.False(FlashlightShadows.Allowed(true,false,false,true,0,1));
        Assert.False(FlashlightShadows.Allowed(true,false,false,true,3,0));
    }

    [Test]
    public void OffsetConeMatchesReceiverOnTopAndBottomOriginBackends()
    {
        var phone=new GameObject("Lamp transform");
        try
        {
            phone.transform.SetPositionAndRotation(new Vector3(1,2,3),Quaternion.Euler(15,85,-12));
            var lamp=FlashlightShadows.WorldToLamp(phone.transform);
            var origin=phone.transform.TransformPoint(new Vector3(.16f,.12f,0));
            Assert.Less(lamp.MultiplyPoint3x4(origin).magnitude,.0001f);
            var p=new Vector3(.45f,.85f,3);
            var q=FlashlightShadows.LampProjection()*new Vector4(p.x,p.y,p.z,1);
            Assert.AreEqual(p.x/(p.z*Mathf.Tan(25*Mathf.Deg2Rad)),q.x/q.w,.00001f);
            float sign=SystemInfo.graphicsUVStartsAtTop?-1:1;
            Assert.AreEqual(p.y/(p.z*Mathf.Tan(25*Mathf.Deg2Rad)),sign*q.y/q.w,.00001f);
            bool In(Vector3 a)=>FlashlightShadows.InCone(lamp,new Bounds(origin+phone.transform.rotation*a,Vector3.one*.1f));
            Assert.True(In(p));
            Assert.False(In(Vector3.back));
            Assert.False(In(Vector3.forward*9));
            Assert.False(In(new Vector3(2,0,3)));
        }
        finally { Object.DestroyImmediate(phone); }
    }

    [Test]
    public void OnePooledMonsterMapExcludesVeiledAndDisabledBodies()
    {
        if(SystemInfo.graphicsDeviceType==GraphicsDeviceType.Null ||
           !SystemInfo.SupportsRenderTextureFormat(RenderTextureFormat.RHalf))return;
        const BindingFlags flags=BindingFlags.NonPublic|BindingFlags.Instance;
        var phone=new GameObject("Shadow meter");
        var owner=new GameObject("Shadow subject");
        var system=phone.AddComponent<FlashlightShadows>();
        MonsterBody monster=null;
        void Register(string method)=>typeof(FlashlightShadows).GetMethod(method,BindingFlags.Static|BindingFlags.NonPublic)
            .Invoke(null,new object[]{monster});
        bool Record()=>(bool)typeof(FlashlightShadows).GetMethod("Record",flags)
            .Invoke(system,new object[]{phone.transform});
        RenderTexture Map()=>(RenderTexture)typeof(FlashlightShadows).GetField("map",flags).GetValue(system);
        try
        {
            monster=MonsterBody.Ensure(owner,"minotaur");
            Assert.NotNull(monster);
            Register("Join");
            phone.transform.position=Vector3.up;
            monster.Pose(phone.transform.position,Vector3.forward*3,0);
            monster.Advance(1);
            Assert.True(Record());
            var map=Map();
            Assert.AreEqual(1024,map.width);
            Assert.AreEqual(RenderTextureFormat.RHalf,map.format);
            Assert.AreEqual(16,map.depth);
            Assert.True(Record());
            Assert.AreSame(map,Map());
            var draw=(CommandBuffer)typeof(FlashlightShadows).GetField("draw",flags).GetValue(system);
            ReadDepth(draw,map);
            monster.Veiled=true;
            Assert.False(Record());
            monster.Veiled=false;
            owner.SetActive(false);
            Assert.False(Record());
            system.enabled=false;
            typeof(FlashlightShadows).GetMethod("OnDisable",flags).Invoke(system,null);
            Assert.True(map==null);
            Assert.Zero(Shader.GetGlobalFloat("_HauntShadowOn"));
        }
        finally
        {
            if(monster) Register("Leave");
            typeof(FlashlightShadows).GetMethod("OnDisable",flags).Invoke(system,null);
            Object.DestroyImmediate(owner); Object.DestroyImmediate(phone);
        }
    }

    static void ReadDepth(CommandBuffer draw,RenderTexture map)
    {
        bool old=UnityEditor.ShaderUtil.allowAsyncCompilation;
        var previous=RenderTexture.active;
        var pixels=new Texture2D(map.width,map.height,TextureFormat.RFloat,false,true);
        try
        {
            UnityEditor.ShaderUtil.allowAsyncCompilation=false;
            Graphics.ExecuteCommandBuffer(draw);
            RenderTexture.active=map;
            pixels.ReadPixels(new Rect(0,0,map.width,map.height),0,0);
            var values=pixels.GetRawTextureData<float>();
            int far=0,surface=0;
            for(int i=0;i<values.Length;i++)
            {
                if(values[i]>.99f) far++;
                if(values[i]>.125f && values[i]<.625f) surface++;
            }
            string path=System.Environment.GetEnvironmentVariable("HAUNT_SHADOW_CAPTURE");
            if(!string.IsNullOrEmpty(path))
            {
                var picture=new Texture2D(map.width,map.height,TextureFormat.RGBA32,false,true);
                try
                {
                    var rgba=new Color32[values.Length];
                    for(int i=0;i<values.Length;i++)
                    {
                        byte c=(byte)(255*Mathf.Clamp01(values[i]));
                        rgba[i]=new Color32(c,c,c,255);
                    }
                    picture.SetPixels32(rgba);
                    System.IO.File.WriteAllBytes(path,picture.EncodeToPNG());
                }
                finally { Object.DestroyImmediate(picture); }
            }
            Debug.Log("[LampProof] caster="+surface+" clear="+far);
            Assert.Greater(far,10000,"Expected empty space around the monster");
            Assert.Greater(surface,1500,"Expected monster depth between one and five metres");
        }
        finally
        {
            Object.DestroyImmediate(pixels);
            RenderTexture.active=previous;
            UnityEditor.ShaderUtil.allowAsyncCompilation=old;
        }
    }
}
