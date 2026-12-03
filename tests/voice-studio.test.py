import importlib.util,json,math,struct,subprocess,tempfile,unittest,wave,shutil
from pathlib import Path
spec=importlib.util.spec_from_file_location('voice',Path(__file__).resolve().parents[1]/'tools/voice-studio.py'); v=importlib.util.module_from_spec(spec);spec.loader.exec_module(v)
def tone(text,voice,p):
    with wave.open(str(p),'wb') as w:
        w.setparams((1,2,24000,0,'NONE','not compressed'))
        w.writeframes(b''.join(struct.pack('<h',int(math.sin(i*.05)*1800)) for i in range(12000)))
class VoiceStudio(unittest.TestCase):
    def test_chunks_preserve_prose_and_bound_long_tokens(self):
        for text in ['Hello world. A second sentence!','x'*1000,'Hello '+'many words '*1000]:
            chunks=v.passages(text);self.assertEqual(''.join(''.join(chunks).split()),''.join(text.split()));self.assertTrue(all(len(c)<=240 for c in chunks))
        for t in ['',None,'a'*50001]:
            with self.assertRaises(ValueError):v.passages(t)
    def test_wav_captions_and_original_backgrounds(self):
        for ambience in ['none','warm','rain']:
            with tempfile.TemporaryDirectory() as d:
                p=Path(d); name=v.render({'text':'First sentence. Second sentence.','ambience':ambience},p,tone)
                with wave.open(str(p/name)) as w:self.assertEqual(w.getnframes(),24000)
                self.assertIn('00:00:00,500 --> 00:00:01,000',(p/'captions.srt').read_text())
    def test_subtitle_directives_are_escaped(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d);v.render({'text':r'{\pos(1,1)} hello.'},p,tone)
            self.assertNotIn(r'{\pos',(p/'captions.ass').read_text())
    @unittest.skipUnless(shutil.which('ffmpeg'),'FFmpeg not installed')
    def test_actual_mp3_and_video_decode(self):
        for kind in ['mp3','mp4']:
            for theme in (v.THEMES if kind=='mp4' else ['paper']):
                with tempfile.TemporaryDirectory() as d:
                    p=Path(d);name=v.render({'text':'A quiet page.','format':kind,'theme':theme},p,tone)
                    subprocess.run(['ffmpeg','-v','error','-i',str(p/name),'-f','null','-'],check=True,capture_output=True)
                    self.assertGreater((p/name).stat().st_size,500)
    def test_invalid_options(self):
        with tempfile.TemporaryDirectory() as d:
            for data in [{'format':'exe'},{'theme':';rm'},{'voice':'https://example.com/voice.wav'},{'ambience':'music.mp3'}]:
                with self.assertRaises(ValueError):v.render({'text':'Hello',**data},Path(d),tone)
    def test_loopback_service_and_request_controls(self):
        import socket,urllib.request,urllib.error,time
        sock=socket.socket();sock.bind(('127.0.0.1',0));port=sock.getsockname()[1];sock.close()
        proc=subprocess.Popen([__import__('sys').executable,str(v.ROOT/'tools/voice-studio.py'),'--port',str(port)],stdout=subprocess.PIPE)
        try:
            proc.stdout.readline();base=f'http://127.0.0.1:{port}'
            with urllib.request.urlopen(base+'/health') as r:self.assertEqual(json.load(r)['service'],'bookwiz-voice')
            for path,headers in [('/health',{'Host':'evil.test'}),('/jobs',{'Origin':'https://evil.test','Content-Type':'application/json'})]:
                req=urllib.request.Request(base+path,data=b'{}' if path=='/jobs' else None,headers=headers)
                with self.assertRaises(urllib.error.HTTPError) as err:urllib.request.urlopen(req)
                self.assertEqual(err.exception.code,403)
            with urllib.request.urlopen(base) as r:self.assertIn(b'Voice studio',r.read())
            with self.assertRaises(urllib.error.HTTPError):urllib.request.urlopen(base+'/../package.json')
        finally:proc.terminate();proc.wait();proc.stdout.close()
if __name__=='__main__':unittest.main()
