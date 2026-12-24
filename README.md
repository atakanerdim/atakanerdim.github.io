# atakanerdim.github.io

My site: https://atakanerdim.github.io

The page is a stack of blocks. At the top a small policy learns, in your browser, to stack
six blocks past the edge of a table. It is told only whether each tower stands and how far
it reaches. That is the idea behind my master's thesis, in miniature.

Plain HTML, CSS and JavaScript. There is no build step, no framework, no cookie, no tracker
and no request to another server.

## What is where

```
index.html                the page
thesis/uav-landing.html   my bachelor's thesis, readable in the browser
404.html
assets/site.css           all styles, including print
assets/js/tower.js        the rules, the stability check and the policy that learns
assets/js/physics.js      a small rigid-body solver that animates the falls
assets/js/hero.js         draws the tower and handles the controls
assets/js/page.js         reading weight, clips, and the check on the page itself
assets/js/reader.js       the thesis reader
tests/                    tests for the check, the policy and the solver
```

## How the tower learns

- Six blocks, one on each level. The policy is a mean and a spread for each block's shift:
  12 numbers.
- For every joint, `check()` compares the centre of mass of everything above it with the part
  that is supported. A tower that stands is worth its reach in block lengths. A tower that
  falls is worth nothing.
- Each step draws 16 towers and moves the policy towards the ones that did better than their
  group's average. A run is 380 steps, or 6,080 attempts.
- With one block on each level, six blocks can reach at most 1.225 block lengths, half of
  1 + 1/2 + ... + 1/6. Runs usually end between 1.13 and 1.16.
- The verdict always comes from `check()`. The solver only shows what happens next.

A first visit starts from one of 20 seeds that were checked to learn well. "Start over" uses
any seed; fewer than one in a hundred of those gets stuck early.

## Run it

```
python -m http.server 8000
node --test tests/tower.test.mjs
```

Then open http://localhost:8000. Opening `index.html` as a file does not work, because the
scripts are modules.

## Links to a view

`?focus=llm`, `?focus=cv` and `?focus=eng` put the weight on language models, on vision and
robotics, or on software. The headings that matter get heavier, and nothing is hidden.

## Privacy

No phone number, e-mail address, home address or student number belongs in this repository.
`check-privacy.ps1` looks for them before every push.

## Third-party parts

- Fonts: Anybody and Mona Sans, SIL Open Font License 1.1 (`assets/fonts/`)
- pdf.js 3.11.174, Apache License 2.0 (`assets/vendor/pdfjs/`)
- `physics.js` follows the method of Box2D Lite by Erin Catto, MIT License
