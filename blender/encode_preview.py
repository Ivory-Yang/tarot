"""Encode the Blender PNG sequence with locally installed FFmpeg (no audio)."""
from pathlib import Path
import argparse
import shutil
import subprocess
from motion import FPS, Deal, demo

p=argparse.ArgumentParser()
p.add_argument('frames',type=Path)
p.add_argument('output',type=Path)
p.add_argument('--count',type=int,default=Deal(demo()).end)
args=p.parse_args()
if args.count<1 or args.output.suffix.lower()!='.mp4':p.error('Check frame count and output extension')
for f in range(1,args.count+1):
    if not (args.frames/('shot_%04d.png'%f)).is_file():p.error('Missing frame '+str(f))
exe=shutil.which('ffmpeg')
if not exe:
    from imageio_ffmpeg import get_ffmpeg_exe
    exe=get_ffmpeg_exe()
subprocess.run([exe,'-n','-v','error','-framerate',str(FPS),'-start_number','1','-i',
                str(args.frames/'shot_%04d.png'),'-frames:v',str(args.count),'-an',
                '-c:v','libx264','-crf','16','-preset','medium','-pix_fmt','yuv420p',
                '-movflags','+faststart',str(args.output)],check=True)
