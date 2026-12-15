The two short purrs come from [Whiskers’ purr edit](https://commons.wikimedia.org/wiki/File:Whiskers%27_purr_edit.ogg).
Adam Cuerden recorded Whiskers on 22 July 2009, and X! edited the recording.
The work is in the public domain. The original source is [available as Ogg Vorbis](https://upload.wikimedia.org/wikipedia/commons/7/72/Whiskers%27_purr_edit.ogg).

The 1.16 s excerpts start at 7.38 s and 5.62 s. Each is mono 16 kHz PCM with
gentle high and low cuts, compression, 90 ms attack and 280 ms fade-out.

```sh
ffmpeg -ss 7.38 -i Whiskers.ogg -t 1.16 -af 'highpass=f=52,lowpass=f=3900,acompressor=threshold=0.075:ratio=3:attack=3:release=65,afade=t=in:st=0:d=0.09,afade=t=out:st=0.88:d=0.28,volume=-14dB' -ar 16000 -ac 1 -map_metadata -1 purr-1.wav
```
