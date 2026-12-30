// Run node scripts/brand.cjs after changing the company artwork. Native splash screens require
// flat PNGs. Leave room around both variants so the logo stays the same size at launch.
const path = require('node:path');
const Jimp = require('jimp-compact');
const asset = name => path.join(__dirname, '..', 'assets', name);
const night = 0x121314ff;

function glow(width, height, radius) {
  const layer = new Jimp(width, height, 0xf2d64b00);
  return layer.scan(0, 0, width, height, (x, y, i) => {
    const distance = Math.hypot(x - width / 2, y - height / 2);
    const t = Math.min(1, Math.max(0, (distance / radius - 0.18) / 0.82));
    layer.bitmap.data[i + 3] = Math.round(245 * (1 - t * t * (3 - 2 * t)));
  });
}

// The navy name needs something light behind it in the dark: a plain plate, the colour of the app's light text there
function plate(width, height, inset, radius) {
  const layer = new Jimp(width, height, 0xedf1f600);
  return layer.scan(0, 0, width, height, (x, y, i) => {
    const dx = Math.max(0, inset.x + radius - x, x - (width - 1 - inset.x - radius));
    const dy = Math.max(0, inset.y + radius - y, y - (height - 1 - inset.y - radius));
    const t = Math.min(1, Math.max(0, radius + 0.5 - Math.hypot(dx, dy)));
    layer.bitmap.data[i + 3] = Math.round(255 * t);
  });
}

async function build() {
  const logo = await Jimp.read(asset('logo.png'));
  const name = await Jimp.read(asset('logo-wordmark.png'));
  const foreground = await Jimp.read(asset('android-icon-foreground.png'));
  const write = (image, file) => image.writeAsync(asset(file));
  await write(new Jimp(384, 384, 0).composite(logo, 64, 64), 'brand-light.png');
  await write(glow(384, 384, 192).composite(logo, 64, 64), 'brand-dark.png');
  await write(plate(580, 216, { x: 48, y: 26 }, 28).composite(name, 72, 44), 'wordmark-dark.png');
  const backdrop = radius => new Jimp(1024, 1024, night).composite(glow(1024, 1024, radius), 0, 0);
  await write(backdrop(510).composite(foreground.resize(1296, 1296), -136, -136), 'icon-dark.png');
  await write(backdrop(368).resize(432, 432), 'android-background-dark.png');
}

build().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
