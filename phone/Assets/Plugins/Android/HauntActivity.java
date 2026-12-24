package com.horror.party;

import android.view.KeyEvent;
import com.unity3d.player.UnityPlayer;
import com.unity3d.player.UnityPlayerActivity;

/** Unity's own activity, plus: during a round the volume keys go to the game. HauntCapture.cs sets takeVolume. */
public class HauntActivity extends UnityPlayerActivity {
    public static volatile boolean takeVolume;

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int key = event.getKeyCode();
        if (!takeVolume || (key != KeyEvent.KEYCODE_VOLUME_UP && key != KeyEvent.KEYCODE_VOLUME_DOWN)) return super.dispatchKeyEvent(event);
        if (event.getAction() == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0)
            UnityPlayer.UnitySendMessage("SpatialArHandsFreeController", "OnAndroidVolumeKey", key == KeyEvent.KEYCODE_VOLUME_UP ? "UP" : "DOWN");
        return true;
    }
}
