package cl.bxc.mediaplayer.media;

import androidx.media3.common.C;
import androidx.media3.exoplayer.audio.TeeAudioProcessor;

import org.json.JSONArray;
import org.json.JSONObject;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;

/**
 * Taps the decoded PCM stream that ExoPlayer sends to the AudioTrack and
 * computes a real spectrum (FFT) and waveform for the visualizers.
 * No RECORD_AUDIO permission is needed because the data comes from our own
 * decoder pipeline, not from the global audio output.
 */
final class PcmTapSink implements TeeAudioProcessor.AudioBufferSink {

    static final int FFT_SIZE = 1024;
    static final int BANDS = 64;
    static final int WAVE_POINTS = 128;
    private static final int RING = 1 << 16; // ~1.4 s at 48 kHz

    private final float[] ring = new float[RING];
    private long written = 0;              // total mono frames written
    private int sampleRate = 44100;
    private int channels = 2;
    private int encoding = C.ENCODING_PCM_16BIT;
    private volatile boolean enabled = false;
    /** Output latency compensation (ms): AudioTrack buffers ahead of what is heard. */
    volatile int latencyMs = 180;

    private final float[] re = new float[FFT_SIZE];
    private final float[] im = new float[FFT_SIZE];
    private final float[] window = new float[FFT_SIZE];
    private final float[] smooth = new float[BANDS];

    PcmTapSink() {
        for (int i = 0; i < FFT_SIZE; i++) {
            window[i] = (float) (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (FFT_SIZE - 1)));
        }
    }

    void setEnabled(boolean on) { enabled = on; }

    @Override
    public synchronized void flush(int sampleRateHz, int channelCount, int enc) {
        sampleRate = sampleRateHz > 0 ? sampleRateHz : 44100;
        channels = Math.max(1, channelCount);
        encoding = enc;
        written = 0;
        java.util.Arrays.fill(ring, 0f);
    }

    @Override
    public void handleBuffer(ByteBuffer buffer) {
        if (!enabled) return;
        ByteBuffer b = buffer.duplicate().order(ByteOrder.nativeOrder());
        synchronized (this) {
            if (encoding == C.ENCODING_PCM_16BIT) {
                int frames = b.remaining() / (2 * channels);
                for (int f = 0; f < frames; f++) {
                    float acc = 0;
                    for (int c = 0; c < channels; c++) acc += b.getShort() / 32768f;
                    ring[(int) (written++ & (RING - 1))] = acc / channels;
                }
            } else if (encoding == C.ENCODING_PCM_FLOAT) {
                int frames = b.remaining() / (4 * channels);
                for (int f = 0; f < frames; f++) {
                    float acc = 0;
                    for (int c = 0; c < channels; c++) acc += b.getFloat();
                    ring[(int) (written++ & (RING - 1))] = acc / channels;
                }
            }
        }
    }

    /** Builds one analysis frame: {b:[64 bands 0..255], w:[128 points -127..127], r: rms 0..1}. */
    JSONObject snapshot() {
        float[] buf = new float[FFT_SIZE];
        synchronized (this) {
            long lat = (long) sampleRate * latencyMs / 1000L;
            long end = written - lat;
            if (end < FFT_SIZE) end = Math.min(written, FFT_SIZE);
            long start = end - FFT_SIZE;
            for (int i = 0; i < FFT_SIZE; i++) {
                long idx = start + i;
                buf[i] = idx < 0 ? 0f : ring[(int) (idx & (RING - 1))];
            }
        }
        double sum = 0;
        for (int i = 0; i < FFT_SIZE; i++) {
            sum += buf[i] * buf[i];
            re[i] = buf[i] * window[i];
            im[i] = 0f;
        }
        float rms = (float) Math.sqrt(sum / FFT_SIZE);
        fft(re, im);

        JSONArray bands = new JSONArray();
        double fMin = 30, fMax = Math.min(16000, sampleRate / 2.0);
        double binHz = (double) sampleRate / FFT_SIZE;
        for (int band = 0; band < BANDS; band++) {
            double lo = fMin * Math.pow(fMax / fMin, (double) band / BANDS);
            double hi = fMin * Math.pow(fMax / fMin, (double) (band + 1) / BANDS);
            int a = Math.max(1, (int) Math.floor(lo / binHz));
            int z = Math.max(a, Math.min(FFT_SIZE / 2 - 1, (int) Math.ceil(hi / binHz)));
            double peak = 0;
            for (int k = a; k <= z; k++) {
                double m = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
                if (m > peak) peak = m;
            }
            double db = 20 * Math.log10(peak / (FFT_SIZE / 4.0) + 1e-9);
            float v = (float) ((db + 70) / 70); // -70 dB .. 0 dB -> 0..1
            v = Math.max(0f, Math.min(1f, v));
            smooth[band] = v > smooth[band] ? v : smooth[band] * 0.78f + v * 0.22f;
            bands.put((int) (smooth[band] * 255));
        }
        JSONArray wave = new JSONArray();
        int step = FFT_SIZE / WAVE_POINTS;
        for (int i = 0; i < WAVE_POINTS; i++) {
            float s = Math.max(-1f, Math.min(1f, buf[i * step]));
            wave.put((int) (s * 127));
        }
        JSONObject o = new JSONObject();
        try {
            o.put("b", bands);
            o.put("w", wave);
            o.put("r", Math.round(rms * 1000) / 1000.0);
            o.put("sr", sampleRate);
        } catch (Exception ignored) {}
        return o;
    }

    /** In-place iterative radix-2 Cooley–Tukey FFT. */
    private static void fft(float[] x, float[] y) {
        int n = x.length;
        for (int i = 1, j = 0; i < n; i++) {
            int bit = n >> 1;
            for (; (j & bit) != 0; bit >>= 1) j ^= bit;
            j ^= bit;
            if (i < j) {
                float t = x[i]; x[i] = x[j]; x[j] = t;
                t = y[i]; y[i] = y[j]; y[j] = t;
            }
        }
        for (int len = 2; len <= n; len <<= 1) {
            double ang = -2 * Math.PI / len;
            float wr = (float) Math.cos(ang), wi = (float) Math.sin(ang);
            for (int i = 0; i < n; i += len) {
                float cr = 1f, ci = 0f;
                for (int k = 0; k < len / 2; k++) {
                    int a = i + k, b = i + k + len / 2;
                    float tr = x[b] * cr - y[b] * ci;
                    float ti = x[b] * ci + y[b] * cr;
                    x[b] = x[a] - tr; y[b] = y[a] - ti;
                    x[a] += tr; y[a] += ti;
                    float ncr = cr * wr - ci * wi;
                    ci = cr * wi + ci * wr;
                    cr = ncr;
                }
            }
        }
    }
}
