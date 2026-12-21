<p align="right"><a href="README.md">简体中文</a> · English</p>

![RoleSlate · Career Workbench for Windows x64](assets/readme/hero.svg)

<h1 align="center">RoleSlate · Career Workbench</h1>

<p align="center"><strong>Keep each job opening, résumé, interview and next action together.</strong></p>

[Windows releases](https://github.com/jerry-makes/job-search-workbench/releases/latest) · [Release notes](CHANGELOG.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

## Start with one job

Save a role in the job pool, build a tailored résumé from your experience and export it as a PDF. Add the role to your tracked jobs to record applications, interviews and follow-ups. The desktop UI is in Chinese. The screenshot uses fictional jobs and companies. It shows version 1.0.0, which still uses the original name 求职工作台.

![Two tracked jobs and the application timeline](assets/readme/progress.png)

## Install or upgrade

Sign in to GitHub with repository access. Download the Windows x64 installer and compare its SHA-256 digest with `SHA256SUMS.txt`. Close the older desktop app before installing. The 0.4.x channel does not move to GitHub automatically.

Version 1.0.0 checks the latest stable GitHub release anonymously. While the repository is private, download updates manually. The client checks the signed manifest, file size and digest before offering installation. No account credentials or external search catalog are bundled.

## Run the source

Use Windows x64, Node.js 22.13 or newer, and npm. Run these commands in the source directory with a separate development profile.

```powershell
npm ci
npm run check:app
npm run check:desktop
npm run dev:desktop
```

AI connections are optional and can incur provider fees. Review the information required by each task before using an external service.
