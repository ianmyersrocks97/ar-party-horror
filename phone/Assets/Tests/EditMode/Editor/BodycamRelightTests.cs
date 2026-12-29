using System;
using System.IO;
using ARPartyHorror.Haunt;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.Rendering;
using Object = UnityEngine.Object;

public sealed class BodycamRelightTests
{
    const int W = 480, H = 320;
    const float Near = .05f, Far = 100;
    static Texture2D Depth(int size, Func<float,float,float> sample)
    {
        var tex = new Texture2D(size,size,TextureFormat.RFloat,false,true) {
            filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp };
        var data = new float[size*size];
        for (int y=0;y<size;y++)
            for (int x=0;x<size;x++) data[x+y*size] = sample((x+.5f)/size,(y+.5f)/size);
        tex.SetPixelData(data,0);
        tex.Apply(false,false);
        return tex;
    }

    static float Luma(Color32[] frame, float u)
    {
        float total=0;
        for(int y=H/2-4; y<=H/2+4; y++)
            for(int x=-4; x<=4; x++)
            {
                Color32 p=frame[y*W+(int)(u*W)+x];
                total+=.299f*p.r+.587f*p.g+.114f*p.b;
            }
        return total/81;
    }

    [Test]
    public void ReceiverConeShadowAndWalkingFloorSurviveTheMergedPass()
    {
        if (SystemInfo.graphicsDeviceType==GraphicsDeviceType.Null || !SystemInfo.SupportsTextureFormat(TextureFormat.RFloat))
            Assert.Ignore("Requires a graphics device and linear depth textures.");
        var shader=Shader.Find("Hidden/Haunt/BodycamDarkness");
        Assert.IsNotNull(shader);
        Assert.IsTrue(shader.isSupported);
        bool async=UnityEditor.ShaderUtil.allowAsyncCompilation;
        var old=RenderTexture.active;
        var mat=new Material(shader);
        var rt=new RenderTexture(W,H,0,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
        var read=new Texture2D(W,H,TextureFormat.RGBA32,false,true);
        var feed=new Texture2D(W,H,TextureFormat.RGBA32,false,true);
        var phone=new GameObject("Synthetic tracked camera");
        var cmd=new CommandBuffer {name="Test merged depth relighting"};
        var wall=Depth(64,(x,y)=>2);
        // An occluder at 1 m centred in the offset lamp's projection of the 2 m wall.
        var shadow=Depth(256,(x,y)=>{
            float dx=x-(.5f-.16f/(2*.9326153f)),dy=y-(.5f-.12f/(2*.9326153f));
            bool head=dx*dx+(dy-.175f)*(dy-.175f)<.078f*.078f;
            bool chest=Mathf.Abs(dx)<.118f && dy<.092f && dy>-.185f;
            bool legs=Mathf.Abs(Mathf.Abs(dx)-.072f)<.043f && dy<-.18f && dy>-.41f;
            return head||chest||legs ? .125f : 1;
        });
        float r=Far/Near;
        var z=SystemInfo.usesReversedZBuffer?new Vector4(r-1,1,(r-1)/Far,1/Far):
            new Vector4(1-r,r,(1-r)/Far,r/Far);
        Texture2D HardwareDepth(float metres)=>Depth(2,(x,y)=>(1/metres-z.w)/z.z);
        var distant=HardwareDepth(20);
        var gear=HardwareDepth(1);
        var proxy=HardwareDepth(2);
        try
        {
            UnityEditor.ShaderUtil.allowAsyncCompilation=false;
            var pixels=new Color32[W*H];
            for(int y=0;y<H;y++) for(int x=0;x<W;x++)
            {
                // A fixed, slightly warm panelled wall. No exposure, random grain, time or camera inputs.
                int seam = y%54<2 || (x+((y/54)%2)*44)%88<2 ? 34 : 0;
                int v = 185-seam+((x*29+y*53)%13);
                pixels[y*W+x]=new Color32((byte)v,(byte)(v-17),(byte)(v-34),255);
            }
            feed.SetPixels32(pixels);feed.Apply(false,false);
            var view=Matrix4x4.Scale(new Vector3(1,1,-1));
            var projection=GL.GetGPUProjectionMatrix(Matrix4x4.Perspective(66,W/(float)H,Near,Far),true);
            var props=new MaterialPropertyBlock();
            props.SetTexture("_BlitTexture",feed);
            props.SetVector("_BlitScaleBias",new Vector4(1,1,0,0));
            props.SetVector("_WorldSpaceCameraPos",Vector4.zero);
            props.SetMatrix("unity_MatrixV",view);
            props.SetMatrix("unity_MatrixInvVP",(projection*view).inverse);
            props.SetVector("_ZBufferParams",z);
            props.SetVector("_ScreenParams",new Vector4(W,H,1+1f/W,1+1f/H));
            props.SetVector("_HP0",new Vector4(1,.92f,.84f,0));
            props.SetVector("_HP1",Vector4.zero);
            props.SetVector("_HP2",new Vector4(.5f,.5f,.12f,.36f));
            props.SetVector("_HP3",new Vector4(0,0,1,0));
            props.SetVector("_HP4",new Vector4(0,1,0,0));
            props.SetVector("_HP5",new Vector4(.05f,1,0,0));
            props.SetVector("_HP6",Vector4.zero);
            props.SetVector("_HauntDepthOn",new Vector4(1,.22f,0,0));
            props.SetVector("_HauntBulbPosition",Vector4.zero);
            props.SetMatrix("_HauntDisplayMatrix",Matrix4x4.identity);
            props.SetTexture("_HauntEnvDepth",wall);
            props.SetTexture("_HauntReceiverDepth",wall);
            props.SetTexture("_HauntShadowMap",shadow);
            props.SetMatrix("_HauntWorldToLamp",FlashlightShadows.WorldToLamp(phone.transform));
            Color32[] Frame(Texture2D scene,bool still,bool cast,bool useDepth=true,bool useProxy=false)
            {
                props.SetVector("_HP7",new Vector4(useDepth?1:0,0,5,0));
                props.SetTexture("_CameraDepthTexture",scene);
                props.SetVector("_HauntRelight",new Vector4(1,still?1:0,useProxy?1:0,0));
                props.SetFloat("_HauntShadowOn",cast?1:0);
                cmd.Clear();
                cmd.SetRenderTarget(rt);
                cmd.ClearRenderTarget(false,true,Color.magenta);
                cmd.DrawProcedural(Matrix4x4.identity,mat,0,MeshTopology.Triangles,3,1,props);
                Graphics.ExecuteCommandBuffer(cmd);
                RenderTexture.active=rt;
                read.ReadPixels(new Rect(0,0,W,H),0,0,false);
                return read.GetPixels32();
            }
            rt.Create();
            var unblocked=Frame(distant,false,false);
            var walking=Frame(distant,false,true);
            var settled=Frame(distant,true,true);
            var fallback=Frame(distant,true,true,false);
            var front=Frame(gear,true,true);
            var measured=Frame(proxy,true,true,false,true);
            var frontProxy=Frame(gear,true,true,false,true);
            string path=Environment.GetEnvironmentVariable("HAUNT_RELIGHT_CAPTURE");
            if (!string.IsNullOrEmpty(path))
            {
                var sheet=new Texture2D(W*3,H*2,TextureFormat.RGBA32,false,true);
                try
                {
                    var frames=new[]{unblocked,walking,settled,fallback,front,measured};
                    for(int i=0;i<frames.Length;i++) sheet.SetPixels32(i%3*W,(1-i/3)*H,W,H,frames[i]);
                    Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(path)));
                    File.WriteAllBytes(path,sheet.EncodeToPNG());
                }
                finally { Object.DestroyImmediate(sheet); }
            }
            float centre=Luma(unblocked,.5f),dark=Luma(walking,.5f),edge=Luma(walking,.06f);
            TestContext.WriteLine($"Centre {centre:F1}, shadow {dark:F1}, walking edge {edge:F1}, settled edge {Luma(settled,.06f):F1}");
            Assert.Greater(centre,edge+65,"The torch must illuminate the centre of the frame.");
            Assert.Less(dark,centre-45,"The 1 m caster must shadow the 2 m wall.");
            Assert.Greater(Luma(walking,.635f),dark+35,"Uncovered wall beside the caster should remain lit.");
            Assert.Greater(edge,Luma(settled,.06f)+8,"Walking needs a higher visibility floor.");
            Assert.Greater(Luma(fallback,.5f),dark+45,"A missing receiver must not darken the centre.");
            Assert.Greater(Luma(front,.5f),dark+45,"Opaque foreground gear must not take the wall shadow.");
            Assert.Less(Luma(measured,.5f),Luma(fallback,.5f)-45,"A depth-only proxy must receive the shadow.");
            Assert.Greater(Luma(frontProxy,.5f),dark+45,"A foreground model must not receive a proxy wall's shadow.");
        }
        finally
        {
            RenderTexture.active=old;
            UnityEditor.ShaderUtil.allowAsyncCompilation=async;
            cmd.Release();
            foreach (Object obj in new Object[]{phone,rt,mat,read,feed,wall,shadow,distant,gear,proxy})
                Object.DestroyImmediate(obj);
        }
    }
}
