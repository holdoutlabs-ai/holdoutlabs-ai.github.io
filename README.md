Source for holdoutlabs.ai (GitHub Pages, plain Jekyll, no theme). The custom domain is set in `CNAME`.

- `_layouts/default.html`: header, footer and meta tags.
- `index.html`: the homepage. `404.html`: the not-found page.
- `assets/`: CSS, self-hosted fonts (OFL), and the logo (`img/logo.svg`, the pixel castle from the YouTube channel).
- `_drafts/` holds unpublished posts. GitHub Pages doesn't build them. To republish one, move it back to
  `_posts/` with a `YYYY-MM-DD-` prefix and add a posts list or link to it.


## Hero animation

The homepage hero is a 14-second loop: a voxel fort builds itself on a floating island, then a day passes over it and
snow falls while its lights stay on, then the camera swings to the front and the fort settles into the pixel-castle logo.
The source is `src/hero-fort.js` (three.js, MIT, licence in `assets/js/LICENSE-three.txt`).
It is bundled into `assets/js/hero-fort.js`:

    npm i --no-save three esbuild
    npx esbuild src/hero-fort.js --bundle --minify --format=esm --outfile=assets/js/hero-fort.js

`assets/img/hero-fort.jpg` is the still shown before the scene loads and without WebGL. People who turn off motion
see the logo frame. `/?hero-t=9.3` renders a single frame at that time instead of playing the loop.
