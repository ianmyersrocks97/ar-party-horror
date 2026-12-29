"""Original environmental effects. Run with Python 3, NumPy and SoundFile.
No sample inputs or recordings. Only the rendered effects ship with the game.
Cyclic spectral filtering keeps the seam as quiet as a typical sample boundary.
"""
from pathlib import Path
import numpy as np
import soundfile as sf

OUTPUT = Path(__file__).resolve().parents[2] / 'phone/Assets/Resources/CaseAudio'
RATE = 16000


def texture(name, seconds, layers, seed):
    rng = np.random.default_rng(seed)
    n = RATE * seconds
    f = np.fft.rfftfreq(n, 1 / RATE)

    def band(low, high):
        mask = (1 - np.exp(-(f / low)**4)) * np.exp(-(f / high)**4)
        samples = np.fft.irfft(mask * np.fft.rfft(rng.normal(size=n)), n)
        return samples / samples.std()

    mix = np.zeros(n)
    # Rates are random events per second. Positive lengths describe gusts
    # and rustles, negative lengths describe fast attacks with a soft tail.
    for low, high, weight, rate, length in layers:
        env = np.full(n, .26 if length > 0 else .005)
        for at in rng.integers(n, size=round(seconds * rate)):
            span = round(RATE * abs(length) * rng.uniform(.4, 1.6))
            u = np.arange(span) / span
            shape = np.sin(np.pi * u)**2 if length > 0 else (1 - np.exp(-u * 75)) * np.exp(-6*u)
            env[(at + np.arange(span)) % n] += rng.uniform(.18, 1) * shape
        layer = band(low, high) * env
        mix += weight * np.tanh(layer / (2.2 * layer.std()))
    mix = np.tanh(mix / (2 * mix.std()))
    mix = np.fft.irfft(np.fft.rfft(mix) * (1 - np.exp(-(f/85)**6)), n)
    path = OUTPUT / (name + '.ogg')
    sf.write(path, .092 * mix / mix.std(), RATE, subtype='VORBIS')
    x, sr = sf.read(path)
    assert sr == RATE and len(x) == n and np.isfinite(x).all()
    assert np.max(np.abs(x)) < .55 and .07 < x.std() < .11
    assert abs(x[0] - x[-1]) < 5 * np.std(np.diff(x)), name
    print(name, seconds, path.stat().st_size, round(x.std(), 4))


if __name__ == '__main__':
    OUTPUT.mkdir(parents=True, exist_ok=True)
    texture('draught', 13, [(120, 390, .8, .55, 3.3), (550, 950, .32, .3, 2.9)], 101)
    texture('stone', 17, [(95, 240, .7, .48, 2.1), (320, 650, .35, 2.5, -.44)], 102)
    texture('surf', 19, [(110, 550, .96, .42, 4.2), (900, 3900, .52, .39, 3.2)], 103)
    texture('reed', 11, [(340, 940, .55, 1.4, .81), (1600, 5200, .72, 5.9, .39)], 104)
    texture('kiln', 17, [(140, 480, .68, .76, 1.9), (700, 4050, .62, 14, -.082)], 105)
    texture('relay', 13, [(235, 420, .8, 1.1, 1.6), (1250, 2300, .45, 6, -.096)], 106)
    texture('rain', 11, [(500, 2150, .65, .49, 3.1), (1800, 4900, .72, 64, -.15)], 107)
    texture('frost', 13, [(410, 710, .55, .42, 2.8), (1300, 2950, .48, 8.8, -.22)], 108)
    texture('husk', 19, [(260, 570, .55, 1.1, .72), (700, 2600, .78, 7.1, -.33)], 109)
    texture('duct', 11, [(170, 265, .85, .77, 3.4), (590, 1150, .5, .89, .95)], 110)
    texture('seep', 17, [(260, 1100, .56, .55, 1.5), (570, 1440, .65, 7.5, -.27)], 111)
    texture('static', 19, [(360, 900, .48, 4.2, -.11), (1500, 4800, .68, 2.1, .55)], 112)
