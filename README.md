

<div align="center">

# Buddhist AI Translator | 慧译通

**AI translation for Buddhist texts — Sanskrit, Pali, Tibetan and Classical Chinese. No API key needed.**

[![GitHub Stars](https://img.shields.io/github/stars/xr843/Buddhist-AI-Translator?style=for-the-badge&logo=github&color=gold)](https://github.com/xr843/Buddhist-AI-Translator/stargazers)
[![GitHub Forks](https://img.shields.io/github/forks/xr843/Buddhist-AI-Translator?style=for-the-badge&logo=github)](https://github.com/xr843/Buddhist-AI-Translator/network/members)
[![License](https://img.shields.io/github/license/xr843/Buddhist-AI-Translator?style=for-the-badge)](LICENSE)
[![Live Demo](https://img.shields.io/badge/LIVE-DEMO-brightgreen?style=for-the-badge&logo=firefox)](https://xr843.github.io/Buddhist-AI-Translator/)

**English** | [中文说明](README_zh.md)

<img src="image/README/1749601583838.png" alt="Buddhist AI Translator Interface" width="800"/>

</div>

---

## About

Buddhist AI Translator (慧译通) is a translation platform built for Buddhist texts. By default it
runs on **MITRA**, a neural translation engine trained specifically on Buddhist literature
(Dharmamitra project, Tohoku University). **Open the site and translate — no API key of any kind
is required.** It is made for scholars, practitioners and anyone reading the Buddhist canon across
languages.

## Key Features

| Feature | Description |
|---------|-------------|
| **Domain engine, no key** | MITRA translates Sanskrit, Pali, Classical Chinese and Tibetan out of the box |
| **Multi-witness translation** | Feed several language witnesses of one passage; get a single synthesised translation, optionally weighted toward a base text |
| **Style control** | Source category plus literalness / term rendering / register / gloss depth, compiled into the model instruction |
| **Attested term index** | 8,610 Chinese terms mapped to their Sanskrit originals and Tibetan renderings, with occurrence counts and Taishō numbers. A data asset — **not fed into translation by default**; see below |
| **18 languages** | Sanskrit, Pali, Tibetan, Classical Chinese, Modern Chinese, English, etc. |
| **Voice** | Speech input + multi-language text-to-speech with segment highlighting |
| **Export** | Download source, translation, engine and style metadata as a `.txt` file |
| **Static deployment** | Plain ES modules that run from any static server |

## Two Engines

| | MITRA (default) | DeepSeek (optional) |
|---|---|---|
| Key | None | Required, or held by the Worker |
| Best at | Buddhist languages → modern languages | Language pairs MITRA does not serve |
| Use when | Source is Classical Chinese / Sanskrit / Pali / Tibetan and the target is a modern language | Translating *into* Classical Chinese or another classical language, or *from* a modern language |

Pick the engine by hand in the interface, or leave it on "Auto". Details: [docs/mitra.md](docs/mitra.md).

> ✅ **On [xr843.github.io](https://xr843.github.io/Buddhist-AI-Translator/), translation and canon
> lookup between Sanskrit, Pali, Chinese and Tibetan need no key at all** — the relay is already
> deployed and set as `proxyURL` in `src/config.js`. The "API settings" dialog is optional; you only
> need your own DeepSeek key for pairs MITRA does not accept, such as translating into Classical Chinese.
>
> ⚠️ **If you self-host, deploy `worker/` first (it needs no key either).**
> Browsers cannot call Dharmamitra directly — it sends a duplicated `Access-Control-Allow-Origin`
> on real responses, which every browser rejects (curl does not check this; only a real browser
> catches it). After deploying, set your own `proxyURL` in `src/config.js` or paste it into the
> site's settings dialog. Without a relay, the site falls back to DeepSeek.

## Supported Languages

- **Classical**: Sanskrit (Devanagari/Harvard-Kyoto), Pali, Tibetan, Classical Chinese
- **Modern**: Chinese, English, Japanese, Korean, French, German, Spanish, Portuguese, Italian, Dutch, Russian, Arabic

## Quick Start

**Online Demo**: [https://xr843.github.io/Buddhist-AI-Translator/](https://xr843.github.io/Buddhist-AI-Translator/)

**Local Deployment**:
```bash
git clone https://github.com/xr843/Buddhist-AI-Translator.git
cd Buddhist-AI-Translator
python3 -m http.server 8000
# Visit http://127.0.0.1:8000/
```

**Configuration**:

1. **Enable MITRA (recommended, no key of any kind)**: deploy `worker/` and set `proxyURL` in
   `src/config.js`, or paste the Worker URL into the site's settings dialog. Every visitor then gets
   the Buddhist engine and canon lookup without bringing a key.
   ```bash
   cd worker && wrangler deploy      # no `wrangler secret put` needed for MITRA
   ```
2. **DeepSeek (optional)**: only for pairs MITRA does not serve. BYOK mode stores the key in the
   browser; public deployments should let the same Worker hold the key
   (`wrangler secret put DEEPSEEK_API_KEY`) so shared keys stay server-side.

See [worker/README.md](worker/README.md).

**Local Verification**:
```bash
npm install
npx playwright install chromium
npm run verify
```
Requires Node.js 22 or newer. `npm run verify` runs syntax checks, the Worker dry-run, terms validation, a real browser smoke check, and Node tests.

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl + Enter` | Translate |
| `Ctrl + Shift + C` | Copy result |
| `Ctrl + Shift + V` | Paste text |
| `Ctrl + Shift + X` | Clear input |

## Tech Stack

```
Frontend:      HTML5 + CSS3 + JavaScript ES6+ (no framework, no build step)
Translation:   MITRA cat-translate (default, no key) / DeepSeek API (optional)
Corpus search: MITRA primary search (client and Worker routes kept; **no UI entry yet**)
Term data:     dharmamitra-lexicon (CC BY 4.0)
Icons:         Inline SVG sprite (hand-drawn, no third-party icon set)
Fonts:         Google Fonts (Noto Sans SC / Serif SC)
Speech:        Web Speech API
```

## Buddhist Terminology Data

Two layers.

**Curated layer** `src/terms.json` (55 entries with explanations, loaded with the page): Heart Sūtra
terms, core concepts (Three Jewels, Four Noble Truths, Eightfold Path, impermanence, non-self,
nirvāṇa…), Yogācāra, Madhyamaka, Pure Land and Chan.

**Attested layer** `src/data/lexicon.json` (8,610 entries, **not loaded and not used in translation by
default** — see below): Chinese terms mined from
[dharmamitra-lexicon](https://github.com/dharmamitra/dharmamitra-lexicon) (CC BY 4.0) and mapped to
their Sanskrit originals and Tibetan renderings, each with occurrence counts and Taishō numbers. For example:

| Term | Sanskrit original (occurrences) | Tibetan |
|---|---|---|
| 涅槃 | nirvāṇa (611) / parinirvāṇa (40) | mya ngan las 'das pa |
| 阿賴耶識 | ālayavijñāna (45) | kun gzhi rnam par shes pa |
| 空 | śūnyatā (644) / śūnya (630) / **ākāśa (232)** | stong pa nyid |

(空 maps to both śūnyatā and ākāśa — exactly the kind of split a hand-written glossary tends to miss.)

> ### ⚠️ This layer is off by default (since 2026-08-17)
>
> Two rounds of blind evaluation (55 passages in total; 6 and 12 independent judges, with
> known-answer control items) **found no measurable benefit**:
>
> | Experiment | Result |
> |---|---|
> | Before vs after the change (15 passages) | after 2 : 4 before, p = 0.688 |
> | Lexicon ON vs OFF (40 passages) | ON 9 : 12 OFF, p = 0.664 |
>
> The second round used passages picked to make the lexicon matter (dense hits, each hit term
> offering ≥3 different Sanskrit equivalents) — and it **still did not win on home ground**. The one
> lopsided failure was wrong Sanskrit glosses (ON 30 times : OFF 6 times). Root cause: candidates are
> **ranked by corpus frequency, and frequency does not track correctness** — for 薩婆若 the top form is
> `sarva-ākāra-jña` (wrong), while the correct `sarvajña` ranks 4th; for 所知障 the table gives
> `jñā-āvaraṇa`, and the correct `jñeya-āvaraṇa` is missing.
>
> So the data and code are kept (the data is valuable in itself), but **the translation path does not
> inject it by default**. Pass `useLexicon: true` to turn it back on; before making it the default
> again, run `eval/lexicon-onoff.mjs` and get numbers. Full record: [`eval/RESULTS.md`](eval/RESULTS.md).

This layer is machine-mined and not reviewed entry by entry. Build method, filters and a **sampled
precision of 87.5%** are in [docs/lexicon.md](docs/lexicon.md).

## Project Structure

```
Buddhist-AI-Translator/
├── index.html          # Main page
├── styles/             # Three-layer stylesheet
│   ├── tokens.css      # Design tokens, light + dark. The only file allowed raw hex
│   ├── base.css        # Reset, typography, form/button/icon/modal primitives
│   └── components.css  # Feature blocks + responsive rules
├── src/                # ES modules: translator, Mitra client, style, lexicon, config, languages, terms
│   └── data/           # Generated lexicon index (CC BY 4.0, see docs/lexicon.md)
├── worker/             # Optional Cloudflare Worker proxy
├── scripts/            # Verification scripts + the lexicon build tool
├── docs/               # MITRA integration and lexicon provenance notes
├── tests/              # Node source and unit tests
├── README.md           # Documentation (English)
├── README_zh.md        # Documentation (Chinese)
├── CONTRIBUTING.md     # Contribution guidelines
├── LICENSE             # MIT License
└── image/              # Screenshots
```

## Attribution

Full statement: **[NOTICE.md](NOTICE.md)** (with a verifiable source for every licence claim, the
details of our adaptations, and the distinction between obligations and requests).

The Buddhist translation, corpus search and term-mapping data come from
**[Dharmamitra](https://dharmamitra.org) / the MITRA project (Tohoku University, Sebastian Nehrdich et al.)**:

| Use | Source | Licence | Where the licence is stated |
|---|---|---|---|
| Buddhist translation (default engine) | MITRA `cat-translate` public endpoint | ⚠️ No terms of use found (eight common paths return 404 — not confirmed absent by the provider); the official docs describe it as "free-for-access" | [MITRA Translate docs](https://dharmamitra.github.io/dharmamitra-guides/mitra_tools/translate/) |
| Canon search and deep links (⚠️ no UI entry yet; relay routes kept) | MITRA `primary` public endpoint | Same as above | Same as above |
| Chinese terms → Sanskrit / Tibetan | [dharmamitra-lexicon](https://github.com/dharmamitra/dharmamitra-lexicon) | **[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)**, **adapted by this project** | The `## License` section of the upstream README (⚠️ the repository has no LICENSE file) |

The term data is **a derivative, not a verbatim copy**: two directions only, aggregated by term, two
filters, a few originals kept per term — 8,610 entries out of the upstream's 684,365 pairs. Changes
are listed in [NOTICE.md](NOTICE.md) and [docs/lexicon.md](docs/lexicon.md).

The **multi-dimensional style control** (source category plus several style dimensions compiled into
the model instruction) follows the approach publicly described by [foguang.ai](https://foguang.ai)
(Fo Guang Shan Institute of Humanistic Buddhism × MITRA).

> **Before a public deployment, write to `dharmamitra-project@gmail.com` to let them know.**
> Note: this is a **request** made in the upstream README **outside** the licence terms, not a
> condition of CC BY 4.0 — attribution is already provided in the site footer and in this section.
> This project complies as a courtesy. Do not confuse the two; see section 3 of [NOTICE.md](NOTICE.md).

## Browser Compatibility

| Browser | Version | Status |
|---------|---------|--------|
| Chrome | 90+ | Full Support |
| Firefox | 85+ | Full Support |
| Safari | 14+ | Full Support |
| Edge | 90+ | Full Support |

## Contributing

We welcome contributions! Please see [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

- Add Buddhist terminology translations
- Improve UI/UX
- Add language support
- Fix bugs and issues
- Improve documentation

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Disclaimer

Translation results are for reference and learning purposes. For important Buddhist scholarly research, please:
- Consult professional Buddhist scholars
- Cross-reference authoritative texts
- Consider cultural and historical context

---

## 中文简介

慧译通是一款专为佛教文献设计的 AI 翻译平台，默认使用佛典专用的 MITRA 引擎，
梵／巴／汉／藏佛典翻译**打开即用、无需任何密钥**；支持多本合参、译风控制、语音输入与朗读，
可一键导出译文。

**在线使用**: [https://xr843.github.io/Buddhist-AI-Translator/](https://xr843.github.io/Buddhist-AI-Translator/)

完整中文说明（部署、配置、术语库与评测记录）见 **[README_zh.md](README_zh.md)**。

---

<div align="center">

**愿以此功德，普及于一切。我等与众生，皆共成佛道。**

*May this merit extend universally to all, so that we and all sentient beings together may attain Buddhahood.*

[![Star History Chart](https://api.star-history.com/svg?repos=xr843/Buddhist-AI-Translator&type=Date)](https://star-history.com/#xr843/Buddhist-AI-Translator&Date)

---

Made with &#9825; for Buddhist Studies

</div>
