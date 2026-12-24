# Synthetic preparation / sequential-analysis fixture

`moving-block.webm` contains four seconds of a small moving rectangle on white
(160 × 96, 8 fps, VP8). It contains no people, footage, audio, or personal data.
It exercises the real file picker, decoder and embedded detector, not counting
accuracy. Fixed media bytes mean an A/B visibility test compares the same input.

The checked-in fixture can be recreated with FFmpeg (not needed to run tests):

```sh
ffmpeg -f lavfi -i "color=c=white:s=160x96:r=8:d=4" \
  -f lavfi -i "color=c=0x31553c:s=16x30:r=8:d=4" \
  -filter_complex "[0:v][1:v]overlay=x='if(lt(t,0.5),-20,mod(40*(t-0.5),160))':y=48:eval=frame" \
  -map_metadata -1 -c:v libvpx -crf 28 -b:v 20k -an \
  -flags:v +bitexact -fflags +bitexact moving-block.webm
```
