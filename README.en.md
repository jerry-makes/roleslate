<p align="right"><a href="README.md">简体中文</a> · English</p>

![RoleSlate · Career Workbench for Windows x64](assets/readme/hero.svg)

<h1 align="center">RoleSlate · Career Workbench</h1>

<p align="center"><strong>Keep each job opening, résumé, interview and next action together.</strong></p>

[Windows releases](https://github.com/jerry-makes/roleslate/releases/latest) · [Release notes](CHANGELOG.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

[![Job pool with filters, summary counts and actions to save or track a role](assets/readme/pool-view.svg)](assets/readme/pool-view.svg)

## Start with one job

Save a role in the job pool, build a tailored résumé from your experience and export it as a PDF. The desktop UI is in Chinese.

[![Résumé editor with template options, contact fields and a live A4 preview](assets/readme/resume-view.svg)](assets/readme/resume-view.svg)

Add the role to your tracked jobs to record applications, interviews and follow-ups.

[![Application progress with the submission date, channel and option to advance to a written assessment](assets/readme/progress-view.svg)](assets/readme/progress-view.svg)

## Configure AI services

AI connections are optional and can incur provider fees. Review the information required by each task before using an external service.

[![AI service connections, current model, reasoning effort and search model](assets/readme/connections-view.svg)](assets/readme/connections-view.svg)

## Install or upgrade

Download the [Windows x64 installer](https://github.com/jerry-makes/roleslate/releases/download/v1.0.0/workbench-1.0.0-win-x64.exe) and [SHA256SUMS.txt](https://github.com/jerry-makes/roleslate/releases/download/v1.0.0/SHA256SUMS.txt). Compare the file's SHA-256 digest with the matching entry. Close the app before upgrading.

RoleSlate checks GitHub Releases for stable updates. It verifies the manifest signature, file size and digest before offering installation. No account credentials or external search catalog are bundled.

## Run the source

Use Windows x64, Node.js 22.13 or newer, and npm. Run these commands in the source directory with a separate development profile.

```powershell
npm ci
npm run check:app
npm run check:desktop
npm run dev:desktop
```
