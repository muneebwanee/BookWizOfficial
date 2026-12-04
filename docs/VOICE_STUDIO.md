# Voice studio inside BookWiz

Open a book and choose **Listen**. Voice studio reads your chapter inside the app; there is no separate website or Python helper to start. Try a short passage first, then read the script. Pause, resume and stop operate on the current session. Closing the studio stops playback and active production.

## Choose a voice

- **Device voices** use the installed system speech engine. They need no BookWiz model download. Availability, language and quality depend on your device. Online system voices ask before sharing text. Device playback cannot be exported because system speech does not expose its audio bytes.
- **Local neural** uses Phonon 31m, an English speech model in a bundled browser worker. Choose **Load local voice** to download about 65 MB of public model files once. This download contains no manuscript or API key. After loading, speech streams on this device. Cached model files can work offline when the host supports persistent browser storage. **Remove voice download** deletes this model cache without deleting books. No Python, GPU, account or API key is required; speed and memory support vary by device.
- **Studio voices · OpenAI** use your existing OpenAI connection. Approve the described passage or script before it is sent. Audio streams directly into the app. API usage charges and the provider's data policy apply; a ChatGPT subscription does not include API credit. BookWiz does not supply a shared API key or proxy.

Local inference requires module workers, WebAssembly SIMD and sufficient memory. Unsupported hosts explain the limitation and retain the other engines. The app does not download the model merely because you open the studio or choose the local engine. The English model's weights, tokenizer and default voice are Apache-2.0; the bundled Phonon runtime is MIT OR Apache-2.0. Sources, pinned revisions and notices are in `dist/vendor/phonon-tts/SOURCE.json` and [third-party notices](../THIRD_PARTY_NOTICES).

## Make an audio episode or caption film

Expand **Passage / episode script** to edit the spoken script. It starts with the chapter text and stays separate from the manuscript. To make a conversational podcast, write the adaptation here; BookWiz does not silently rewrite your book into a dialogue.

With Local neural or Studio voices, expand **Audio & caption exports**, then choose **Create audio episode**. Listen to the result before downloading:

- **WAV** contains the generated narration and optional quiet original ambient tones or synthetic rain texture.
- **SRT captions** follow measured passage durations and the selected reading speed. They are passage captions, not word-aligned subtitles.
- **Caption video** combines the actual audio, captions and Midnight, Warm paper or Forest visuals. The browser records MP4 or WebM according to its supported codecs; the extension matches the container. Optional subtle motion respects reduced-motion settings. Video records in real time; keep the window open. It is a caption film, not AI-generated scene footage.

Productions are bounded to 10 minutes and 64 MB of PCM, with up to 50,000 input characters. Export long books in sections. Changing to a slower export speed can exceed the duration limit; use a shorter script. Stop cancels unfinished work. Created audio stays only in session memory until replaced or the app closes. Save finished downloads. Review names, pronunciation, missing or repeated words, sound levels, caption timing and the ending before sharing. All neural narration is AI-generated.

## Why this engine rather than Dessa or Moshi?

[Phonon's browser runtime](https://github.com/gradium-ai/xn-ptts/tree/c59d579471b6fb5d90bff307ed109b55b6e2c294/ptts-wasm/js) provides true PCM frame streaming through WebAssembly, with a CPU fallback and an optional WebGPU path. The app pins `phonon-tts` 0.8.1 and the public [Phonon 31m English model](https://huggingface.co/gradium/phonon-31m-en), rather than gated, non-commercial 40m models. It builds on Kyutai's Pocket TTS. [Pocket TTS lists browser implementations](https://github.com/kyutai-labs/pocket-tts#in-browser-implementations).

[OpenAI's Speech API](https://developers.openai.com/api/docs/guides/text-to-speech) supports streaming narration from supplied text. Conversational speech-to-speech APIs are a different task: they can answer or paraphrase rather than faithfully read a manuscript.

[Block's Dessa](https://block.xyz/dessa) was not verified to offer a supported public manuscript-narration API. [Moshi](https://github.com/kyutai-labs/moshi) is a real-time conversation model, with a [browser demo](https://moshi-chat.kyutai.org). Those demos remain external references; neither is advertised as an installed BookWiz voice.

## Optional computer helper

The older computer workflow remains available for users who specifically need Pocket TTS's built-in voices or FFmpeg MP3/H.264 MP4 exports:

```sh
python3 -m venv .voice-venv
# macOS/Linux
. .voice-venv/bin/activate
# Windows PowerShell: .voice-venv/Scripts/Activate.ps1
python -m pip install pocket-tts
python tools/voice-studio.py
```

Open its printed local address on that computer (default `http://127.0.0.1:4320`). FFmpeg with libx264, libmp3lame and libass is needed for MP3/MP4; WAV needs no FFmpeg. First use downloads Pocket model assets. This helper is optional and separate from the in-app engines. A phone's localhost refers to the phone. The helper keeps temporary outputs until exit; closing its browser page does not cancel a running job.

## Development checks

Run `npm run check` and `npm test`. The neural engine, cloud PCM transport, playback/export lifecycle and native proof navigation have regression tests. `node tools/sync-neural-voice.mjs --check` verifies every bundled runtime file against the pinned inventory, accepting LF/CRLF for UTF-8 text while requiring exact WebAssembly bytes; omit `--check` to reproduce the vendor directory from its pinned upstream package.

Real Chromium testing verified CPU frame streaming, model reuse with all HTTPS requests blocked, WAV decoding and playable VP8/Opus caption video. Native navigation guards and Electron book proofs were also exercised. Android/iOS device performance and paid OpenAI inference require testing on the target device/account; unit mocks do not establish those results.
