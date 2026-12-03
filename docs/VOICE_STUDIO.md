# Voice studio

BookWiz can turn supplied prose into a local AI narration, an MP3 episode or a captioned MP4. Open **Listen → Voice studio · podcast & video** in a book, download the chapter text, then import it into the local studio. Original manuscript and saved reading voices stay unchanged.

## Setup on a computer

Use Python 3.10+ in a virtual environment:

```sh
python3 -m venv .voice-venv
# macOS/Linux
. .voice-venv/bin/activate
# Windows PowerShell instead: .voice-venv/Scripts/Activate.ps1
python -m pip install pocket-tts
python tools/voice-studio.py
```

Open the printed local address (default `http://127.0.0.1:4320`). Install FFmpeg separately for MP3 and MP4 export; it must be on PATH with libx264, libmp3lame and libass. WAV works without FFmpeg. The helper loads the default English Pocket TTS model lazily after Create or Preview. First use needs internet to download model weights and voice assets; thereafter generation can use cached assets locally. No model or Python dependency is bundled in native apps. The separate workflow runs on a computer; phone localhost refers to the phone itself.

Choose a built-in English voice, try the first passage, then create the chapter. Output supports Midnight, Warm paper and Forest visuals; voice-only, quiet original ambient tones, or a synthetic rain-like texture. The background is deliberately low to keep speech clear. Review SRT captions before publication: they follow the measured duration of each generated passage, not forced-aligned words. The video is a landscape caption film, not generated scene footage. Podcast export narrates your provided script; write a conversational adaptation yourself if desired.

The helper processes one job at a time, caps input at 50,000 characters and keeps at most 20 jobs per session. Export long books chapter by chapter. Downloads are temporary and removed when the helper exits; save your finished files. Closing the page does not cancel a running job; stop the helper to cancel. No remote origin is allowed to submit text. There is no hosted manuscript API or automatic upload. Use the short sample before committing to a lengthy render.

## Why Pocket TTS rather than Dessa or Moshi?

As checked on 2 December 2026, [Block’s official Dessa page](https://block.xyz/dessa) offers demos and a waitlist. No supported public narration API was verified. Block describes it as speech-trained and full-duplex; those descriptions do not establish faithful book reading capability.

[Moshi](https://github.com/kyutai-labs/moshi) is a real-time conversational model. [Try its browser demo](https://moshi-chat.kyutai.org). Its MLX quick start is `pip install -U moshi_mlx` then `python -m moshi_mlx.local_web`; follow upstream requirements for your machine. It is not selected as a manuscript narration engine.

[Kyutai Pocket TTS](https://github.com/kyutai-labs/pocket-tts) provides a documented text-to-speech Python API and can run on a CPU. This integration uses that API with built-in voices and the default English model; other model languages and voice cloning are not exposed. Check upstream model/voice licenses for your intended publication. Audio is AI-generated. No claim is made that one voice is objectively “the most human.”

## Verification

`python3 tests/voice-studio.test.py` checks text preservation and bounds, subtitle escaping/timing and real WAV/MP3/MP4 rendering with a deterministic test narrator. On 3 December 2026, Pocket TTS 4.0.1 with CPU PyTorch 2.10.0 also generated successive Alba narration samples and a complete captioned H.264/AAC MP4 using cached model assets offline; FFmpeg decoded the result successfully. These checks verify inference and file production, not pronunciation or subjective voice quality. Preview your own passages and names before a long production.
