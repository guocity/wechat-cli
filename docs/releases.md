# Release notes

## Unreleased

- On Apple Silicon, setup and managed upgrades now select Tencent's WeChat 4.2.1 build 270692. The read-only profile supports conversations, message history, cached images, voice and files, text preparation without sending, Channels covers and cached or directly playable MP4s. Remembered-account login can use WeChat’s visible login control with Accessibility permission. The 4.1.15 Channels publishing helper is not compatible. Dictation is not enabled on this build; pin build 270390 if you need it.
- `channels upload --use-open-composer` can operate an already-open Chinese Channels composer on macOS 4.2.1 using local Accessibility and window recognition. CLI uploads now request 声明原创 by default; `--no-declare-original` opts out. Accepting originality terms still requires explicit consent.
- Windows x64 now targets 4.2.1.57 with updated installer fingerprints and native layouts. Windows testing is pending.

## 0.2.6

- Support WeChat 4.2.0 on Windows x64, including verified automatic setup and native chat and media operations.
- Update macOS support for WeChat 4.2.0 and add native composer dictation.
- Fix Windows wheel packaging and platform-specific test coverage.

## 0.2.5

- Bundle signed Apple Silicon C++ libraries, Swift controls, and a Python-ABI-independent SILK library. macOS setup and runtime no longer compile helpers or require Xcode Command Line Tools.
- Channels browser native opening, remembered-account native login hook, and embedded OAuth fast-authorization with automatic native confirmation on macOS.
- Complete Channels video management: video listing with pagination cursors, stats aggregation, and video deletion with exact ID resolution and duplicate prevention.
- Channels originality declaration and terms agreement automation (`--declare-original`, `--accept-originality-terms`).
- User-facing CLI commands for Channels: `wechat-cli channels upload`, `videos`, `stats`, `delete`.
- Dedicated REST API routes (`/api/channels/videos`, `/api/channels/stats`, `/api/channels/delete`) and Python `ApiClient` methods.

## 0.2.4

- WeChat Channels publishing functionality on macOS: manage the publishing lifecycle on the Channels page, handle video uploads, cover frames, options, and publishing session state via dedicated API routes and client methods.

## 0.2.3

- Channels media resolution and video playback: direct native loading via compiled C++ helper on the Finder DedicatedWorker, with object-bound media tokens and secure decryption.
- Automatic login behavior and Channels video recovery tests.
- Extended Moments feed inspection with limit and pagination options.

## 0.2.2

- Native Moments composer workflow on macOS (`wechat-cli moments post`, API routes, and web interface controls).
- Windows media support: implement AES decryption via Windows CryptoAPI, image dimension validation for PNG/JPEG, local media caching via hardlinks, and local OCR/transcription primitives.

## 0.2.1

- Reset Windows application directory permissions on extraction, doctor, and startup so Task Scheduler launches under limited user tokens succeed without access-denied errors.
- Gracefully skip SILK codec tests when pilk is not installed on Windows Python 3.15.

## 0.2.0

- Shared FastAPI/Uvicorn API, CLI and web interface with native macOS and Windows backends.
- Automatic platform dependency selection with the same `uvx wechat-cli` command.
- Verified Windows 4.1.15.53 setup, chat/history reads and native text sending.
- Automatic upgrades to the latest validated managed WeChat copy before startup.
- One WeChat instance per user, with server shutdown tied to native GUI/bridge closure.
- Preserve Windows history ordering across shards and promptly fail pending calls on GUI closure.

Windows media, voice and OCR remain unavailable. macOS requires Apple Silicon; Windows requires x64. Unknown WeChat payloads are rejected. See [validation](validation.md) and [Windows validation](windows-validation.md) for live coverage and limits; final review fixes have unit coverage but no new live Windows run.
