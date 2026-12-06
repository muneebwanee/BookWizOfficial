# Listen, create and keep your productions

Open a book and choose **Listen**. Start reading from the simple player, or switch to **Create** for an audio episode or caption video. **Saved** keeps finished productions available to watch, listen to and download again. The in-app workflow needs no new Python or npm package.

## Listen while you write

Choose a voice, then play the chapter. Return to writing and use the small player bar to pause, resume, stop or reopen the player. Navigating inside BookWiz does not stop the reading session. The same Pause, Resume and Stop controls are available inside Listen, Create and Saved. You can listen to saved chapter audio while a video renders; cancelling that render leaves independent playback running. The spoken passage is the text selected when playback starts; editing the manuscript does not silently change a passage already playing.

Choose the engine once; detailed setup stays out of the main listening controls:

- **Device voices** use the installed system speech engine. They need no BookWiz model download. Availability, language and quality depend on your device. Online system voices ask before sharing text. Device playback cannot be exported because system speech does not expose its audio bytes.
- **Local neural** uses Phonon 31m, an English speech model in a bundled browser worker. Choose **Load local voice** to download about 65 MB of public model files once. This download contains no manuscript or API key. After loading, speech streams on this device. Cached model files can work offline when the host supports browser storage. **Remove voice download** deletes this model cache without deleting books. No Python, GPU, account or API key is required; speed and memory support vary by device.
- **Studio voices · OpenAI** use your existing OpenAI connection. Approve the described passage or script before it is sent. API usage charges and the provider's data policy apply; a ChatGPT subscription does not include API credit. BookWiz does not supply a shared API key or proxy.

Local inference requires module workers, WebAssembly SIMD and sufficient memory. Unsupported hosts explain the limitation and retain the other engines. Opening the player or selecting Local neural does not automatically download the model. The English model's weights, tokenizer and default voice are Apache-2.0; the bundled runtime is MIT OR Apache-2.0. Sources, pinned revisions and notices are in `dist/vendor/phonon-tts/SOURCE.json` and [third-party notices](../THIRD_PARTY_NOTICES).

## Create an episode or video

Choose the chapter or supplied script, then the output you want. Script changes stay separate from the manuscript. A podcast episode narrates the supplied script; write a conversational adaptation separately if that is the intended format.

The creation workspace gives you a canvas preview, theme choices, animation presets, aspect ratio, text size, reading speed and quiet background choices. Use the preview before starting the job. Animations respect reduced-motion preferences. The video uses the BookWiz mark and the actual production title, with the credit **Made with BookWizOfficial · by muneebwanee**. An offline credit is used only for local speech productions. Cloud or mixed productions do not receive a fully offline claim. The voice controls explain that neural narration is synthetic; replacing the burned-in caption footer does not change how a voice was produced.

Generation runs in a queue while you work elsewhere inside BookWiz. The player bar and job list show progress and let you cancel. A finished job produces an in-app completion alert. Browser notifications are optional and require an explicit permission request; they are not required to use the queue.

Background work here means work continues during in-app navigation. Keep the application running. Reloading, closing the app or tab, locking a device, browser throttling, or operating-system suspension may interrupt unfinished work. BookWiz does not promise a closed-app rendering service. Video is recorded in real time, so long films take time to finish.

## Save, revisit and combine chapters

Finished audio and videos appear in **Saved**. Play them again, download them, or delete an item to free space. Saved audio retains the generated samples and passage text needed to make another video without paying for or generating the same speech again.

To make one film from several chapters, select saved audio productions, arrange their order, choose the visuals and create the combined video. BookWiz renders the ordered narration into one valid video; it does not append independent MP4/WebM files as if that were a finished movie. Chapter identity and timing are retained. The composer is designed for narrated chapter films, rather than a general-purpose editor for arbitrary imported footage.

The library uses IndexedDB on this device when supported, with room for up to 25 productions and 256 MiB of stored media and samples. If the host cannot provide IndexedDB, the interface identifies session-only storage. Browser storage can be evicted or cleared; download important finished work. Productions are not included in ordinary book JSON backups. Deleting a saved production frees its media and narration samples; clearing the local workspace also clears this library. Playback reads the playable file without loading every chapter’s editing samples. Existing saved productions upgrade automatically when the app first opens the updated library.

## Export formats and practical limits

- **WAV** contains the generated narration and optional quiet original ambient tones or synthetic rain texture.
- **SRT captions** follow measured passage durations and reading speed. They are passage captions, not word-aligned subtitles.
- **Caption video** combines the actual audio, text and chosen visual design. The browser records MP4 or WebM according to supported codecs, and the extension matches the container. It creates a narrated caption film, not generated scene footage.

A production is bounded to 30 minutes and 128 MiB of PCM, and exports remain bounded to 64 MiB. Supplied scripts are limited to 50,000 characters. These limits can be reached sooner at slower reading speeds or with larger audio buffers; keep long books in sections. Preview names, pronunciation, missing or repeated words, sound levels, captions and the ending before sharing. Review and correct SRT timing as needed.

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

Run `npm run check` and `npm test`. The neural engine, cloud PCM transport, playback/export lifecycle, saved production storage, queued jobs, composition timing and native proof navigation have regression tests. `node tools/sync-neural-voice.mjs --check` verifies every bundled runtime file against the pinned inventory, accepting LF/CRLF for UTF-8 text while requiring exact WebAssembly bytes; omit `--check` to reproduce the vendor directory from its pinned upstream package.

Real Chromium testing verified CPU frame streaming, model reuse with all HTTPS requests blocked, WAV decoding and playable VP8/Opus caption video. Native navigation guards and Electron book proofs were also exercised. Android/iOS device performance and paid OpenAI inference require testing on the target device/account; unit mocks do not establish those results.
