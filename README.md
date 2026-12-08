# Crest Check for Jira

**A logo preflight and symbol-check sign-off, inside the Jira issue where the logo is reviewed. With Crest, a Rovo agent that only reports what was measured or signed off.**

Codegeist 2026 entry, category **Apps for Business Teams** (marketing and brand teams). Built on Atlassian Forge.

## Install (no CLI needed)

**[Install Crest Check on Jira](https://summerlinautomation.com/crest-check/install)**: opens Atlassian's install page for this app. Pick your Jira site and confirm. No Forge CLI, no build step.

## The problem
Logos ship with problems nobody measured: they turn to mush as a 16 px browser tab, vanish on a dark background, carry six colours that print badly, or, worst, read as something unintended when flipped or seen as a silhouette. Brand reviews in Jira usually come down to "looks good to me" in a comment.

Crest Check comes from a real practice at Summerlin Crest (Colton Summerlin's logo redesign service, El Paso, Texas): every logo gets a symbol check before it goes out. This app turns that habit into a repeatable step any team can run.

## What it does
1. **Measured preflight** on any image attached to an issue (PNG, JPG, SVG, WebP), computed from the pixels in the browser:
   - transparent background
   - three main colours or fewer (palette with share of each)
   - contrast of the main colour on white and on black (3:1 for graphics, WCAG 1.4.11)
   - silhouette kept at 16 px and 32 px (intersection over union against the full-size shape, 70% needed)
   - visual balance (where the weight sits versus centre)
   - fits a square avatar
2. **Symbol check, by a human.** Six views side by side: upright, solid silhouette, upside down, mirrored, turned 90 degrees, and a pixelated 16 px tab. The reviewer must tick every view before signing off, and can record a concern. Sign-off is stored on the issue and a summary comment is posted. If the file is re-measured, the old sign-off is cleared.
3. **Crest (Rovo agent)** answers "Is the logo on this issue ready to ship?" from the stored results. It never judges what a shape looks like itself and never calls a logo safe without a human sign-off.

No AI decides anything about the image. Every number can be reproduced from the pixels (`src/lib/preflight.js`, tested in `tests/`).

## Modules
`jira:issuePanel` (Custom UI), `rovo:agent`, `action`, `function` (resolver and Rovo action). Data is stored as a Jira issue property (`crest-check`).

## Develop
```bash
npm install
npm test            # preflight checks on synthetic logos
npm run build       # bundles the Custom UI into static/panel/build
forge register      # once, after `forge login` (replaces the placeholder app id)
forge deploy && forge install --site <your-site>.atlassian.net --product jira
```

## Status
New project built for Codegeist 2026. No users or revenue are claimed.

## License
MIT
