package cl.bxc.mediaplayer.media;

import androidx.media3.common.C;
import androidx.media3.common.audio.AudioProcessor;
import androidx.media3.common.audio.BaseAudioProcessor;

import java.nio.ByteBuffer;

/**
 * Real-time PCM processor: stereo balance + pre-amp gain (also used for ReplayGain).
 * Works on 16-bit PCM, which is ExoPlayer's default output encoding.
 */
final class BalanceProcessor extends BaseAudioProcessor {

    private volatile float left = 1f;
    private volatile float right = 1f;
    private volatile float gain = 1f;
    private volatile float trackGain = 1f;

    /** @param balance -1 (left) .. 0 (center) .. 1 (right) */
    void setBalance(float balance) {
        balance = Math.max(-1f, Math.min(1f, balance));
        left = balance > 0 ? 1f - balance : 1f;
        right = balance < 0 ? 1f + balance : 1f;
    }

    /** @param db pre-amp in decibels (-12..+12) */
    void setPreampDb(float db) { gain = (float) Math.pow(10, db / 20.0); }

    /** Per-track gain (ReplayGain), in decibels. */
    void setTrackGainDb(float db) { trackGain = (float) Math.pow(10, db / 20.0); }

    @Override
    protected AudioProcessor.AudioFormat onConfigure(AudioProcessor.AudioFormat in) {
        if (in.encoding != C.ENCODING_PCM_16BIT) return AudioProcessor.AudioFormat.NOT_SET;
        return in;
    }

    @Override
    public void queueInput(ByteBuffer input) {
        int remaining = input.remaining();
        if (remaining == 0) return;
        ByteBuffer out = replaceOutputBuffer(remaining);
        int ch = inputAudioFormat.channelCount;
        float g = gain * trackGain;
        float l = left * g, r = right * g;
        int idx = 0;
        while (input.remaining() >= 2) {
            short s = input.getShort();
            float m = ch == 2 ? ((idx & 1) == 0 ? l : r) : g;
            int v = Math.round(s * m);
            if (v > Short.MAX_VALUE) v = Short.MAX_VALUE;
            else if (v < Short.MIN_VALUE) v = Short.MIN_VALUE;
            out.putShort((short) v);
            idx++;
        }
        out.flip();
    }
}
