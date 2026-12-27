# Third-party notices

## Mail protocol dependencies

Read-only mail synchronization uses ImapFlow (MIT, Copyright (c) 2020-2024
Postal Systems OÜ) and MailParser (MIT, Copyright (c) 2020-2025 Andris Reinman).
Their full licenses are included in the distributed dependency packages at
`node_modules/imapflow/LICENSE.txt` and `node_modules/mailparser/LICENSE`.
No RecruitOps mail or scheduler implementation was copied; its workflow and
protocol boundaries were researched and independently implemented for this app.

HTML mail text conversion also directly uses html-to-text 10.0.1 (MIT,
Portions Copyright 2012-2019 werk85; 2020-2026 KillyMXI), already included as
a mail dependency. Its full license ships at `node_modules/html-to-text/LICENSE`.

## RecruitOps

The public Hotjob and Beisen query contracts, title-first pagination, and public
recruitment-directory decoding in `app/hotjob-adapter.mjs`,
`app/beisen-api-adapter.mjs`, `app/browser-ats-adapter.mjs`, and
`app/recruitment-directory.mjs` were researched against
[recruitops-agent](https://github.com/849879772/recruitops-agent/tree/1584307eef66b7e3f839e55cd74dd7e12d7b876d).
The implementation is adapted to this application's existing Node/SQLite pipeline.
No upstream browser fingerprint evasion, sandbox disabling or TLS bypass is used.

MIT License

Copyright (c) 2026 RecruitOps contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.


## Local province/city recognition reference

app/geography-cities.json derives from modood/Administrative-divisions-of-China, dist/pc-code.json (2023-06-30 snapshot), distributed under WTFPL. Source: https://github.com/modood/Administrative-divisions-of-China . Used as a local name-recognition reference, not a live administrative boundary authority. Download provenance and checksum: .scratch/pool-simplification/geography-source.json.

## Driver.js

Driver.js 1.14.0 · MIT · https://github.com/nilbuild/driver.js

The MIT License

Copyright (c) Kamran Ahmed

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

## Notification bell motion references

- Basketball: SkillMimic (Yinhuai Wang et al., CVPR 2025), released BallPlay-M subset. Sequences 041_018pickle_pick2back_7.pt and 044_006pickle_lleg_2.pt informed the retargeted two-dimensional action. A mirrored pose and original catch and release transitions were used. The repository carries [Apache-2.0](https://github.com/wyhuai/SkillMimic/blob/main/LICENSE). Recheck dataset-specific permissions and attribution before public distribution.
- Bicycle: Jason K. Moore, J. D. G. Kooijman and A. L. Schwab, [Motion Capture of Bicycling on a Treadmill](https://figshare.com/articles/dataset/Motion_Capture_of_Bicycling_on_a_Treadmill/1082512), 2003.mat pedal cycles, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The pedal cycles were retargeted to the bell and simplified for the toolbar.

The application assets are SVG presentation frames rendered from the approved character and prop artwork. Raw motion capture files, model checkpoints and preview pages are outside the application assets.

## Appearance controls

React 19.3.1, React DOM 19.3.1 and Scheduler 0.28.0

MIT License

Copyright (c) Meta Platforms, Inc. and affiliates.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
