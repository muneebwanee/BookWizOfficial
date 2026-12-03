#!/usr/bin/env python3
"""Local Pocket TTS production studio. No manuscript is sent to a hosted API."""
import argparse, array, importlib.util, json, math, mimetypes, re, secrets, shutil, subprocess, tempfile, threading, wave
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
ROOT = Path(__file__).resolve().parents[1]
THEMES = {'midnight': ('0x171b26', '&H00EEECE7'), 'paper': ('0xeee7d8', '&H002B2925'), 'forest': ('0x142e29', '&H00EEECE7')}

def passages(text):
    if not isinstance(text, str) or not text.strip() or len(text) > 50000:
        raise ValueError('Choose between 1 and 50,000 characters; export long books chapter by chapter.')
    chunks=[]
    for sentence in re.split(r'(?<=[.!?])\s+',text.strip()):
        while len(sentence)>240:
            cut=sentence.rfind(' ',0,240)
            if cut<1: cut=240
            chunks.append(sentence[:cut]); sentence=sentence[cut:].lstrip()
        if sentence: chunks.append(sentence)
    return chunks

def stamp(t, ass=False):
    units=100 if ass else 1000; n=round(t*units); s,n=divmod(n,units); m,s=divmod(s,60); h,m=divmod(m,60)
    return f'{h}:{m:02}:{s:02}.{n:02}' if ass else f'{h:02}:{m:02}:{s:02},{n:03}'

def render(data, folder, speak, progress=lambda s:None):
    text=data.get('text'); chunks=passages(text); theme=data.get('theme','midnight'); kind=data.get('format','wav'); ambience=data.get('ambience','none')
    if theme not in THEMES or kind not in ('wav','mp3','mp4') or ambience not in ('none','warm','rain'):
        raise ValueError('Choose a supported theme, format and background.')
    if kind!='wav' and not shutil.which('ffmpeg'): raise ValueError('Install FFmpeg for MP3 or video; WAV narration remains available.')
    voice=data.get('voice','alba')
    if voice not in ('alba','marius','javert','jean','fantine','cosette','eponine','azelma'): raise ValueError('Choose a built-in English voice.')
    cues=[]; elapsed=0; params=None
    with wave.open(str(folder/'speech.wav'),'wb') as out:
        for i,chunk in enumerate(chunks):
            progress(f'Narrating passage {i+1} of {len(chunks)}')
            p=folder/'part.wav'; speak(chunk,voice,p)
            with wave.open(str(p),'rb') as w:
                current=(w.getnchannels(),w.getsampwidth(),w.getframerate())
                if current[1]!=2: raise ValueError('The voice must return 16-bit PCM WAV.')
                if params is None: params=current; out.setparams((*params,0,'NONE','not compressed'))
                if params!=current: raise ValueError('The voice changed audio format during narration.')
                frames=w.readframes(w.getnframes()); duration=len(frames)/(params[0]*params[1]*params[2]); out.writeframesraw(frames)
                cues.append((elapsed,elapsed+duration,chunk)); elapsed+=duration
    (folder/'part.wav').unlink(missing_ok=True)
    (folder/'captions.srt').write_text('\n\n'.join(f'{i+1}\n{stamp(a)} --> {stamp(b)}\n{t}' for i,(a,b,t) in enumerate(cues))+'\n',encoding='utf8')
    background,color=THEMES[theme]
    header=f'[Script Info]\nPlayResX: 1280\nPlayResY: 720\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV\nStyle: Default,DejaVu Sans,38,{color},&H80202020,1,1,0,5,100,100,60\n[Events]\nFormat: Layer, Start, End, Style, Text\n'
    # ASS control characters cannot become subtitle directives.
    def safe(t): return t.replace('\\','／').replace('{','(').replace('}',')').replace('\n',' ')
    (folder/'captions.ass').write_text(header+'\n'.join(f'Dialogue: 0,{stamp(a,True)},{stamp(b,True)},Default,{safe(t)}' for a,b,t in cues),encoding='utf8')
    if ambience!='none':
        progress('Mixing a quiet original background')
        rate=params[2]; channels=params[0]; rng=__import__('random').Random(91)
        with wave.open(str(folder/'speech.wav'),'rb') as inp, wave.open(str(folder/'mix.wav'),'wb') as out:
            out.setparams(inp.getparams()); offset=0
            while True:
                frames=inp.readframes(8192)
                if not frames: break
                samples=array.array('h'); samples.frombytes(frames)
                for j,v in enumerate(samples):
                    t=(offset+j//channels)/rate
                    bed=(math.sin(2*math.pi*130.81*t)+.5*math.sin(2*math.pi*196*t)+.3*math.sin(2*math.pi*261.63*t))*140 if ambience=='warm' else rng.uniform(-100,100)
                    fade=min(1,t/2,max(0,(elapsed-t)/2)); samples[j]=max(-32768,min(32767,round(v*.94+bed*fade)))
                out.writeframes(samples.tobytes()); offset+=len(samples)//channels
        (folder/'speech.wav').unlink(); (folder/'mix.wav').rename(folder/'speech.wav')
    name='narration.'+kind
    if kind=='wav': shutil.copyfile(folder/'speech.wav',folder/name)
    else:
        progress('Rendering '+kind.upper())
        cmd=['ffmpeg','-nostdin','-v','error','-y']
        if kind=='mp4': cmd+=['-f','lavfi','-i',f'color=c={background}:s=1280x720:r=24']
        cmd+=['-i','speech.wav']
        if kind=='mp4': cmd+=['-vf','ass=captions.ass','-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p','-c:a','aac','-shortest','-movflags','+faststart']
        else: cmd+=['-c:a','libmp3lame','-q:a','2']
        subprocess.run(cmd+[name],cwd=folder,check=True,timeout=7200,capture_output=True)
    (folder/'speech.wav').unlink(missing_ok=True)
    return name

class Pocket:
    def __init__(self): self.model=None; self.voices={}
    def __call__(self,text,voice,path):
        from pocket_tts import TTSModel
        import scipy.io.wavfile
        if self.model is None: self.model=TTSModel.load_model()
        if voice not in self.voices: self.voices[voice]=self.model.get_state_for_audio_prompt(voice)
        audio=self.model.generate_audio(self.voices[voice],text)
        samples=(audio.detach().cpu().numpy().clip(-1,1)*32767).astype('int16')
        scipy.io.wavfile.write(str(path),self.model.sample_rate,samples)

def serve(port=4320):
    jobs={}; lock=threading.Lock(); voice=Pocket()
    with tempfile.TemporaryDirectory(prefix='bookwiz-voice-') as tmp:
        class Handler(BaseHTTPRequestHandler):
            def log_message(self,*args): pass # Never log manuscript bodies.
            def send(self,status,data,mime='application/json'):
                if mime=='application/json': data=json.dumps(data).encode()
                self.send_response(status); self.send_header('Content-Type',mime); self.send_header('Content-Length',str(len(data))); self.send_header('Cache-Control','no-store'); self.send_header('X-Content-Type-Options','nosniff'); self.end_headers(); self.wfile.write(data)
            def trusted(self):
                allowed={f'127.0.0.1:{port}',f'localhost:{port}'}
                return self.headers.get('Host') in allowed and self.headers.get('Origin') in (None,*['http://'+a for a in allowed])
            def do_GET(self):
                if not self.trusted(): return self.send(403,{'error':'Open this studio on its own local address.'})
                if self.path=='/health': return self.send(200,{'service':'bookwiz-voice','pocket':bool(importlib.util.find_spec('pocket_tts')),'ffmpeg':bool(shutil.which('ffmpeg'))})
                if self.path.startswith('/jobs/'):
                    parts=self.path.split('/'); job=jobs.get(parts[2])
                    if not job: return self.send(404,{'error':'Job not found.'})
                    if len(parts)==3: return self.send(200,{k:v for k,v in job.items() if k!='folder'})
                    if len(parts)==4 and job['state']=='done' and parts[3] in (job['file'],'captions.srt'):
                        p=job['folder']/parts[3]; return self.send(200,p.read_bytes(),mimetypes.guess_type(p)[0] or 'application/octet-stream')
                    return self.send(404,{'error':'Not found.'})
                names={'/':'voice-studio.html','/voice-studio.js':'voice-studio.js','/voice-studio.css':'voice-studio.css'}
                if self.path in names: return self.send(200,(ROOT/'dist'/names[self.path]).read_bytes(),mimetypes.guess_type(names[self.path])[0])
                self.send(404,{'error':'Not found.'})
            def do_POST(self):
                if not self.trusted(): return self.send(403,{'error':'Unapproved origin.'})
                if self.path!='/jobs' or self.headers.get('Content-Type')!='application/json': return self.send(400,{'error':'Send a JSON production request.'})
                try:
                    size=int(self.headers.get('Content-Length','0'))
                    if not 0<size<=300000: raise ValueError('Request too large.')
                    data=json.loads(self.rfile.read(size)); passages(data.get('text'))
                    if not importlib.util.find_spec('pocket_tts'): raise ValueError('Install pocket-tts in this Python environment first. See the setup guide.')
                    if len(jobs)>=20: raise ValueError('Restart the helper to clear completed productions before making more.')
                    if not lock.acquire(False): return self.send(409,{'error':'Another production is running. Please wait.'})
                except (ValueError,TypeError,AttributeError) as e: return self.send(400,{'error':str(e)})
                key=secrets.token_urlsafe(20); folder=Path(tmp)/key; folder.mkdir(); job={'state':'working','message':'Loading local voice; the first run may download model weights.','folder':folder}; jobs[key]=job
                def work():
                    try:
                        job['file']=render(data,folder,voice,lambda s:job.update(message=s)); job['state']='done'; job['message']='Ready. Review the audio and captions before sharing.'
                    except Exception as e:
                        job['state']='error'; job['message']=str(e)[:500] or 'Narration failed. Check the model installation.'
                        shutil.rmtree(folder,ignore_errors=True)
                    finally: lock.release()
                threading.Thread(target=work,daemon=True).start(); self.send(202,{'id':key})
        server=ThreadingHTTPServer(('127.0.0.1',port),Handler)
        print(f'BookWiz Voice studio: http://127.0.0.1:{port}',flush=True)
        try: server.serve_forever()
        except KeyboardInterrupt: pass
        finally: server.server_close()
if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__); ap.add_argument('--port',type=int,default=4320); serve(ap.parse_args().port)
